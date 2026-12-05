"use client";

// PG-AUTH-LGN / PG-AUTH-RGN / PG-AUTH-RST — centered auth card forms (Phase 5 §4.2).

import { useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authService } from "@/services";
import { ApiError } from "@/lib/api";
import { env } from "@/lib/env";
import { Button } from "@/components/ui/button";
import { Input, PasswordInput } from "@/components/ui/field";
import { useAuth } from "@/hooks/use-auth";

// -----------------------------------------------------------------------------
// AuthCard
// -----------------------------------------------------------------------------

interface AuthCardProps {
  readonly title: string;
  readonly children: ReactNode;
}

function AuthCard({ title, children }: AuthCardProps) {
  return (
    <div className="mx-auto flex min-h-[70vh] max-w-md flex-col justify-center px-4 py-10">
      <div className="bg-hero-ambient rounded-lg2 border border-line bg-surface p-6 shadow-low sm:p-8">
        <h1 className="mb-6 text-2xl font-bold">{title}</h1>
        {children}
      </div>
    </div>
  );
}

AuthCard.displayName = "AuthCard";

// -----------------------------------------------------------------------------
// Shared error handling
// -----------------------------------------------------------------------------

interface FormErrorState {
  readonly fields: Record<string, string>;
  readonly message: string;
}

const EMPTY_FORM_ERROR: FormErrorState = { fields: {}, message: "" };

function describeError(error: unknown): FormErrorState {
  if (error instanceof ApiError) {
    return {
      fields: error.fieldErrors ?? {},
      message: error.message,
    };
  }
  if (error instanceof Error) {
    return { fields: {}, message: error.message || "Something went wrong." };
  }
  return { fields: {}, message: "Something went wrong." };
}

// -----------------------------------------------------------------------------
// LoginPage
// -----------------------------------------------------------------------------

