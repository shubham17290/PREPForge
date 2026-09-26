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
  AuthProviderProps,
  AuthStatus,
  LoginCredentials,
  RegisterPayload,
} from "./auth-provider";

// -----------------------------------------------------------------------------
// Pages — route-level auth screens
// -----------------------------------------------------------------------------

/** Login screen — `/login`. Reads `?next=` for post-login redirect. */
export { LoginPage } from "./auth-pages";

/** Registration screen — `/register`. Auto-logs in after success. */
export { RegisterPage } from "./auth-pages";

/** Password reset request screen — `/reset-password`. */
export { ResetPasswordPage } from "./auth-pages";

// -----------------------------------------------------------------------------
// Hooks — feature-local
// -----------------------------------------------------------------------------

/** Encapsulates login form state, validation, and submit flow. */
export { useLogin } from "./use-login";
