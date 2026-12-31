// Server-only upstream resolution for same-origin `/api/*` requests.
//
// Plain ESM with no imports: `next.config.mjs` loads this before any TS
// compilation, and the unit tests import it directly. Keep it dependency-free.
//
// Contract:
// - Local dev / CI: an unset target defaults to the local backend, and an
//   explicit localhost target is fine (CI's E2E job proxies to 127.0.0.1).
// - Hosted build (VERCEL set, or REQUIRE_API_PROXY_TARGET=1): a missing or
//   localhost/private target is a hard build failure. A hosted build that
//   silently proxies /api/* to 127.0.0.1 ships a broken app (every API call
//   404s at runtime); failing the build surfaces the misconfiguration in the
//   deploy log instead, where it can actually be fixed.
// - An absolute NEXT_PUBLIC_API_BASE_URL bypasses the proxy entirely, so no
//   target is required in that mode.

export const LOCAL_API_PROXY_TARGET = "http://127.0.0.1:4000";

function parseIpv4(host) {
  const parts = host.split(".");
  if (parts.length !== 4) return null;
  const octets = parts.map((part) => (/^\d{1,3}$/.test(part) ? Number(part) : NaN));
  if (octets.some((octet) => Number.isNaN(octet) || octet > 255)) return null;
  return octets;
}

function isPrivateIpv4([a, b]) {
  return (
    a === 0 || // "this host" / unspecified
    a === 10 || // RFC1918
    a === 127 || // loopback
    (a === 169 && b === 254) || // link-local
    (a === 172 && b >= 16 && b <= 31) || // RFC1918
    (a === 192 && b === 168) || // RFC1918
    (a === 100 && b >= 64 && b <= 127) || // CGNAT shared address space
    (a === 198 && (b === 18 || b === 19)) || // benchmarking
    a >= 240 // reserved / broadcast
  );
}

/**
 * True when `hostname` can only resolve on a local/private network — i.e. a
 * hosted deployment (Vercel) could never reach it as a public upstream.
 */
export function isPrivateOrLocalHost(hostname) {
  const host = String(hostname ?? "")
    .trim()
    .toLowerCase()
    .replace(/^\[|\]$/g, "")
    .replace(/\.$/, "");
  if (!host) return true;
  if (host === "localhost" || host.endsWith(".localhost")) return true;
  if (host.endsWith(".local") || host.endsWith(".internal")) return true;

  const ipv4 = parseIpv4(host);
  if (ipv4) return isPrivateIpv4(ipv4);

  if (host.includes(":")) {
    // IPv6 literal (URL.hostname keeps the brackets off in Node).
    if (host === "::1" || host === "::") return true;
    const mapped = host.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) {
      const mappedIpv4 = parseIpv4(mapped[1]);
      return mappedIpv4 ? isPrivateIpv4(mappedIpv4) : true;
    }
    const firstHextet = parseInt(host.split(":")[0] || "0", 16);
    if (Number.isNaN(firstHextet)) return true;
    if ((firstHextet & 0xffc0) === 0xfe80) return true; // fe80::/10 link-local
    if ((firstHextet & 0xfe00) === 0xfc00) return true; // fc00::/7 unique-local
    return false;
  }

  // A single-label name ("backend", "db") only resolves inside a private
  // network / container compose network, never on a public host.
  if (!host.includes(".")) return true;
  return false;
}

/**
 * Resolve the `/api/*` rewrite target from an env map (process.env in
 * next.config.mjs, a literal in tests).
 *
 * Returns `{ target, usesProxy, schemeAdded }`; throws with an actionable
 * message on a hosted build whose target is missing or unreachable.
 */
export function resolveApiProxyTarget(env) {
  const rawTarget = (env.API_PROXY_TARGET || env.BACKEND_INTERNAL_URL || env.API_INTERNAL_URL || "")
    .trim()
    .replace(/\/+$/, "");

  // Accept "api.example.com" as well as "https://api.example.com". Any other
  // explicit scheme is a config error, not a schemeless host.
  if (/^[a-z][a-z0-9+.-]*:\/\//i.test(rawTarget) && !/^https?:\/\//i.test(rawTarget)) {
    throw new Error(`[next.config] API_PROXY_TARGET must be an http(s) URL, got "${rawTarget}".`);
  }
  const schemeAdded = Boolean(rawTarget) && !/^https?:\/\//i.test(rawTarget);
  const configuredTarget = schemeAdded ? `https://${rawTarget}` : rawTarget;

  // The browser only goes through the proxy when the API base is same-origin
  // ("/api/v1", the default). An absolute or protocol-relative
  // NEXT_PUBLIC_API_BASE_URL bypasses it.
  const apiBase = (env.NEXT_PUBLIC_API_BASE_URL || "/api/v1").trim();
  const usesProxy = apiBase.startsWith("/") && !apiBase.startsWith("//");

  if (configuredTarget) {
    let url;
    try {
      url = new URL(configuredTarget);
    } catch {
      throw new Error(
        `[next.config] API_PROXY_TARGET is not a valid URL: "${configuredTarget}". ` +
          "Set API_PROXY_TARGET=https://<your-api-host> (no trailing slash).",
      );
    }
    if (url.protocol !== "http:" && url.protocol !== "https:") {
      throw new Error(
        `[next.config] API_PROXY_TARGET must be an http(s) URL, got "${configuredTarget}".`,
      );
    }
    const hosted = Boolean(env.VERCEL) || env.REQUIRE_API_PROXY_TARGET === "1";
    if (usesProxy && hosted && isPrivateOrLocalHost(url.hostname)) {
      throw new Error(
        `[next.config] API_PROXY_TARGET points at a localhost/private host ("${url.hostname}"), ` +
          "which a hosted deployment cannot reach — every /api call would fail at runtime. " +
          "Set API_PROXY_TARGET=https://<your-api-host> (no trailing slash) in the deployment env.",
      );
    }
    return { target: configuredTarget, usesProxy, schemeAdded };
  }

  const hosted = Boolean(env.VERCEL) || env.REQUIRE_API_PROXY_TARGET === "1";
  if (usesProxy && hosted) {
    throw new Error(
      "[next.config] API_PROXY_TARGET is not set, so /api/* would proxy to " +
        `${LOCAL_API_PROXY_TARGET}. On a hosted deployment every API call will fail — set ` +
        "API_PROXY_TARGET=https://<your-api-host> (no trailing slash) in the deployment env.",
    );
  }
  return { target: LOCAL_API_PROXY_TARGET, usesProxy, schemeAdded: false };
}
