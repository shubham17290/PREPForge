"use client";

import { useState, type FormEvent } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { safeNext } from "@/lib/redirect";
import { env } from "@/lib/env";
import { Button } from "@/components/ui/button";
import { Input, PasswordInput } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { useAuth } from "@/hooks/use-auth";
import { AuthCard, ErrorBanner } from "./auth-shared";
import { describeError, EMPTY_FORM_ERROR, type FormErrorState } from "./auth-errors";
import { pushWithProgress } from "@/lib/route-progress-store";

const DEMO_STUDENT = {
  email: "dev-seed@gate-pyq.local",
  password: "dev-passw0rd-1",
} as const;

/** Statically prerendered — no search-params needed at render time. */
export function LoginPage() {
  return <LoginView />;
}

/** The only place ?next= is read: at form-submit time, always the live URL. */
export function LoginView() {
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
      pushWithProgress(router, currentNextParam());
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
        <Link href="/register" className="font-medium text-ink underline-offset-4 hover:underline">
          Create a free account
        </Link>
      </p>
    </AuthCard>
  );
}

LoginPage.displayName = "LoginPage";

// ─── Register ───────────────────────────────────────────────────────────────

/** Live ?next= at action time — immune to the prerender/hydration prop race. */
function currentNextParam(): string {
  if (typeof window === "undefined") return "/dashboard";
  return safeNext(new URLSearchParams(window.location.search).get("next"));
}
