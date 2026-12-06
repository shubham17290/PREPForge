"use client";

// Monochrome top navigation progress bar. Appears only when a navigation takes
// >140ms so instant cached/prefetched transitions never flash a loading bar.
import { useEffect, useRef, useState } from "react";
import { usePathname, useSearchParams } from "next/navigation";
import { cn } from "@/lib/utils";
import { onRouteProgressStart } from "@/lib/route-progress-store";

type Phase = "idle" | "waiting" | "active" | "done";

export function RouteProgress() {
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const locationKey = `${pathname}?${searchParams?.toString() ?? ""}`;

  const [phase, setPhase] = useState<Phase>("idle");
  const [progress, setProgress] = useState(0);
  const locationRef = useRef(locationKey);
  const pendingRef = useRef(false);
  const timersRef = useRef<number[]>([]);

  const clearTimers = () => {
    for (const id of timersRef.current) window.clearTimeout(id);
    timersRef.current = [];
  };

  // Complete whenever the route (path or query) actually commits.
  useEffect(() => {
    locationRef.current = locationKey;
    if (!pendingRef.current) return;
    clearTimers();
    pendingRef.current = false;
    setProgress(100);
    setPhase("done");
    timersRef.current.push(
      window.setTimeout(() => {
        setPhase("idle");
        setProgress(0);
      }, 220),
    );
  }, [locationKey]);

  useEffect(() => {
    let trickle: number | null = null;

    const start = (targetHref: string | null) => {
      if (targetHref) {
        const current = `${window.location.pathname}${window.location.search}`;
        if (targetHref === current) return;
      }
      clearTimers();
      pendingRef.current = true;
      setPhase("waiting");
      setProgress(0);
      timersRef.current.push(
        window.setTimeout(() => {
          if (!pendingRef.current) return;
          setProgress(18);
          setPhase("active");
          let value = 18;
          const step = () => {
            if (!pendingRef.current) return;
            value = Math.min(88, value + Math.max(1.5, (88 - value) * 0.12));
            setProgress(value);
            trickle = window.setTimeout(step, 220);
          };
          trickle = window.setTimeout(step, 220);
        }, 140),
      );
      // Safety settle in case navigation was aborted by a guard or error.
      timersRef.current.push(
        window.setTimeout(() => {
          if (!pendingRef.current) return;
          clearTimers();
          pendingRef.current = false;
          setPhase("idle");
          setProgress(0);
        }, 12_000),
      );
    };

    const onClick = (event: MouseEvent) => {
      if (event.defaultPrevented || event.button !== 0) return;
      if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const anchor = (event.target as Element | null)?.closest?.("a[href]");
      if (!(anchor instanceof HTMLAnchorElement)) return;
      if (anchor.target && anchor.target !== "_self") return;
      if (anchor.hasAttribute("download")) return;
      const url = new URL(anchor.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname === window.location.pathname && url.search === window.location.search)
        return;
      start(`${url.pathname}${url.search}`);
    };

    const onPopState = () => start(null);

    const unsubscribeProgrammatic = onRouteProgressStart((href) => start(href ?? null));

    document.addEventListener("click", onClick, true);
    window.addEventListener("popstate", onPopState);
    return () => {
      unsubscribeProgrammatic();
      document.removeEventListener("click", onClick, true);
      window.removeEventListener("popstate", onPopState);
      if (trickle !== null) window.clearTimeout(trickle);
      clearTimers();
    };
  }, []);

  return (
    <div
      aria-hidden="true"
      className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-0.5 overflow-hidden"
    >
      <div
        className={cn(
          "h-full origin-left bg-primary transition-[width,opacity] duration-200 ease-out",
          phase === "idle" || phase === "waiting" ? "opacity-0" : "opacity-100",
          phase === "done" && "opacity-0 transition-opacity duration-200",
        )}
        style={{ width: `${progress}%` }}
      />
    </div>
  );
}
