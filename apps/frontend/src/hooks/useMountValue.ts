"use client";
import { useRef } from "react";

/**
 * Captures the value present on first render and never updates.
 * Useful to freeze a value before a mount animation starts.
 */
export function useMountValue<T>(value: T): T {
  const ref = useRef<T>(value);
  return ref.current;
}
