// Same-origin post-auth redirect sanitizer.
//
// Prevents open redirects after login/register via `?next=`. A naive
// `startsWith("/") && !startsWith("//")` check is NOT sufficient: WHATWG URL
// parsing treats backslashes as path separators on special schemes, so
// `new URL("/\\evil.com", base)` resolves to `https://evil.com/`.

const FALLBACK_PATH = "/dashboard";
const SYNTHETIC_ORIGIN = "https://prepforge.internal";
// Backslash, C0 controls, ASCII whitespace, DEL, and C1 controls are rejected
// outright before URL normalization.
const UNSAFE_CHARS = /[\\\u0000-\u0020\u007f-\u009f]/;

export function safeNext(raw: string | null | undefined, fallback = FALLBACK_PATH): string {
  if (typeof raw !== "string" || raw.length === 0 || raw.length > 2_048) return fallback;
  if (!raw.startsWith("/") || raw.startsWith("//") || UNSAFE_CHARS.test(raw)) return fallback;

  try {
    // Defense-in-depth: proxies/servers that decode percent-encoding before
    // re-parsing must not turn `/%5cevil.com` or `/%2f%2fevil.com` into an
    // external redirect. Validate the decoded path against the same rules.
    const decoded = decodeURIComponent(raw);
    if (!decoded.startsWith("/") || decoded.startsWith("//") || UNSAFE_CHARS.test(decoded)) {
      return fallback;
    }

    const parsed = new URL(raw, SYNTHETIC_ORIGIN);
    if (parsed.origin !== SYNTHETIC_ORIGIN || !parsed.pathname.startsWith("/")) return fallback;
    // Never redirect back into an auth screen loop.
    if (parsed.pathname === "/login" || parsed.pathname.startsWith("/login/")) return fallback;
    return `${parsed.pathname}${parsed.search}${parsed.hash}`;
  } catch {
    return fallback;
  }
}
