"use client";

import { useCallback, useEffect, useRef, useState } from "react";

/**
 * Protects long-form edits (admin question editor, inline notes) from accidental
 * loss on both hard reloads/tab close (`beforeunload`) and in-app Cancel/Back
 * navigation (via `requestNavigation` → caller renders `<ConfirmDialog>`).
 */
export function useUnsavedChangesGuard(isDirty: boolean) {
  const [pendingAction, setPendingAction] = useState<(() => void) | null>(null);
  const dirtyRef = useRef(isDirty);

  useEffect(() => {
    dirtyRef.current = isDirty;
  }, [isDirty]);

  useEffect(() => {
    if (!isDirty) return;
    const onBeforeUnload = (event: BeforeUnloadEvent) => {
      event.preventDefault();
      event.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [isDirty]);

  const requestNavigation = useCallback((action: () => void) => {
    if (!dirtyRef.current) {
      action();
      return;
    }
    setPendingAction(() => action);
  }, []);

  const cancelNavigation = useCallback(() => setPendingAction(null), []);

  const confirmNavigation = useCallback(() => {
    const action = pendingAction;
    setPendingAction(null);
    action?.();
  }, [pendingAction]);

  return {
    confirmOpen: pendingAction !== null,
    requestNavigation,
    cancelNavigation,
    confirmNavigation,
  };
}
