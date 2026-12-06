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
import { Icon, type IconName } from "@/components/ui/icon";
import { ThemeToggle } from "@/components/ui/theme-toggle";
import { BrandLockup } from "@/components/layout/brand-logo";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";

interface AuthCardProps {
  readonly title: string;
  readonly subtitle: string;
  readonly children: ReactNode;
}

const ASSURANCES: ReadonlyArray<{ icon: IconName; title: string; desc: string }> = [
  {
    icon: "shield",
    title: "Official GATE marking",
    desc: "−1/3 & −2/3 on MCQs, zero negative on MSQ & NAT.",
  },
  {
    icon: "target",
    title: "Weak-topic radar",
    desc: "See accuracy per topic and launch focused recovery sets.",
  },
  {
    icon: "clock",
    title: "Exam-realistic timed mocks",
    desc: "Sealed verdicts, palette navigation & auto-submit.",
  },
];

const DEFAULT_NEXT = "/dashboard";

/**
 * Same-origin post-login redirect target. Rejects protocol-relative ("//x"),
 * backslash ("/\\x" — browsers normalise it to "//x"), control characters, and
 * anything that resolves to another origin.
 */
export function safeNext(raw: string | null): string {
  if (!raw || !raw.startsWith("/") || raw.startsWith("//")) return DEFAULT_NEXT;
  if (/[\\\u0000-\u001f\u007f]/.test(raw)) return DEFAULT_NEXT;
  try {
    const base = "https://prepforge.invalid";
    const url = new URL(raw, base);
    if (url.origin !== base) return DEFAULT_NEXT;
    return `${url.pathname}${url.search}${url.hash}`;
  } catch {
    return DEFAULT_NEXT;
  }
}

function AuthCard({ title, subtitle, children }: AuthCardProps) {
  return (
    <div className="grid min-h-dvh bg-bg lg:grid-cols-2">
      {/* Brand / value panel */}
      <aside className="hidden border-r border-line-subtle bg-bg px-12 py-10 lg:flex lg:flex-col lg:justify-between xl:px-16">
        <Link href="/" className="w-fit rounded-md2" aria-label="PREPForge home">
          <BrandLockup markSize={32} />
        </Link>

        <div className="max-w-md">
          <p className="font-mono text-xs uppercase tracking-[0.14em] text-muted">
            GATE CS &amp; IT · PYQ Workspace
          </p>
          <h2 className="mt-4 text-4xl font-semibold leading-[1.1] tracking-[-0.03em] text-ink xl:text-[42px]">
            Practice deliberately. Measure honestly.
          </h2>
          <p className="mt-4 text-base leading-relaxed text-secondary">
            One calm workspace for previous year questions, timed mock sessions, and focused
            revision.
          </p>
          <ul className="mt-10 space-y-5 border-t border-line-subtle pt-8">
            {ASSURANCES.map((item) => (
              <li key={item.title} className="flex gap-3.5">
                <span className="mt-0.5 flex h-8 w-8 shrink-0 items-center justify-center rounded-md2 border border-line bg-surface text-secondary">
                  <Icon name={item.icon} size={15} />
                </span>
                <div>
                  <p className="text-sm font-medium text-ink">{item.title}</p>
                  <p className="mt-0.5 text-sm leading-relaxed text-secondary">{item.desc}</p>
                </div>
              </li>
            ))}
          </ul>
        </div>

        <p className="text-xs text-muted">
          Built for aspirants, by aspirants. Your progress syncs across sessions.
        </p>
      </aside>

      {/* Form panel */}
      <main id="main-content" className="flex min-h-dvh flex-col px-4 py-6 sm:px-8 sm:py-8">
        <div className="flex items-center justify-between">
          <Link href="/" className="rounded-md2 lg:invisible" aria-label="PREPForge home">
            <BrandLockup markSize={30} />
          </Link>
          <div className="flex items-center gap-1">
            <Link
              href="/"
              className="inline-flex items-center gap-1.5 rounded-md2 px-2.5 py-1.5 text-xs text-secondary transition-colors hover:text-ink"
            >
              <Icon name="arrow-left" size={14} />
              Home
            </Link>
            <ThemeToggle />
          </div>
        </div>

        <div className="flex flex-1 items-center justify-center py-10 sm:py-12">
          <div className="w-full max-w-[400px]">
            <h1 className="text-2xl font-semibold tracking-tight text-ink sm:text-[28px]">
              {title}
            </h1>
            <p className="mt-2 text-sm leading-relaxed text-secondary">{subtitle}</p>
            <div className="mt-7">{children}</div>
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
      className="flex items-start gap-2.5 rounded-md2 border border-line bg-surface px-3.5 py-3 text-sm text-secondary"
    >
      <Icon name="check-circle" size={17} className="mt-0.5 shrink-0 text-ink" />
      <span>{children}</span>
    </div>
  );
}

