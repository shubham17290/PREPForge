"use client";

import { createContext, useContext, useMemo, type ReactNode } from "react";
import { useReducedMotion } from "@/hooks/useReducedMotion";
import { useMediaQuery } from "@/hooks/useMediaQuery";

type MotionContextValue = {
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
  const isTouch = useMediaQuery("(hover: none), (pointer: coarse)");

  const value = useMemo<MotionContextValue>(
    () => ({
      reducedMotion,
      isTouch,
      enableRich: !reducedMotion && !isTouch,
    }),
    [reducedMotion, isTouch],
  );

  return (
    <MotionContext.Provider value={value}>{children}</MotionContext.Provider>
  );
}

export function useMotionCtx() {
  return useContext(MotionContext);
}
