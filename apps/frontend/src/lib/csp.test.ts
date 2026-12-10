import { describe, expect, it } from "vitest";
import { buildCsp, createNonce, extractNonceFromCsp, PERMISSIONS_POLICY } from "./csp";

describe("csp", () => {
  it("generates unique base64 nonces that round-trip through buildCsp/extractNonceFromCsp", () => {
    const a = createNonce();
    const b = createNonce();
    expect(a).not.toBe(b);
    expect(a).toMatch(/^[A-Za-z0-9+/]+={0,2}$/);
    const csp = buildCsp({ nonce: a, isDev: false, isHttps: true });
    expect(extractNonceFromCsp(csp)).toBe(a);
  });

  it("locks down scripts, objects, base-uri, forms, and framing in production", () => {
    const csp = buildCsp({ nonce: "abc123", isDev: false, isHttps: true });
    expect(csp).toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic'");
    expect(csp).not.toContain("'unsafe-eval'");
    expect(csp).not.toContain("script-src 'self' 'nonce-abc123' 'strict-dynamic' 'unsafe-inline'");
    expect(csp).toContain("object-src 'none'");
    expect(csp).toContain("base-uri 'self'");
    expect(csp).toContain("form-action 'self'");
    expect(csp).toContain("frame-ancestors 'none'");
    expect(csp).toContain("upgrade-insecure-requests");
  });

  it("omits upgrade-insecure-requests on plain HTTP and allows dev HMR only in dev", () => {
    const httpProd = buildCsp({ nonce: "n1", isDev: false, isHttps: false });
    expect(httpProd).not.toContain("upgrade-insecure-requests");
    const dev = buildCsp({
      nonce: "n2",
      isDev: true,
      isHttps: false,
      apiOrigin: "https://api.example.com",
    });
    expect(dev).toContain("'unsafe-eval'");
    expect(dev).toContain("ws:");
    expect(dev).toContain("connect-src 'self' https://api.example.com");
  });

  it("ignores malformed nonce values and exposes a restrictive Permissions-Policy", () => {
    expect(extractNonceFromCsp("script-src 'nonce-bad value'")).toBeUndefined();
    // `script-src-elem` must not shadow the real `script-src` directive.
    expect(
      extractNonceFromCsp(
        "default-src 'self'; script-src-elem 'nonce-Zm9v'; script-src 'nonce-YmFy' 'strict-dynamic'",
      ),
    ).toBe("YmFy");
    expect(extractNonceFromCsp(null)).toBeUndefined();
    expect(PERMISSIONS_POLICY).toContain("camera=()");
    expect(PERMISSIONS_POLICY).toContain("geolocation=()");
  });
});