// ─── Login ──────────────────────────────────────────────────────────────────

const DEMO_STUDENT = {
  email: "dev-seed@gate-pyq.local",
  password: "dev-passw0rd-1",
} as const;

/** Reads ?next= (client-only) and renders the login view. */
export function LoginPage() {
  const params = useSearchParams();
  return <LoginView next={safeNext(params.get("next"))} />;
}

/** Search-param-free login view — also used as the server-rendered fallback. */
export function LoginView({ next = DEFAULT_NEXT }: { next?: string }) {
  const { login } = useAuth();
  const router = useRouter();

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
            <Link
              href="/reset-password"
              className="text-xs font-medium text-secondary transition-colors hover:text-ink"
            >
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
          className="mt-4 flex w-full items-center justify-between gap-2 rounded-md2 border border-line bg-surface px-3.5 py-2.5 text-left transition-colors hover:border-line-strong hover:bg-surface-2"
        >
          <span>
            <span className="block text-xs font-medium text-ink">Demo seed student</span>
            <span className="block font-mono text-[11px] text-muted">
              {DEMO_STUDENT.email} · {DEMO_STUDENT.password}
            </span>
          </span>
          <span className="text-xs font-medium text-secondary">Autofill →</span>
        </button>
      )}

      <p className="mt-6 border-t border-line-subtle pt-5 text-center text-sm text-secondary">
        New to PREPForge?{" "}
        <Link
          href={next !== "/dashboard" ? `/register?next=${encodeURIComponent(next)}` : "/register"}
          className="font-medium text-ink underline-offset-4 hover:underline"
        >
          Create a free account
        </Link>
      </p>
    </AuthCard>
  );
}

LoginPage.displayName = "LoginPage";

// ─── Register ───────────────────────────────────────────────────────────────

/** Reads ?next= (client-only) and renders the registration view. */
export function RegisterPage() {
  const params = useSearchParams();
  return <RegisterView next={safeNext(params.get("next"))} />;
}

/** Search-param-free registration view — also used as the server-rendered fallback. */
export function RegisterView({ next = DEFAULT_NEXT }: { next?: string }) {
  const { register, login } = useAuth();
  const router = useRouter();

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
    <AuthCard
      title="Create your free account"
      subtitle="Start tracking accuracy, streaks, and weak topics today."
    >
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
          <div className="mt-2.5 flex gap-1.5" aria-hidden="true">
            {[1, 2, 3].map((level) => (
              <span
                key={level}
                className={cn(
                  "h-1 flex-1 rounded-full transition-colors",
                  strength >= level ? (strength === 3 ? "bg-primary" : "bg-muted") : "bg-surface-3",
                )}
              />
            ))}
          </div>
          <ul className="mt-2 flex flex-wrap gap-x-3 gap-y-1">
            {checks.map((c) => (
              <li
                key={c.label}
                className={cn(
                  "flex items-center gap-1 text-[11px]",
                  c.ok ? "text-ink" : "text-muted",
                )}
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

      <p className="mt-6 border-t border-line-subtle pt-5 text-center text-sm text-secondary">
        Already have an account?{" "}
        <Link
          href={next !== "/dashboard" ? `/login?next=${encodeURIComponent(next)}` : "/login"}
          className="font-medium text-ink underline-offset-4 hover:underline"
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
          />
          <ErrorBanner message={error} />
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
