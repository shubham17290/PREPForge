import type { ChangeEvent } from "react";

// -----------------------------------------------------------------------------
// Primitives
// -----------------------------------------------------------------------------

export type ID = string;
export type Timestamp = string;
export type DateString = string;

// -----------------------------------------------------------------------------
// Wrappers
// -----------------------------------------------------------------------------

export type Nullable<T> = T | null;
export type Maybe<T> = T | null | undefined;
export type MaybeNull<T> = T | null;

// -----------------------------------------------------------------------------
// Async
// -----------------------------------------------------------------------------

export type AsyncStatus = "idle" | "loading" | "success" | "error";

export type AsyncState<T> = {
  status: AsyncStatus;
  data: T | null;
  error: Error | null;
};

// -----------------------------------------------------------------------------
// Forms
// -----------------------------------------------------------------------------

export type FormErrors<T> = Partial<Record<keyof T, string>>;

export type ChangeHandler<T = HTMLInputElement> = (
  event: ChangeEvent<T>,
) => void;

// -----------------------------------------------------------------------------
// Sorting
// -----------------------------------------------------------------------------

export type SortDir = "asc" | "desc";

export type SortSpec<T> = {
  key: keyof T;
  dir: SortDir;
};

// -----------------------------------------------------------------------------
// Utility types
// -----------------------------------------------------------------------------

export type Lazy<T> = () => T;
export type ValueOf<T> = T[keyof T];

export type DeepReadonly<T> = T extends (infer U)[]
  ? ReadonlyArray<DeepReadonly<U>>
  : T extends object
    ? { readonly [K in keyof T]: DeepReadonly<T[K]> }
    : T;

export type KeysOfType<T, U> = {
  [K in keyof T]: T[K] extends U ? K : never;
}[keyof T];

export type NonEmptyArray<T> = [T, ...T[]];

export type ExtractByTag<T, K> = T extends { tag: K } ? T : never;

export type Prettify<T> = { [K in keyof T]: T[K] } & {};

// -----------------------------------------------------------------------------
// Runtime helpers
// -----------------------------------------------------------------------------

export function resolveLazy<T>(value: T | (() => T)): T {
  return typeof value === "function" ? (value as () => T)() : value;
}

export function isNonEmpty(value: unknown): value is string {
  return typeof value === "string" && value.trim().length > 0;
}
