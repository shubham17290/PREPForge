"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { authService } from "@/services";
import { Button } from "@/components/ui/button";
import { Input, PasswordInput } from "@/components/ui/field";
import { AuthCard, ErrorBanner, SuccessBanner } from "./auth-shared";
import { describeError, EMPTY_FORM_ERROR, type FormErrorState } from "./auth-errors";

export function ResetPasswordPage() {
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [formError, setFormError] = useState<FormErrorState>(EMPTY_FORM_ERROR);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(EMPTY_FORM_ERROR);
    setLoading(true);
    try {
      await authService.resetPassword(email.trim());
      setSent(true);
    } catch (err) {
      setFormError(describeError(err));
    } finally {
      setLoading(false);
    }
  }

  async function onConfirmSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(EMPTY_FORM_ERROR);
    if (newPassword !== confirmPassword) {
      setFormError({ ...EMPTY_FORM_ERROR, message: "Passwords do not match." });
      return;
    }
    setLoading(true);
    try {
      await authService.confirmPasswordReset(token, newPassword);
      setDone(true);
    } catch (err) {
      setFormError(describeError(err));
    } finally {
      setLoading(false);
    }
  }

  if (token) {
    return (
      <AuthCard
        title="Choose a new password"
        subtitle="Use 8–72 characters with at least one letter and one digit."
      >
        {done ? (
          <SuccessBanner>
            Your password has been updated. Log in with your new password.
          </SuccessBanner>
        ) : (
          <form onSubmit={onConfirmSubmit} noValidate className="flex flex-col gap-4">
            <PasswordInput
              label="New password"
              required
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
              error={formError.fields["new_password"]}
            />
            <PasswordInput
              label="Confirm new password"
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
            />
            <ErrorBanner message={formError.message} />
            <Button type="submit" size="lg" loading={loading} className="w-full">
              Reset password
            </Button>
          </form>
        )}
        <p className="mt-6 text-center text-sm text-secondary">
          <Link href="/login" className="font-medium text-ink underline-offset-4 hover:underline">
            Back to log in
          </Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard
      title="Reset your password"
      subtitle="Enter your account email and we'll send a secure reset link."
    >
      {sent ? (
        <SuccessBanner>
          If an account exists for that email, a reset link has been generated. Check your inbox.
        </SuccessBanner>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Input
            label="Email"
            type="email"
            required
            leadingIcon="mail"
            placeholder="you@example.com"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
            error={formError.fields["email"]}
          />
          <ErrorBanner message={formError.message} />
          <Button type="submit" size="lg" loading={loading} className="w-full">
            Send reset link
          </Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-secondary">
        <Link href="/login" className="font-medium text-ink underline-offset-4 hover:underline">
          Back to log in
        </Link>
      </p>
    </AuthCard>
  );
}

ResetPasswordPage.displayName = "ResetPasswordPage";
