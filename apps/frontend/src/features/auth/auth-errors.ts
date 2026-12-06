import { ApiError } from "@/lib/api";

export interface FormErrorState {
  readonly fields: Record<string, string>;
  readonly message: string;
}

export const EMPTY_FORM_ERROR: FormErrorState = { fields: {}, message: "" };

const FIELD_LABELS: Record<string, string> = {
  email: "Email",
  password: "Password",
  new_password: "Password",
  confirm_password: "Confirm password",
  full_name: "Full name",
  token: "Reset link",
};

/** Turns backend `"new_password" must be at least 8 characters.` into `Password must be ...`. */
export function humanizeFieldMessage(field: string, message: string): string {
  const label =
    FIELD_LABELS[field] ??
    field
      .replace(/_/g, " ")
      .replace(/^./, (c) => c.toUpperCase());
  return message.replace(new RegExp(`^["']${field}["']`), label);
}

export function describeError(error: unknown): FormErrorState {
  if (error instanceof ApiError) {
    const fields = error.fieldErrors ?? {};
    // Validation failures put the actionable reason on the field detail while the
    // top-level message is only "Validation failed". Surface that reason in the
    // banner too so forms without a matching field key still explain what failed.
    const humanizedFields = Object.fromEntries(
      Object.entries(fields).map(([key, msg]) => [key, humanizeFieldMessage(key, msg)]),
    );
    const firstFieldMessage = Object.values(humanizedFields)[0];
    const message =
      error.code === "VALIDATION_ERROR" && firstFieldMessage ? firstFieldMessage : error.message;
    return { fields: humanizedFields, message };
  }
  if (error instanceof Error) {
    return { fields: {}, message: error.message || "Something went wrong." };
  }
  return { fields: {}, message: "Something went wrong." };
}
