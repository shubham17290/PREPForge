// PREPForge — brand constants (single source of truth for product name, nav labels, tone).
// PG-STD-01: prototype branding layer built on top of the existing UI tokens.

// -----------------------------------------------------------------------------
// Types
// -----------------------------------------------------------------------------

export interface NavItem {
  readonly href: string;
  readonly label: string;
}

export interface BrandConfig {
  readonly name: string;
  readonly tagline: string;
  readonly shortName: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly accentInk: string;
}

// -----------------------------------------------------------------------------
// Brand
// -----------------------------------------------------------------------------

/**
 * Product-level brand constants. The accent palette mirrors the CSS tokens
 * (`--accent`, `--accent-soft`, `--accent-ink`) — keep them in sync if either
 * side changes.
 */
export const BRAND = {
  name: "PREPForge",
  tagline: "Forge your GATE CS & IT prep with real previous-year questions.",
  shortName: "PF",
  // A "forge" accent (amber) paired with the existing academic primary —
  // teal merged into amber (PD-1 Decision 2 / PD-2a D3). Mirrors --accent tokens.
  accent: "#f59e0b", // amber-500
  accentSoft: "rgba(245, 158, 11, 0.14)", // amber @ 14% wash
  accentInk: "#fde68a", // amber-200 (text on dark accent wash)
} as const satisfies BrandConfig;

// -----------------------------------------------------------------------------
// Navigation
// -----------------------------------------------------------------------------

/** Canonical student navigation. Order matters — it drives the rail and mobile bar. */
export const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/subjects", label: "Subjects" },
  { href: "/practice", label: "Practice" },
  { href: "/history", label: "History" },
  { href: "/bookmarks", label: "Bookmarks" },
  { href: "/mistakes", label: "Mistakes" },
  { href: "/analytics", label: "Analytics" },
  { href: "/notes", label: "Notes" },
] as const satisfies readonly NavItem[];

/** Single admin entry point shown in the account menu. */
export const ADMIN_NAV = {
  href: "/admin",
  label: "Admin",
} as const satisfies NavItem;

// -----------------------------------------------------------------------------
// Derived types
// -----------------------------------------------------------------------------

/** Union of every student nav href — useful for typed route helpers. */
export type NavHref = (typeof NAV)[number]["href"];

/** Union of every student nav label. */
export type NavLabel = (typeof NAV)[number]["label"];

/** Admin entry point href literal. */
export type AdminNavHref = typeof ADMIN_NAV.href;

/** Admin entry point label literal. */
export type AdminNavLabel = typeof ADMIN_NAV.label;
