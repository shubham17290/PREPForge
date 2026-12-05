"use client";

// Split-panel authentication layout + login / register / reset-password flows.
import { useMemo, useState, type FormEvent, type ReactNode } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { authService } from "@/services";
import { ApiError } from "@/lib/api";
import { env } from "@/lib/env";
import { Button } from "@/components/ui/button";
import { Input, PasswordInput } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { BrandLockup } from "@/components/layout/brand-logo";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

interface AuthCardProps {
  readonly title: string;
  readonly subtitle: string;
  readonly children: ReactNode;
}

function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return "/dashboard";
  return raw;
}

function AuthCard({ title, subtitle, children }: AuthCardProps) {
  return (
    <div className="relative grid min-h-dvh lg:grid-cols-[1.05fr_1fr]">
      {/* Brand / value panel */}
      <aside className="relative hidden overflow-hidden border-r border-line bg-surface/40 p-10 lg:flex lg:flex-col lg:justify-between xl:p-14">
        <div className="bg-hero-ambient pointer-events-none absolute inset-0" />
        <div className="bg-grid-fine pointer-events-none absolute inset-0 opacity-70 [mask-image:radial-gradient(80%_70%_at_30%_30%,black,transparent)]" />

        <Link href="/" className="relative w-fit rounded-md2" aria-label="PREPForge home">
          <BrandLockup markSize={40} />
        </Link>

        <div className="relative max-w-md">
          <span className="inline-flex items-center gap-1.5 rounded-full border border-forge/25 bg-forge-soft px-3 py-1 text-xs font-semibold text-forge">
            <Icon name="sparkles" size={13} />
            GATE CS &amp; IT · PYQ Workspace
          </span>
          <h2 className="mt-5 text-3xl font-bold leading-tight tracking-tight xl:text-4xl">
            Stop guessing what to revise.{" "}
            <span className="text-gradient-brand">Practice with precision.</span>
          </h2>
          <ul className="mt-8 space-y-4">
            {[
              { icon: "shield" as const, title: "Official GATE marking", desc: "−1/3 & −2/3 on MCQs, zero negative on MSQ & NAT." },
              { icon: "target" as const, title: "Weak-topic radar", desc: "See accuracy per topic and launch focused recovery sets." },
              { icon: "clock" as const, title: "Exam-realistic timed mocks", desc: "Sealed verdicts, palette navigation & auto-submit." },
            ].map((item) => (
              <li key={item.title} className="flex gap-3.5">
                <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-md2 border border-primary/25 bg-primary-soft text-primary">
                  <Icon name={item.icon} size={17} />
                </span>
                <div>
                  <p className="text-sm font-semibold text-ink">{item.title}</p>
                  <p className="mt-0.5 text-xs leading-relaxed text-muted">{item.desc}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="relative text-xs text-muted">
          Built for aspirants, by aspirants. Your progress syncs across sessions.
        </p>
      </aside>

      {/* Form panel */}
      <main className="relative flex flex-col px-4 py-6 sm:px-8 lg:px-12">
        <div className="flex items-center justify-between">
          <Link
            href="/"
            className="inline-flex items-center gap-1.5 rounded-sm2 text-xs font-semibold text-muted transition-colors hover:text-ink lg:invisible"
          >
            <Icon name="arrow-left" size={14} />
            Back to home
          </Link>
          <ThemeToggle />
        </div>

        <div className="mx-auto flex w-full max-w-[420px] flex-1 flex-col justify-center py-8">
          <div className="mb-6 lg:hidden">
            <BrandLockup markSize={36} />
          </div>
          <div className="rounded-lg2 border border-line bg-surface/80 p-6 shadow-low surface-sheen backdrop-blur-sm sm:p-8">
            <h1 className="text-2xl font-bold tracking-tight">{title}</h1>
            <p className="mb-6 mt-1.5 text-sm text-muted">{subtitle}</p>
            {children}
          </div>
        </div>
      </main>
    </div>
  );
}

AuthCard.displayName = "AuthCard";

interface FormErrorState {
  readonly fields: Record<string, string>;
  readonly message: string;
}

const EMPTY_FORM_ERROR: FormErrorState = { fields: {}, message: "" };

function describeError(error: unknown): FormErrorState {
  if (error instanceof ApiError) {
    return { fields: error.fieldErrors ?? {}, message: error.message };
  }
  if (error instanceof Error) {
    return { fields: {}, message: error.message || "Something went wrong." };
  }
  return { fields: {}, message: "Something went wrong." };
}

function ErrorBanner({ message }: { message: string }) {
  if (!message) return null;
  return (
    <div
      role="alert"
      className="flex items-start gap-2.5 rounded-md2 border border-danger/30 bg-danger-soft px-3.5 py-3 text-sm font-medium text-danger"
    >
      <Icon name="alert" size={16} className="mt-0.5 shrink-0" />
      <span>{message}</span>
    </div>
  );
}

function SuccessBanner({ children }: { children: ReactNode }) {
  return (
    <div
      role="status"
      className="flex items-start gap-2.5 rounded-md2 border border-success/30 bg-success-soft px-3.5 py-3 text-sm font-medium text-success"
    >
      <Icon name="check-circle" size={17} className="mt-0.5 shrink-0" />
      <span>{children}</span>
    </div>
  );
}

// ─── Login ──────────────────────────────────────────────────────────────────

const DEMO_STUDENT = {
  email: "dev-seed@gate-pyq.local",
  password: "dev-passw0rd-1",
} as const;

export function LoginPage() {
  const { login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));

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
      router.push(next);
    } catch (error) {
      setFormError(describeError(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard title="Welcome back" subtitle="Pick up right where your preparation left off.">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Input
          label="Email"
          type="email"
          required
          leadingIcon="mail"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={formError.fields["email"]}
          autoComplete="email"
        />
        <div>
          <PasswordInput
            label="Password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={formError.fields["password"]}
            autoComplete="current-password"
          />
          <div className="mt-2 flex justify-end">
            <Link href="/reset-password" className="text-xs font-medium text-muted transition-colors hover:text-primary">
              Forgot password?
            </Link>
          </div>
        </div>
        <ErrorBanner message={formError.message} />
        <Button type="submit" size="lg" loading={loading} className="w-full">
          Log in
          <Icon name="arrow-right" size={16} />
        </Button>
      </form>

      {(env.showDemoLogin || env.isDevelopment) && (
        <button
          type="button"
          onClick={() => {
            setEmail(DEMO_STUDENT.email);
            setPassword(DEMO_STUDENT.password);
            setFormError(EMPTY_FORM_ERROR);
          }}
          className="mt-4 flex w-full items-center justify-between gap-2 rounded-md2 border border-dashed border-primary/30 bg-primary-soft/60 px-3.5 py-2.5 text-left transition-colors hover:border-primary/60"
        >
          <span>
            <span className="block text-xs font-semibold text-accent-ink">Demo seed student</span>
            <span className="block font-mono text-[11px] text-muted">
              {DEMO_STUDENT.email} · {DEMO_STUDENT.password}
            </span>
          </span>
          <span className="text-xs font-semibold text-primary">Autofill →</span>
        </button>
      )}

      <p className="mt-6 border-t border-line pt-5 text-center text-sm text-muted">
        New to PREPForge?{" "}
        <Link
          href={next !== "/dashboard" ? `/register?next=${encodeURIComponent(next)}` : "/register"}
          className="font-semibold text-primary hover:underline"
        >
          Create a free account
        </Link>
      </p>
    </AuthCard>
  );
}

LoginPage.displayName = "LoginPage";

// ─── Register ───────────────────────────────────────────────────────────────

export function RegisterPage() {
  const { register, login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();
  const next = safeNext(params.get("next"));

  const [fullName, setFullName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [formError, setFormError] = useState<FormErrorState>(EMPTY_FORM_ERROR);
  const [loading, setLoading] = useState(false);

  const checks = useMemo(
    () => [
      { label: "8–72 characters", ok: password.length >= 8 && password.length <= 72 },
      { label: "At least one letter", ok: /[a-zA-Z]/.test(password) },
      { label: "At least one digit", ok: /\d/.test(password) },
    ],
    [password],
  );
  const strength = checks.filter((c) => c.ok).length;

  async function onSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    setFormError(EMPTY_FORM_ERROR);
    setLoading(true);

    const trimmedEmail = email.trim();
    const trimmedName = fullName.trim();

    try {
      await register({ email: trimmedEmail, password, full_name: trimmedName });
      await login({ email: trimmedEmail, password });
      router.push(next);
    } catch (error) {
      setFormError(describeError(error));
    } finally {
      setLoading(false);
    }
  }

  return (
    <AuthCard title="Create your free account" subtitle="Start tracking accuracy, streaks, and weak topics today.">
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <Input
          label="Full name"
          required
          leadingIcon="user"
          placeholder="Aarav Sharma"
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
          leadingIcon="mail"
          placeholder="you@example.com"
          value={email}
          onChange={(event) => setEmail(event.target.value)}
          error={formError.fields["email"]}
          autoComplete="email"
        />
        <div>
          <PasswordInput
            label="Password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
            error={formError.fields["password"]}
            autoComplete="new-password"
          />
          <div className="mt-2.5 flex gap-1" aria-hidden="true">
            {[1, 2, 3].map((level) => (
              <span
                key={level}
                className={cn(
                  "h-1 flex-1 rounded-full transition-colors",
                  strength >= level
                    ? strength === 3
                      ? "bg-primary"
                      : "bg-forge"
                    : "bg-surface-3",
                )}
              />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            {checks.map((c) => (
              <li
                key={c.label}
                className={cn("flex items-center gap-1 text-[11px]", c.ok ? "text-success" : "text-muted")}
              >
                <Icon name={c.ok ? "check-circle" : "info"} size={11} />
                {c.label}
              </li>
            ))}
          </ul>
        </div>
        <ErrorBanner message={formError.message} />
        <Button type="submit" size="lg" loading={loading} className="w-full">
          Create account
          <Icon name="arrow-right" size={16} />
        </Button>
      </form>

      <p className="mt-6 border-t border-line pt-5 text-center text-sm text-muted">
        Already have an account?{" "}
        <Link
          href={next !== "/dashboard" ? `/login?next=${encodeURIComponent(next)}` : "/login"}
          className="font-semibold text-primary hover:underline"
        >
          Log in
        </Link>
      </p>
    </AuthCard>
  );
}

RegisterPage.displayName = "RegisterPage";

// ─── Reset password ─────────────────────────────────────────────────────────

export function ResetPasswordPage() {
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
      <AuthCard title="Choose a new password" subtitle="Use 8–72 characters with at least one letter and one digit.">
        {done ? (
          <SuccessBanner>Your password has been updated. Log in with your new password.</SuccessBanner>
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
            <ErrorBanner message={error} />
            <Button type="submit" size="lg" loading={loading} className="w-full">
              Reset password
            </Button>
          </form>
        )}
        <p className="mt-6 text-center text-sm text-muted">
          <Link href="/login" className="font-semibold text-primary hover:underline">
            Back to log in
          </Link>
        </p>
      </AuthCard>
    );
  }

  return (
    <AuthCard title="Reset your password" subtitle="Enter your account email and we'll send a secure reset link.">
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
          />
          <ErrorBanner message={error} />
          <Button type="submit" size="lg" loading={loading} className="w-full">
            Send reset link
          </Button>
        </form>
      )}
      <p className="mt-6 text-center text-sm text-muted">
        <Link href="/login" className="font-semibold text-primary hover:underline">
          Back to log in
        </Link>
      </p>
    </AuthCard>
  );
}

ResetPasswordPage.displayName = "ResetPasswordPage";
