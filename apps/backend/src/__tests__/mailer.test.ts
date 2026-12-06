// Backlog Item 3 (C1): mailer behaviour with SMTP unconfigured vs configured.
// nodemailer is mocked — no network, no real transport.
import { beforeEach, describe, expect, it, vi } from "vitest";

const { mockSendMail, mockCreateTransport } = vi.hoisted(() => ({
  mockSendMail: vi.fn(),
  mockCreateTransport: vi.fn(),
}));

vi.mock("nodemailer", () => ({
  default: { createTransport: mockCreateTransport },
}));

import { sendPasswordResetEmail, isMailConfigured } from "../core/mail/mailer";
import { config } from "../core/config/env";

const RESET_URL = "http://localhost:3000/reset-password?token=raw-token-abc";

describe("mailer (Backlog Item 3)", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mockCreateTransport.mockReturnValue({ sendMail: mockSendMail });
    mockSendMail.mockResolvedValue({});
  });

  it("does nothing but warn when SMTP is not configured", async () => {
    const warnSpy = vi.spyOn(console, "warn").mockImplementation(() => {});
    try {
      expect(isMailConfigured()).toBe(false);
      await sendPasswordResetEmail("student@test.local", RESET_URL);
      expect(mockCreateTransport).not.toHaveBeenCalled();
      expect(mockSendMail).not.toHaveBeenCalled();
      expect(warnSpy).toHaveBeenCalledTimes(1);
      expect(String(warnSpy.mock.calls[0][0])).toContain("SMTP_HOST");
    } finally {
      warnSpy.mockRestore();
    }
  });

  it("sends the reset link via the configured SMTP transport", async () => {
    const smtp = config.smtp as unknown as Record<string, string | number | boolean | undefined>;
    smtp.host = "smtp.example.test";
    smtp.port = 587;
    smtp.secure = false;
    smtp.user = "mailer@example.test";
    smtp.pass = "secret";
    smtp.from = "PREPForge <no-reply@example.test>";

    expect(isMailConfigured()).toBe(true);
    await sendPasswordResetEmail("student@test.local", RESET_URL);

    expect(mockCreateTransport).toHaveBeenCalledTimes(1);
    expect(mockCreateTransport).toHaveBeenCalledWith({
      host: "smtp.example.test",
      port: 587,
      secure: false,
      connectionTimeout: 15_000,
      greetingTimeout: 15_000,
      socketTimeout: 15_000,
      auth: { user: "mailer@example.test", pass: "secret" },
    });
    expect(mockSendMail).toHaveBeenCalledTimes(1);
    const mail = mockSendMail.mock.calls[0][0];
    expect(mail.to).toBe("student@test.local");
    expect(mail.from).toBe("PREPForge <no-reply@example.test>");
    expect(mail.subject).toContain("Reset");
    expect(mail.text).toContain(RESET_URL);
    expect(mail.text).toContain("60 minutes");
  });

  it("resolves (does not throw) when delivery fails, and logs the failure", async () => {
    const smtp = config.smtp as unknown as Record<string, string | number | boolean | undefined>;
    smtp.host = "smtp.example.test";
    const errorSpy = vi.spyOn(console, "error").mockImplementation(() => {});
    mockSendMail.mockRejectedValueOnce(new Error("connection refused"));
    try {
      await expect(
        sendPasswordResetEmail("student@test.local", RESET_URL),
      ).resolves.toBeUndefined();
      expect(errorSpy).toHaveBeenCalledTimes(1);
    } finally {
      errorSpy.mockRestore();
    }
  });
});
