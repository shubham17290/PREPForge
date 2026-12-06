import { describe, expect, it } from "vitest";
import { ApiError } from "@/lib/api";
import { describeError } from "./auth-errors";

describe("describeError", () => {
  it("humanizes quoted snake_case field names from backend validation messages", () => {
    const err = new ApiError(422, "VALIDATION_ERROR", "Validation failed", [
      {
        field: "new_password",
        code: "VALIDATION_TOO_SHORT",
        message: '"new_password" must be at least 8 characters.',
      },
    ]);
    const out = describeError(err);
    expect(out.fields["new_password"]).toBe("Password must be at least 8 characters.");
    expect(out.message).toBe("Password must be at least 8 characters.");
  });

  it("promotes the first field detail into the banner for generic VALIDATION_ERROR", () => {
    const err = new ApiError(422, "VALIDATION_ERROR", "Validation failed", [
      { field: "email", code: "INVALID", message: '"email" must be a valid email address.' },
    ]);
    expect(describeError(err).message).toBe("Email must be a valid email address.");
  });

  it("falls back to Title Case words for unmapped field names", () => {
    const err = new ApiError(422, "VALIDATION_ERROR", "Validation failed", [
      {
        field: "target_subject_id",
        code: "INVALID",
        message: '"target_subject_id" is not a valid UUID.',
      },
    ]);
    expect(describeError(err).message).toBe("Target subject id is not a valid UUID.");
  });

  it("keeps specific non-validation API messages intact", () => {
    const err = new ApiError(401, "INVALID_CREDENTIALS", "Invalid email or password.");
    expect(describeError(err).message).toBe("Invalid email or password.");
  });

  it("handles plain Error and unknown throws safely", () => {
    expect(describeError(new Error("Network unreachable")).message).toBe("Network unreachable");
    expect(describeError(null).message).toBe("Something went wrong.");
    expect(describeError("").message).toBe("Something went wrong.");
  });
});
