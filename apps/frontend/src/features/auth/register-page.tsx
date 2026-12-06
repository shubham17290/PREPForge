"use client";

import type { FormEvent } from "react";
import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { safeNext } from "@/lib/redirect";
import { Button } from "@/components/ui/button";
import { Input, PasswordInput } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { useAuth } from "@/hooks/use-auth";
import { cn } from "@/lib/utils";
import { AuthCard, ErrorBanner, SuccessBanner } from "./auth-shared";
import { describeError, EMPTY_FORM_ERROR, type FormErrorState } from "./auth-errors";
import { pushWithProgress } from "@/lib/route-progress-store";

/** Reads ?next= (client-only) and renders the register view. */
export function RegisterPage() {
  const params = useSearchParams();
  return <RegisterView next={safeNext(params.get("next"))} />;
}

/** Search-param-free register view — also used as the server-rendered Suspense fallback. */
export function RegisterView({ next = "/dashboard" }: { next?: string }) {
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
      pushWithProgress(router, next);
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