export function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = params.get("next") ?? "/dashboard";

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<FormErrorState>(EMPTY_FORM_ERROR);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(EMPTY_FORM_ERROR);
    setLoading(true);

    try {
      await login({ email: email.trim(), password });
      router.push(next.startsWith("/") ? next : "/dashboard");
    } catch (error) {
      setFormError(describeError(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard title="Welcome back">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Input
          label="Email"
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={formError.fields["email"]}
          autoComplete="email"
        />
        <PasswordInput
          label="Password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={formError.fields["password"]}
          autoComplete="current-password"
        />
        {formError.message && (
          <p
            role="alert"
            className="rounded-md2 bg-danger-soft px-3 py-2 text-sm font-medium text-danger"
          >
            {formError.message}
          </p>
        )}
        <Button type="submit" loading={loading}>
          Log in
        </Button>
      </form>

      {env.showDemoLogin && (
        <div className="mt-4 rounded-md2 border border-accent/40 bg-accent-soft px-3 py-2.5 text-sm">
          <p className="font-semibold text-accent-ink">Demo access</p>
          <p className="mt-0.5 text-xs leading-relaxed text-muted">
            Seed account for the demo:
            <br />
            <code className="font-mono font-medium text-accent-ink">
              dev-seed@gate-pyq.local
            </code>{" "}
            ·{" "}
            <code className="font-mono font-medium text-accent-ink">
              dev-passw0rd-1
            </code>
          </p>
        </div>
      )}

      <div className="mt-4 flex items-center justify-between text-sm">
        <Link href="/reset-password" className="text-muted hover:text-primary">
          Forgot password?
        </Link>
        <Link href="/register" className="font-medium text-primary">
          Create account
        </Link>
      </div>
    </AuthCard>
  );
}

LoginPage.displayName = "LoginPage";

// -----------------------------------------------------------------------------
// RegisterPage
// -----------------------------------------------------------------------------

export function RegisterPage() {
  const { register, login } = useAuth();
  const router = useRouter();

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<FormErrorState>(EMPTY_FORM_ERROR);
  const [loading, setLoading] = useState(false);

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(EMPTY_FORM_ERROR);
    setLoading(true);

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();

    try {
      await register({
        email: trimmedEmail,
        password,
        full_name: trimmedName,
      });
      // Auto-login right after successful registration.
      await login({ email: trimmedEmail, password });
      router.push("/dashboard");
    } catch (error) {
      setFormError(describeError(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard title="Create your free account">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Input
          label="Full name"
          required
          value={fullName}
          onChange={(event) => setFullName(event.target.value)}
          error={formError.fields["full_name"]}
          hint="2–80 characters"
          autoComplete="name"
        />
        <Input
          label="Email"
          type="email"
          required
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={formError.fields["email"]}
          autoComplete="email"
        />
        <PasswordInput
          label="Password"
          required
          value={password}
          onChange={(event) => setPassword(event.target.value)}
          error={formError.fields["password"]}
          hint="8–72 characters with at least 1 letter and 1 digit"
          autoComplete="new-password"
        />
        {formError.message && (
          <p
            role="alert"
            className="rounded-md2 bg-danger-soft px-3 py-2 text-sm font-medium text-danger"
          >
            {formError.message}
          </p>
        )}
        <Button type="submit" loading={loading}>
          Create account
        </Button>
      </form>

      <p className="mt-4 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link href="/login" className="font-medium text-primary">
          Log in
        </Link>
      </p>
    </AuthCard>
  );
}

RegisterPage.displayName = "RegisterPage";

// -----------------------------------------------------------------------------
// ResetPasswordPage
// -----------------------------------------------------------------------------

export function ResetPasswordPage() {
  // A reset link lands here as /reset-password?token=… — show the
  // new-password form. Without a token this is the request form (Backlog
  // Item 3, C1). useSearchParams() requires the <Suspense> boundary in
  // app/reset-password/page.tsx (same as the login page).
  const params = useSearchParams();
  const token = params.get("token") ?? "";
  const [email, setEmail] = useState("");
  const [sent, setSent] = useState(false);
  const [newPassword, setNewPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [done, setDone] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    setLoading(true);

    try {
      await authService.resetPassword(email.trim());
      setSent(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  async function onConfirmSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setError("");
    if (newPassword !== confirmPassword) {
      setError("Passwords do not match.");
      return;
    }
    setLoading(true);

    try {
      await authService.confirmPasswordReset(token, newPassword);
      setDone(true);
    } catch (err) {
      setError(err instanceof ApiError ? err.message : "Something went wrong.");
    } finally {
      setLoading(false);
    }
  }

  if (token) {
    return (
      <AuthCard title="Choose a new password">
        {done ? (
          <p
            role="status"
            className="rounded-md2 bg-success-soft px-3 py-3 text-sm text-success"
          >
            Your password has been updated. Log in with your new password.
          </p>
        ) : (
          <form onSubmit={onConfirmSubmit} noValidate className="flex flex-col gap-4">
            <PasswordInput
              label="New password"
              required
              value={newPassword}
              onChange={(event) => setNewPassword(event.target.value)}
              autoComplete="new-password"
            />
            <PasswordInput
              label="Confirm new password"
              required
              value={confirmPassword}
              onChange={(event) => setConfirmPassword(event.target.value)}
              autoComplete="new-password"
            />
            {error && (
              <p role="alert" className="text-sm font-medium text-danger">
                {error}
              </p>
            )}
            <Button type="submit" loading={loading}>
              Reset password
            </Button>
          </form>
        )}
        <p className="mt-4 text-center text-sm text-muted">
          <Link href="/login" className="font-medium text-primary">
            Back to log in
          </Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Reset your password">
      {sent ? (
        <p
          role="status"
          className="rounded-md2 bg-success-soft px-3 py-3 text-sm text-success"
        >
          If an account exists for that email, a reset link has been generated.
          Check your inbox.
        </p>
      ) : (
        <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
          <Input
            label="Email"
            type="email"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            autoComplete="email"
          />
          {error && (
            <p role="alert" className="text-sm font-medium text-danger">
              {error}
            </p>
          )}
          <Button type="submit" loading={loading}>
            Send reset link
          </Button>
        </form>
      )}
      <p className="mt-4 text-center text-sm text-muted">
        <Link href="/login" className="font-medium text-primary">
          Back to log in
        </Link>
      </p>
    </AuthCard>
  );
}

ResetPasswordPage.displayName = "ResetPasswordPage";
