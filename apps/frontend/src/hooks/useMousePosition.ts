// src/hooks/useMousePosition.ts
"use client";
import { useEffect, useRef } from "react";

export type MouseCallback = (x: number, y: number, e: PointerEvent) => void;

/**
 * Global pointermove listener, throttled to one callback per animation frame.
 * Never triggers React state updates — consumers must mutate the DOM directly.
 * SSR-safe: all browser APIs run inside `useEffect`.
 */
export function useMousePosition(callback: MouseCallback, enabled = true): void {
  const cbRef = useRef<MouseCallback>(callback);
  useEffect(() => {
    cbRef.current = callback;
  });

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    let raf = 0;
    let pending: PointerEvent | null = null;

    const flush = (): void => {
      raf = 0;
      if (pending) {
        const e = pending;
        pending = null;
        cbRef.current(e.clientX, e.clientY, e);
      }
    };

    const handler = (e: PointerEvent): void => {
      pending = e;
      if (raf) return;
      raf = requestAnimationFrame(flush);
    };

    window.addEventListener("pointermove", handler, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handler);
      if (raf) cancelAnimationFrame(raf);
      pending = null;
    };
  }, [enabled]);
}

