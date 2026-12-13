import { describe, expect, it } from "vitest";
import { buildNatAnswer } from "./nat-answer";

describe("buildNatAnswer", () => {
  it("sends only the value key the server accepts for NAT", () => {
    expect(buildNatAnswer("42")).toEqual({ value: "42" });
    expect(Object.keys(buildNatAnswer("1.5e-3") ?? {})).toEqual(["value"]);
  });

  it("clears the answer on blank input", () => {
    expect(buildNatAnswer("")).toBeNull();
    expect(buildNatAnswer("   ")).toBeNull();
  });
});
