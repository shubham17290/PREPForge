// Password-reset mail delivery (Backlog Item 3, C1).
// Provider-agnostic SMTP via nodemailer: the transport is built only from
// config.smtp (SMTP_HOST / SMTP_PORT / SMTP_SECURE / SMTP_USER / SMTP_PASS /
// SMTP_FROM), so any SMTP provider works and no provider is hardcoded.
// When SMTP is not configured (no SMTP_HOST) sending is a no-op that logs a
// server-side warning — the caller still returns its generic response, so an
// unconfigured deployment degrades to "link stored, no mail delivered"
// instead of leaking the reset token through the API. Going live therefore
// needs real SMTP credentials in the deployment environment.
import nodemailer from "nodemailer";
import { config } from "../config/env";

let transporter: nodemailer.Transporter | null = null;

const SMTP_TIMEOUT_MS = 15_000;

export function isMailConfigured(): boolean {
  return typeof config.smtp.host === "string" && config.smtp.host.length > 0;
}

function getTransporter(): nodemailer.Transporter {
  if (transporter) return transporter;
  transporter = nodemailer.createTransport({
    host: config.smtp.host as string,
    port: config.smtp.port,
    secure: config.smtp.secure,
    // Bound every phase so a hung SMTP server cannot pin resources for the
    // nodemailer defaults (up to 10 minutes for the socket).
    connectionTimeout: SMTP_TIMEOUT_MS,
    greetingTimeout: SMTP_TIMEOUT_MS,
    socketTimeout: SMTP_TIMEOUT_MS,
    ...(config.smtp.user && config.smtp.pass
      ? { auth: { user: config.smtp.user, pass: config.smtp.pass } }
      : {}),
  });
  return transporter;
}

export async function sendPasswordResetEmail(to: string, resetUrl: string): Promise<void> {
  if (!isMailConfigured()) {
    // Deliberately not an error to the caller: the reset endpoint must stay
    // generic (FR-AUTH-05) and must never leak the token. The warning is the
    // operator's signal that SMTP credentials are missing.
    console.warn("[mail] SMTP_HOST is not configured — password reset email not sent.");
    return;
  }
  const from = config.smtp.from ?? config.smtp.user ?? "no-reply@localhost";
  const ttlMinutes = Math.max(1, Math.round(config.passwordReset.ttlMs / 60_000));
  try {
    await getTransporter().sendMail({
      from,
      to,
      subject: "Reset your PREPForge password",
      text:
        "You requested a password reset for your PREPForge account.\n\n" +
        `Reset your password using this link (valid for ${ttlMinutes} minute${ttlMinutes === 1 ? "" : "s"}):\n${resetUrl}\n\n` +
        "If you did not request this, you can safely ignore this email — your password will not change.",
    });
  } catch (error) {
    // Delivery failure must not change the generic API response (it would
    // otherwise become an account-existence oracle), and the stored token
    // stays valid so the user can request a new link. Log for the operator.
    console.error("[mail] Failed to send password reset email.", error);
  }
}
