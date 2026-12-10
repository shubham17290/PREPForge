// Client-only signal bridge so programmatic `router.push` / `router.replace`
// transitions (login redirect, start/finish practice, admin save, guard bounce)
// trigger the same top progress bar as `<Link>` clicks. No-op during SSR.

import type { AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";

type ProgressStartListener = (targetHref: string | undefined) => void;

const listeners = new Set<ProgressStartListener>();

export function startRouteProgress(targetHref?: string): void {
  if (typeof window === "undefined" || listeners.size === 0) return;
  for (const listener of listeners) listener(targetHref);
}

export function onRouteProgressStart(listener: ProgressStartListener): () => void {
  if (typeof window === "undefined") return () => {};
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

/** `router.push` that also activates the top route-progress bar on slow transitions. */
export function pushWithProgress(router: AppRouterInstance, href: string): void {
  startRouteProgress(href);
  router.push(href);
}

/** `router.replace` that also activates the top route-progress bar on slow transitions. */
export function replaceWithProgress(router: AppRouterInstance, href: string): void {
  startRouteProgress(href);
  router.replace(href);
}
