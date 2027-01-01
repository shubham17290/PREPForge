import { describe, expect, it } from "vitest";
// The resolver lives beside next.config.mjs (plain ESM, loaded by Next before
// any TS compilation); its types are declared in api-proxy-target.d.mts.
import { isPrivateOrLocalHost, resolveApiProxyTarget } from "../../api-proxy-target.mjs";

describe("resolveApiProxyTarget", () => {
  it("defaults to the local backend for local dev (no hosted env)", () => {
    expect(resolveApiProxyTarget({}).target).toBe("http://127.0.0.1:4000");
    expect(resolveApiProxyTarget({ API_PROXY_TARGET: "http://127.0.0.1:4000" }).target).toBe(
      "http://127.0.0.1:4000",
    );
  });

  it("fails a hosted (Vercel) build when the proxy target is missing", () => {
    expect(() => resolveApiProxyTarget({ VERCEL: "1" })).toThrow(/API_PROXY_TARGET is not set/);
    expect(() =>
      resolveApiProxyTarget({ VERCEL: "1", NEXT_PUBLIC_API_BASE_URL: "/api/v1" }),
    ).toThrow(/API_PROXY_TARGET is not set/);
  });

  it("fails a hosted build when the proxy target is localhost/private", () => {
    for (const target of [
      "http://127.0.0.1:4000",
      "http://localhost:4000",
      "https://192.168.1.10",
      "https://10.0.0.5:4000",
      "https://172.16.0.9",
      "https://[::1]:4000",
      "https://backend.internal",
      "https://backend",
    ]) {
      expect(() => resolveApiProxyTarget({ VERCEL: "1", API_PROXY_TARGET: target })).toThrow(
        /localhost\/private/,
      );
    }
  });

  it("accepts a public https target on a hosted build, adding a missing scheme", () => {
    expect(
      resolveApiProxyTarget({ VERCEL: "1", API_PROXY_TARGET: "https://api.example.com/" }).target,
    ).toBe("https://api.example.com");
    const schemeless = resolveApiProxyTarget({
      VERCEL: "1",
      API_PROXY_TARGET: "api.example.com",
    });
    expect(schemeless.target).toBe("https://api.example.com");
    expect(schemeless.schemeAdded).toBe(true);
  });

  it("honours the BACKEND_INTERNAL_URL / API_INTERNAL_URL aliases", () => {
    expect(
      resolveApiProxyTarget({ VERCEL: "1", BACKEND_INTERNAL_URL: "https://api.example.com" })
        .target,
    ).toBe("https://api.example.com");
  });

  it("REQUIRE_API_PROXY_TARGET=1 makes a missing target fatal anywhere", () => {
    expect(() => resolveApiProxyTarget({ REQUIRE_API_PROXY_TARGET: "1" })).toThrow(
      /API_PROXY_TARGET is not set/,
    );
  });

  it("does not require a proxy target when the API base is absolute", () => {
    const resolved = resolveApiProxyTarget({
      VERCEL: "1",
      NEXT_PUBLIC_API_BASE_URL: "https://api.example.com/api/v1",
    });
    expect(resolved.usesProxy).toBe(false);
  });

  it("rejects a malformed or non-http(s) target with a clear error", () => {
    expect(() => resolveApiProxyTarget({ API_PROXY_TARGET: "ftp://api.example.com" })).toThrow(
      /must be an http\(s\) URL/,
    );
    expect(() => resolveApiProxyTarget({ API_PROXY_TARGET: "https://exa mple.com" })).toThrow(
      /not a valid URL/,
    );
  });
});

describe("isPrivateOrLocalHost", () => {
  it("classifies loopback, RFC1918, link-local, CGNAT and ULA hosts as private", () => {
    for (const host of [
      "localhost",
      "api.localhost",
      "127.0.0.1",
      "127.5.0.9",
      "0.0.0.0",
      "10.1.2.3",
      "172.31.255.1",
      "192.168.0.1",
      "169.254.1.1",
      "100.64.0.1",
      "::1",
      "fe80::1",
      "fd00::1",
      "::ffff:127.0.0.1",
      "db.local",
      "backend",
    ]) {
      expect(isPrivateOrLocalHost(host), host).toBe(true);
    }
  });

  it("classifies public hosts as public", () => {
    for (const host of [
      "api.example.com",
      "gate-pyq-backend.onrender.com",
      "8.8.8.8",
      "172.32.0.1",
      "192.169.0.1",
      "2606:4700:4700::1111",
    ]) {
      expect(isPrivateOrLocalHost(host), host).toBe(false);
    }
  });
});
