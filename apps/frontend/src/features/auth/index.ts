// -----------------------------------------------------------------------------
// features/auth — public API surface.
//
// Import from `@/features/auth` rather than deep file paths.
//
// Note: `useAuth()` is NOT re-exported here — it lives in `@/hooks/use-auth`
// and is the single shared consumer for the auth context across the app.
// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// Provider — context + component
// -----------------------------------------------------------------------------

/** Auth context + provider. Wrap the app shell with `<AuthProvider>`. */
export { AuthProvider, AuthContext } from "./auth-provider";

export type {
  AuthContextValue,
  AuthStatus,
  LoginCredentials,
  RegisterPayload,
} from "./auth-provider";

// -----------------------------------------------------------------------------
// Pages — route-level auth screens
// -----------------------------------------------------------------------------

/** Login screen — `/login`. Reads `?next=` for post-login redirect. */
export { LoginPage } from "./login-page";

/** Registration screen — `/register`. Auto-logs in after success. */
export { RegisterPage } from "./register-page";

/** Password reset request screen — `/reset-password`. */
export { ResetPasswordPage } from "./reset-password-page";
export { describeError, EMPTY_FORM_ERROR } from "./auth-errors";
export type { FormErrorState } from "./auth-errors";
