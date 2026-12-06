// Canonical formatter lives in `@/lib/format` (null-safe, en-IN). Re-exported here
// so existing `@/utils/format` and `@/lib/format` importers share one implementation.
export * from "@/lib/format";
export type { DateInput, NumberInput } from "@/lib/format";
