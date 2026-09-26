// Form validation — pure, framework-agnostic validators.
//
// Design notes:
// - Each validator returns `string | undefined` — undefined means valid.
//   This matches the `fieldErrors: Record<string, string>` shape used by
//   `ApiError.fieldErrors` and the auth forms.
// - No external deps (zod, yup). Pure regex + rules — small, tree-shakeable.
// - Rules mirror `LIMITS` from `@/lib/constants` so client and server agree.
// - Validation is intentionally permissive — the backend is the source of
//   truth. Client-side errors are UX sugar, not security.

import { LIMITS } from "./constants";

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

/** Result of a validator — `undefined` when valid, string when not. */
export type ValidationError = string | undefined;

// -----------------------------------------------------------------------------
// Email
// -----------------------------------------------------------------------------

/**
 * Pragmatic email regex. Matches the same shape browsers use for
 * `<input type="email">` — not RFC 5322 complete, deliberately.
 */
const EMAIL_REGEX = /^[^\s@]+@[^\s@]+\.[^\s@]+$/;

export function validateEmail(value: string): ValidationError {
  const trimmed = value.trim();
  if (!trimmed) return "Email is required.";
  if (trimmed.length > LIMITS.email.max) {
    return `Email must be ${LIMITS.email.max} characters or fewer.`;
  }
  if (!EMAIL_REGEX.test(trimmed)) return "Enter a valid email address.";
  return undefined;
}

// -----------------------------------------------------------------------------
// Password
// -----------------------------------------------------------------------------

const HAS_LETTER = /[A-Za-z]/;
const HAS_DIGIT = /[0-9]/;

export function validatePassword(value: string): ValidationError {
  if (!value) return "Password is required.";
  if (value.length < LIMITS.password.min) {
    return `Password must be at least ${LIMITS.password.min} characters.`;
  }
  if (value.length > LIMITS.password.max) {
    return `Password must be ${LIMITS.password.max} characters or fewer.`;
  }
  if (!HAS_LETTER.test(value)) {
    return "Password must contain at least one letter.";
  }
  if (!HAS_DIGIT.test(value)) {
    return "Password must contain at least one digit.";
  }
  return undefined;
}

/** Confirmation field — matches two password inputs. */
export function validatePasswordConfirm(
  password: string,
  confirm: string,
): ValidationError {
  if (!confirm) return "Please confirm your password.";
  if (password !== confirm) return "Passwords do not match.";
  return undefined;
}

// -----------------------------------------------------------------------------
// Name
// -----------------------------------------------------------------------------

export function validateName(value: string): ValidationError {
  const trimmed = value.trim();
  if (!trimmed) return "Name is required.";
  if (trimmed.length < LIMITS.name.min) {
    return `Name must be at least ${LIMITS.name.min} characters.`;
  }
  if (trimmed.length > LIMITS.name.max) {
    return `Name must be ${LIMITS.name.max} characters or fewer.`;
  }
  return undefined;
}

// -----------------------------------------------------------------------------
// Generic text
// -----------------------------------------------------------------------------

export function validateTitle(value: string): ValidationError {
  const trimmed = value.trim();
  if (!trimmed) return "Title is required.";
  if (trimmed.length < LIMITS.title.min) {
    return `Title must be at least ${LIMITS.title.min} characters.`;
  }
  if (trimmed.length > LIMITS.title.max) {
    return `Title must be ${LIMITS.title.max} characters or fewer.`;
  }
  return undefined;
}

export function validateNotes(value: string): ValidationError {
  if (value.length > LIMITS.notes.max) {
    return `Notes must be ${LIMITS.notes.max} characters or fewer.`;
  }
  return undefined;
}

// -----------------------------------------------------------------------------
// Required
// -----------------------------------------------------------------------------

export function validateRequired(
  value: string,
  fieldName = "This field",
): ValidationError {
  if (!value.trim()) return `${fieldName} is required.`;
  return undefined;
}

// -----------------------------------------------------------------------------
// Composer
// -----------------------------------------------------------------------------

/**
 * Runs multiple validators in order and returns the first error.
 * Useful when a field has several rules.
 *
 * @example
 * const error = firstError(
 *   () => validateRequired(email, "Email"),
 *   () => validateEmail(email),
 * );
 */
export function firstError(
  ...validators: ReadonlyArray<() => ValidationError>
): ValidationError {
  for (const validate of validators) {
    const error = validate();
    if (error) return error;
  }
  return undefined;
}

/**
 * Collects errors for a map of fields into a `Record<string, string>` —
 * exactly the shape consumed by `Input`'s `error` prop.
 *
 * @example
 * const errors = collectErrors({
 *   email: validateEmail(email),
 *   password: validatePassword(password),
 * });
 * // errors: { email: "Enter a valid email address." }
 */
export function collectErrors(
  fieldErrors: Record<string, ValidationError>,
): Record<string, string> {
  const out: Record<string, string> = {};
  for (const [field, error] of Object.entries(fieldErrors)) {
    if (error) out[field] = error;
  }
  return out;
}
