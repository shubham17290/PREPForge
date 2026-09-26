// Scroll utilities — body scroll lock, smooth scroll, and visibility helpers.
//
// Design notes:
// - All functions guard against SSR (`typeof document === "undefined"`).
// - Scroll lock uses a ref-count so nested locks (modal inside modal) work
//   correctly — the body only re-enables scroll when the last lock is released.
// - Uses `overflow: hidden` + scrollbar compensation to prevent layout shift.

// -----------------------------------------------------------------------------
// Constants
// -----------------------------------------------------------------------------

/** Attribute used to mark a locked body — prevents double-locking hacks. */
const SCROLL_LOCK_ATTR = "data-scroll-locked";

/** Padding-right CSS variable set during lock, consumed by fixed elements. */
export const SCROLLBAR_VAR = "--scrollbar-width";

// -----------------------------------------------------------------------------
// Scroll lock
// -----------------------------------------------------------------------------

let lockCount = 0;
let originalOverflow = "";
let originalPaddingRight = "";

/** Computes the current page's scrollbar width (0 on touch devices). */
function measureScrollbarWidth(): number {
  if (typeof window === "undefined") return 0;
  return window.innerWidth - document.documentElement.clientWidth;
}

/**
 * Disables body scroll. Safe to call multiple times (ref-counted) — nested
 * locks only re-enable scroll when every lock has been released.
 *
 * @returns A release function. Call it to decrement the lock.
 */
export function lockBodyScroll(): () => void {
  if (typeof document === "undefined") {
    return () => {};
  }

  lockCount += 1;

  if (lockCount === 1) {
    // First lock — capture the current state and apply.
    originalOverflow = document.body.style.overflow;
    originalPaddingRight = document.body.style.paddingRight;

    const scrollbarWidth = measureScrollbarWidth();
    document.body.style.overflow = "hidden";
    if (scrollbarWidth > 0) {
      document.body.style.paddingRight = `${scrollbarWidth}px`;
    }
    document.documentElement.style.setProperty(
      SCROLLBAR_VAR,
      `${scrollbarWidth}px`,
    );
    document.body.setAttribute(SCROLL_LOCK_ATTR, "true");
  }

  let released = false;
  return () => {
    if (released) return;
    released = true;

    lockCount = Math.max(0, lockCount - 1);

    if (lockCount === 0) {
      // Last lock released — restore original state.
      document.body.style.overflow = originalOverflow;
      document.body.style.paddingRight = originalPaddingRight;
      document.documentElement.style.removeProperty(SCROLLBAR_VAR);
      document.body.removeAttribute(SCROLL_LOCK_ATTR);
    }
  };
}

// -----------------------------------------------------------------------------
// Smooth scroll
// -----------------------------------------------------------------------------

export interface ScrollToOptions {
  /** Extra offset in px (e.g. fixed header height). Default: 0. */
  readonly offset?: number;
  /** Whether to smooth-scroll. Default: true (respects reduced motion). */
  readonly smooth?: boolean;
}

/**
 * Scrolls the page to the element with the given id.
 * Respects `prefers-reduced-motion`.
 */
export function scrollToId(id: string, options: ScrollToOptions = {}): void {
  if (typeof document === "undefined") return;
  const target = document.getElementById(id);
  if (!target) return;

  const { offset = 0, smooth = true } = options;
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  const top = target.getBoundingClientRect().top + window.scrollY - offset;

  window.scrollTo({
    top,
    behavior: smooth && !reduceMotion ? "smooth" : "auto",
  });
}

/**
 * Scrolls the page to the top.
 */
export function scrollToTop(smooth = true): void {
  if (typeof window === "undefined") return;
  const reduceMotion = window.matchMedia(
    "(prefers-reduced-motion: reduce)",
  ).matches;

  window.scrollTo({
    top: 0,
    behavior: smooth && !reduceMotion ? "smooth" : "auto",
  });
}

// -----------------------------------------------------------------------------
// Visibility
// -----------------------------------------------------------------------------

/**
 * Scrolls an element into view if it's not already fully visible.
 * Useful for focusing inputs inside scrollable panels.
 */
export function scrollIntoViewIfNeeded(
  element: HTMLElement | null,
  options: ScrollIntoViewOptions = { block: "nearest", inline: "nearest" },
): void {
  if (!element || typeof element.scrollIntoView !== "function") return;
  element.scrollIntoView({
    behavior: "smooth",
    ...options,
  });
}

// -----------------------------------------------------------------------------
// State helpers
// -----------------------------------------------------------------------------

/** True when the page is scrolled past `threshold` px from the top. */
export function isScrolledPast(threshold = 0): boolean {
  if (typeof window === "undefined") return false;
  return window.scrollY > threshold;
}
