"use client";

// Login form logic — state, submit, error handling, and post-login redirect.
//
// Design notes:
// - Reads `?next=` from the URL, guards against open-redirect attacks
//   (only same-origin relative paths are accepted).
// - Field-level errors come from `ApiError.fieldErrors`; the form-level
//   message shows the top-level API error text.
// - Kept feature-local: the hook is only useful inside the login flow.

import { useCallback, useState, type FormEvent } from "react";
import { useRouter, useSearchParams } from "next/navigation";
import { ApiError } from "@/lib/api";
import { useAuth } from "@/hooks/use-auth";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface LoginErrors {
  /** Per-field errors keyed by field name (e.g. `{ email: "Invalid" }`). */
  readonly fields: Record<string, string>;
  /** Top-level error message shown above the submit button. */
  readonly message: string;
}

export interface UseLoginResult {
  readonly email: string;
  readonly password: string;
  readonly setEmail: (value: string) => void;
  readonly setPassword: (value: string) => void;
  readonly errors: LoginErrors;
  readonly loading: boolean;
  /** Form submit handler. Wire it to `<form onSubmit={submit}>`. */
  readonly submit: (event: FormEvent<HTMLFormElement>) => Promise<void>;
}

// -----------------------------------------------------------------------------
// Constants & helpers
// -----------------------------------------------------------------------------

const DEFAULT_NEXT = "/dashboard";
const EMPTY_ERRORS: LoginErrors = { fields: {}, message: "" };

/**
 * Accepts only same-origin relative paths. Rejects absolute URLs
 * (`https://evil.com`) and protocol-relative URLs (`//evil.com`).
 */
function safeNext(raw: string | null): string {
  if (!raw) return DEFAULT_NEXT;
  if (!raw.startsWith("/")) return DEFAULT_NEXT;
  if (raw.startsWith("//")) return DEFAULT_NEXT;
  return raw;
}

function describeError(error: unknown): LoginErrors {
  if (error instanceof ApiError) {
    return {
      fields: error.fieldErrors ?? {},
      message: error.message,
    };
  }
  if (error instanceof Error) {
    return {
      fields: {},
      message: error.message || "Something went wrong.",
    };
  }
  return { fields: {}, message: "Something went wrong." };
}

// -----------------------------------------------------------------------------
// Hook
// -----------------------------------------------------------------------------

/**
 * Encapsulates the login form: credentials state, submit handling,
 * field + form error surface, and post-login redirect.
 *
 * @example
 * const { email, password, setEmail, setPassword, errors, loading, submit } = useLogin();
 */
export function useLogin(): UseLoginResult {
  const { login } = useAuth();
  const router = useRouter();
  const params = useSearchParams();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [errors, setErrors] = useState<LoginErrors>(EMPTY_ERRORS);
  const [loading, setLoading] = useState(false);

  const submit = useCallback(
    async (event: FormEvent<HTMLFormElement>) => {
      event.preventDefault();
      setErrors(EMPTY_ERRORS);
      setLoading(true);

      try {
        await login({ email: email.trim(), password });
        router.push(safeNext(params.get("next")));
      } catch (error) {
        setErrors(describeError(error));
      } finally {
        setLoading(false);
      }
    },
    [login, router, params, email, password],
  );

  return {
    email,
    password,
    setEmail,
    setPassword,
    errors,
    loading,
    submit,
  };
}
