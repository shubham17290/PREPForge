// PREPForge — brand constants (single source of truth for product name, nav labels, tone).
// PG-STD-01: prototype branding layer built on top of the existing UI tokens.

export const BRAND = {
  name: "PREPForge",
  tagline: "Forge your GATE CS & IT prep with real previous-year questions.",
  shortName: "PF",
  // A "forge" accent (amber) paired with the existing academic primary —
  // teal merged into amber (PD-1 Decision 2 / PD-2a D3). Mirrors --accent tokens.
  accent: "#f59e0b", // amber-500
  accentSoft: "rgba(245, 158, 11, 0.14)", // amber @ 14% wash
  accentInk: "#fde68a", // amber-200 (text on dark accent wash)
} as const;

/** Canonical student navigation. Keep in sync with the navbar. */
export const NAV = [
  { href: "/dashboard", label: "Dashboard" },
  { href: "/subjects", label: "Subjects" },
  { href: "/practice", label: "Practice" },
  { href: "/history", label: "History" },
  { href: "/bookmarks", label: "Bookmarks" },
  { href: "/mistakes", label: "Mistakes" },
  { href: "/analytics", label: "Analytics" },
  { href: "/notes", label: "Notes" },
] as const;

export const ADMIN_NAV = { href: "/admin", label: "Admin" };