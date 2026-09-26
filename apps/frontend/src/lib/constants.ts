// App-wide constants — single source of truth for magic numbers and config.
//
// Rule: if a value is used in more than one place, it belongs here.
// Rule: if a value is a one-off inline number, keep it inline.

// -----------------------------------------------------------------------------
// App metadata
// -----------------------------------------------------------------------------

/** Canonical app name — mirrors `BRAND.name` for non-UI contexts. */
export const APP_NAME = "PREPForge";

// -----------------------------------------------------------------------------
// Pagination
// -----------------------------------------------------------------------------

/** Default page size for paginated lists. */
export const DEFAULT_PAGE_SIZE = 20;

/** Available page size options for pagination selectors. */
export const PAGE_SIZE_OPTIONS = [10, 20, 50, 100] as const;

// -----------------------------------------------------------------------------
// Timeouts & durations
// -----------------------------------------------------------------------------

/** HTTP request timeout (ms). Passed to `api.*` by default. */
export const REQUEST_TIMEOUT_MS = 30_000;

/** How long toast notifications stay visible (ms). */
export const TOAST_DURATION_MS = 4_000;

/** Reveal-on-scroll animation duration (ms). */
export const REVEAL_DURATION_MS = 500;

/** Standard button loading spinner size — kept in sync with `Button` component. */
export const DEBOUNCE_SEARCH_MS = 300;

// -----------------------------------------------------------------------------
// Layout
// -----------------------------------------------------------------------------

/** Left icon rail width on desktop (matches Tailwind `w-16`). */
export const RAIL_WIDTH_PX = 64;

/** Mobile bottom bar height in px. */
export const MOBILE_BAR_HEIGHT_PX = 56;

/** Breakpoint (px) at which rail appears and mobile-bar disappears. */
export const DESKTOP_BREAKPOINT_PX = 768;

// -----------------------------------------------------------------------------
// Form limits
// -----------------------------------------------------------------------------

export const LIMITS = {
  /** Full name: characters. */
  name: { min: 2, max: 80 },
  /** Email: characters. */
  email: { max: 254 },
  /** Password: characters. */
  password: { min: 8, max: 72 },
  /** Question title / subject name. */
  title: { min: 2, max: 200 },
  /** Notes / free-form text. */
  notes: { max: 5_000 },
} as const;

// -----------------------------------------------------------------------------
// Practice session
// -----------------------------------------------------------------------------

export const PRACTICE = {
  /** Number of questions per default practice set. */
  questionsPerSet: 20,
  /** Timer per question in seconds (0 = no timer). */
  secondsPerQuestion: 90,
  /** Segment states rendered in the progress bar. */
  segmentCount: 20,
} as const;

// -----------------------------------------------------------------------------
// Animation
// -----------------------------------------------------------------------------

export const MOTION = {
  /** Standard spring config for pointer-tracking effects. */
  spring: { stiffness: 220, damping: 24, mass: 0.5 },
  /** Reveal easing curve (ease-out-expo). */
  easing: "cubic-bezier(0.16, 1, 0.3, 1)",
  /** Magnetic button max offset in px. */
  magneticOffset: 6,
  /** Tilt card max rotation in degrees. */
  tiltDegrees: 2.5,
  /** Cursor glow radius in px. */
  glowRadius: 280,
} as const;

// -----------------------------------------------------------------------------
// Keyboard
// -----------------------------------------------------------------------------

export const KEYS = {
  enter: "Enter",
  escape: "Escape",
  tab: "Tab",
  arrowUp: "ArrowUp",
  arrowDown: "ArrowDown",
  arrowLeft: "ArrowLeft",
  arrowRight: "ArrowRight",
  space: " ",
} as const;

// -----------------------------------------------------------------------------
// Query params
// -----------------------------------------------------------------------------

export const QUERY_PARAMS = {
  /** Post-login redirect target. */
  next: "next",
  /** Search / filter query string. */
  q: "q",
  /** Page number. */
  page: "page",
  /** Page size. */
  pageSize: "page_size",
} as const;
