// CORS/CSRF origin enforcement (src/index.ts): an explicitly allowlisted
// Origin is the documented direct cross-site deployment and must not be
// rejected solely for Sec-Fetch-Site: cross-site, while every other
// cross-site mutation stays rejected. No database route is exercised —
// the mutation target is an unknown path, so passing the guard is a 404.
import { describe, expect, it } from "vitest";
import request from "supertest";
import app from "../index";
import { config } from "../core/config/env";

const TARGET = "/api/v1/no-such-route";

describe("CSRF origin enforcement", () => {
  it("allows a cross-site mutation from an explicitly allowlisted origin", async () => {
    const res = await request(app)
      .post(TARGET)
      .set("Origin", config.corsOrigin)
      .set("Sec-Fetch-Site", "cross-site")
      .send({});
    expect(res.status).toBe(404);
  });

  it("rejects cross-site mutations from non-allowlisted or missing origins", async () => {
    const evil = await request(app)
      .post(TARGET)
      .set("Origin", "https://evil.example")
      .set("Sec-Fetch-Site", "cross-site")
      .send({});
    expect(evil.status).toBe(403);
    expect(evil.body.error.code).toBe("FORBIDDEN_ORIGIN");

    const noOrigin = await request(app).post(TARGET).set("Sec-Fetch-Site", "cross-site").send({});
    expect(noOrigin.status).toBe(403);
    expect(noOrigin.body.error.code).toBe("FORBIDDEN_ORIGIN");
  });

  it("same-host trust does not exempt a cross-site mutation", async () => {
    const res = await request(app)
      .post(TARGET)
      .set("Host", "api.example.test")
      .set("Origin", "http://api.example.test")
      .set("Sec-Fetch-Site", "cross-site")
      .send({});
    expect(res.status).toBe(403);
    expect(res.body.error.code).toBe("FORBIDDEN_ORIGIN");
  });

  it("still rejects a disallowed origin without Sec-Fetch-Site, and allows same-origin", async () => {
    const evil = await request(app).post(TARGET).set("Origin", "https://evil.example").send({});
    expect(evil.status).toBe(403);

    const sameOrigin = await request(app)
      .post(TARGET)
      .set("Origin", config.corsOrigin)
      .set("Sec-Fetch-Site", "same-origin")
      .send({});
    expect(sameOrigin.status).toBe(404);
  });
});
