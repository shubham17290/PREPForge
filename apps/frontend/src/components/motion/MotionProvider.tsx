"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useMediaQuery } from "@/hooks/useMediaQuery";
import { useDesktopHoverCapable } from "./use-desktop-hover";

export type MotionContextValue = {
  reducedMotion: boolean;
  isTouch: boolean;
  enableRich: boolean;
};

const MotionContext = createContext<MotionContextValue>({
  reducedMotion: false,
  isTouch: false,
  enableRich: true,
});

export function MotionProvider({ children }: { children: ReactNode }) {
  const reducedMotion = useReducedMotion();
  // Touch = no hover OR coarse pointer. SSR-safe (false until mount).
  const isTouch = useMediaQuery("(hover: none), (pointer: coarse)");
  // Rich pointer effects (glow / magnet / tilt) only on hover-capable
  // desktop viewports (hover:hover + pointer:fine + min-width:768px).
  // SSR-safe (false until mount) — no hydration mismatch, no mobile attach.
  const desktopHover = useDesktopHoverCapable();

  const value = useMemo<MotionContextValue>(
    () => ({
      reducedMotion,
      isTouch,
      enableRich: !reducedMotion && desktopHover && !isTouch,
    }),
    [reducedMotion, desktopHover, isTouch],
  );

  return (
    <MotionContext.Provider value={value}>{children}</MotionContext.Provider>
  );
}

export function useMotionCtx(): MotionContextValue {
  return useContext(MotionContext);
}
