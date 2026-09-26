// src/hooks/useMousePosition.ts
"use client";
import { useEffect, useRef } from "react";

type MouseCallback = (x: number, y: number, e: PointerEvent) => void;

/**
 * Global pointermove listener, throttled to one callback per animation frame.
 * Never triggers React state updates — consumers must mutate the DOM directly.
 */
export function useMousePosition(callback: MouseCallback, enabled = true) {
  const cbRef = useRef(callback);
  useEffect(() => {
    cbRef.current = callback;
  });

  useEffect(() => {
    if (!enabled || typeof window === "undefined") return;

    let raf = 0;
    let pending: PointerEvent | null = null;

    const handler = (e: PointerEvent) => {
      pending = e;
      if (raf) return;
      raf = requestAnimationFrame(() => {
        raf = 0;
        if (pending) {
          cbRef.current(pending.clientX, pending.clientY, pending);
          pending = null;
        }
      });
    };

    window.addEventListener("pointermove", handler, { passive: true });
    return () => {
      window.removeEventListener("pointermove", handler);
      if (raf) cancelAnimationFrame(raf);
    };
  }, [enabled]);
}
