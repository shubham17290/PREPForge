import type { IconName } from "@/components/ui/icon";

export interface NavEntry {
  href: string;
  label: string;
  icon: IconName;
  description: string;
  adminOnly?: boolean;
}

export const WORKSPACE_NAV: readonly NavEntry[] = [
  { href: "/dashboard", label: "Dashboard", icon: "dashboard", description: "Your prep overview" },
  { href: "/practice", label: "Practice", icon: "practice", description: "Build a custom session" },
  {
    href: "/subjects",
    label: "Subjects",
    icon: "subjects",
    description: "Browse syllabus & topics",
  },
  { href: "/history", label: "History", icon: "history", description: "Past sessions & scores" },
] as const;

export const REVIEW_NAV: readonly NavEntry[] = [
  { href: "/analytics", label: "Analytics", icon: "analytics", description: "Accuracy & trends" },
  { href: "/mistakes", label: "Mistakes", icon: "mistakes", description: "Retry weak questions" },
  { href: "/bookmarks", label: "Bookmarks", icon: "bookmark", description: "Saved questions" },
  { href: "/notes", label: "Notes", icon: "notes", description: "Your personal annotations" },
] as const;

export const ADMIN_SECTION_NAV: readonly NavEntry[] = [
  { href: "/admin/questions", label: "Questions", icon: "layers", description: "Review & publish" },
  {
    href: "/admin/reports",
    label: "Report queue",
    icon: "flag",
    description: "Student error reports",
  },
  {
    href: "/admin/subjects",
    label: "Subjects",
    icon: "subjects",
    description: "Manage subjects",
    adminOnly: true,
  },
  {
    href: "/admin/topics",
    label: "Topics",
    icon: "filter",
    description: "Manage topic taxonomy",
    adminOnly: true,
  },
  {
    href: "/admin/users",
    label: "Users",
    icon: "user",
    description: "Roles & access",
    adminOnly: true,
  },
  {
    href: "/admin/audit",
    label: "Audit log",
    icon: "shield",
    description: "Governance trail",
    adminOnly: true,
  },
] as const;

export function isActiveRoute(pathname: string, href: string): boolean {
  if (href === "/practice" && pathname.startsWith("/results")) return true;
  return pathname === href || pathname.startsWith(`${href}/`);
}

const ROUTE_TITLES: Array<{ match: RegExp; title: string; section: string }> = [
  { match: /^\/dashboard/, title: "Dashboard", section: "Workspace" },
  { match: /^\/practice\/[^/]+/, title: "Practice session", section: "Practice" },
  { match: /^\/practice/, title: "Practice", section: "Workspace" },
  { match: /^\/results/, title: "Session results", section: "Practice" },
  { match: /^\/subjects\/[^/]+/, title: "Topics", section: "Syllabus" },
  { match: /^\/subjects/, title: "Subjects", section: "Syllabus" },
  { match: /^\/questions/, title: "Question detail", section: "Review" },
  { match: /^\/analytics/, title: "Performance", section: "Insights" },
  { match: /^\/mistakes/, title: "Mistake notebook", section: "Review" },
  { match: /^\/bookmarks/, title: "Bookmarks", section: "Review" },
  { match: /^\/notes/, title: "Notes", section: "Review" },
  { match: /^\/history/, title: "Practice history", section: "Workspace" },
  { match: /^\/profile/, title: "Profile", section: "Account" },
  { match: /^\/admin\/questions/, title: "Question studio", section: "Admin" },
  { match: /^\/admin\/subjects/, title: "Subjects", section: "Admin" },
  { match: /^\/admin\/topics/, title: "Topics", section: "Admin" },
  { match: /^\/admin\/users/, title: "User management", section: "Admin" },
  { match: /^\/admin\/audit/, title: "Audit log", section: "Admin" },
  { match: /^\/admin/, title: "Overview", section: "Admin" },
];

export function routeContext(pathname: string): { title: string; section: string } {
  if (pathname.startsWith("/practice/")) {
    return { title: "Live session", section: "Practice" };
  }
  for (const item of ROUTE_TITLES) {
    if (item.match.test(pathname)) return { title: item.title, section: item.section };
  }
  return { title: "PREPForge", section: "GATE CS & IT" };
}
