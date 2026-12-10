// Content-Security-Policy construction + nonce parsing.
//
// Next.js reads `Content-Security-Policy` from the forwarded request headers
// during App Router rendering and automatically nonces its own bootstrap /
// Flight scripts when `script-src` contains `'nonce-<value>'`. Our inline
// theme/sidebar init script reads the same nonce via `extractNonceFromCsp`.

const CSP_NONCE_SOURCE_REGEX = /^'nonce-([A-Za-z0-9+/_-]+={0,2})'$/;

export function createNonce(): string {
  const bytes = new Uint8Array(16);
  crypto.getRandomValues(bytes);
  let binary = "";
  for (const byte of bytes) binary += String.fromCharCode(byte);
  return btoa(binary);
}

export function extractNonceFromCsp(cspHeaderValue: string | null | undefined): string | undefined {
  if (!cspHeaderValue) return undefined;
  const directives = cspHeaderValue.split(";").map((d) => d.trim());
  const hasDirectiveName = (value: string, name: string) =>
    value === name || value.startsWith(`${name} `);
  const directive =
    directives.find((d) => hasDirectiveName(d, "script-src")) ??
    directives.find((d) => hasDirectiveName(d, "default-src"));
  if (!directive) return undefined;
  for (const source of directive.split(/\s+/).slice(1)) {
    const match = source.trim().match(CSP_NONCE_SOURCE_REGEX);
    if (match) return match[1];
  }
  return undefined;
}

export interface CspOptions {
  readonly nonce: string;
  readonly isDev: boolean;
  /** Enable upgrade-insecure-requests / HSTS only on HTTPS requests. */
  readonly isHttps: boolean;
  /** Extra connect-src origin when NEXT_PUBLIC_API_BASE_URL is an absolute URL. */
  readonly apiOrigin?: string | null;
  /** Vercel preview deployments load the vercel.live commenting toolbar. */
  readonly isVercelPreview?: boolean;
}

export function buildCsp({
  nonce,
  isDev,
  isHttps,
  apiOrigin,
  isVercelPreview = false,
}: CspOptions): string {
  // Vercel Live injects non-nonced toolbar scripts on preview deployments only;
  // production always enforces per-request nonces + 'strict-dynamic'.
  const scriptSources = isVercelPreview
    ? ["'self'", "'unsafe-inline'", "https://vercel.live"]
    : [`'self'`, `'nonce-${nonce}'`, "'strict-dynamic'"];
  if (isDev) scriptSources.push("'unsafe-eval'");

  const connectSources = new Set<string>(["'self'"]);
  if (apiOrigin && /^https?:\/\//.test(apiOrigin)) connectSources.add(apiOrigin);
  if (isVercelPreview) {
    connectSources.add("https://vercel.live");
    connectSources.add("wss://ws-us3.pusher.com");
  }
  if (isDev) {
    connectSources.add("ws:");
    connectSources.add("http://localhost:*");
    connectSources.add("http://127.0.0.1:*");
  }

  const directives = [
    "default-src 'self'",
    `script-src ${scriptSources.join(" ")}`,
    // Inline style attributes are used for dynamic bar widths / brand mark sizing;
    // style-src 'unsafe-inline' does not weaken script execution protection.
    "style-src 'self' 'unsafe-inline'",
    "img-src 'self' data: blob:",
    "font-src 'self' data:",
    `connect-src ${[...connectSources].join(" ")}`,
    "worker-src 'self' blob:",
    "media-src 'self'",
    "manifest-src 'self'",
    "object-src 'none'",
    "base-uri 'self'",
    "form-action 'self'",
    `frame-src ${isVercelPreview ? "https://vercel.live" : "'none'"}`,
    "frame-ancestors 'none'",
    // Browsers POST violations to the backend; it is rate-limited and always
    // answers 204. No third-party reporting endpoint is configured.
    "report-uri /api/v1/csp-report",
  ];
  if (!isDev && isHttps) directives.push("upgrade-insecure-requests");
  return directives.join("; ");
}

export const PERMISSIONS_POLICY =
  "camera=(), microphone=(), geolocation=(), browsing-topics=(), interest-cohort=(), payment=(), usb=()";
