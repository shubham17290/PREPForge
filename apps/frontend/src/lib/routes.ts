// Typed route builders — single source of truth for app URLs.
//
// Design notes:
// - All routes are functions so dynamic segments stay type-safe.
// - Query strings use `qs()` from `@/lib/api` for consistent encoding.
// - Prefer importing from here over inline template strings.

import { qs } from "./api";

// -----------------------------------------------------------------------------
// Auth routes
// -----------------------------------------------------------------------------

export const routes = {
  // ---------------------------------------------------------------------------
  // Public
  // ---------------------------------------------------------------------------
  home: () => "/",
  login: (next?: string) => `/login${qs({ next })}`,
  register: () => "/register",
  resetPassword: () => "/reset-password",

  // ---------------------------------------------------------------------------
  // Student
  // ---------------------------------------------------------------------------
  dashboard: () => "/dashboard",
  profile: () => "/profile",
  subjects: () => "/subjects",
  subject: (subjectId: string) => `/subjects/${subjectId}`,

  questions: (params?: { subjectId?: string; topicId?: string }) =>
    `/questions${qs(params ?? {})}`,
  question: (questionId: string) => `/questions/${questionId}`,

  practice: (params?: {
    subjectId?: string;
    topicId?: string;
    setId?: string;
  }) => `/practice${qs(params ?? {})}`,
  practiceSession: (sessionId: string) => `/practice/${sessionId}`,
  practiceResults: (sessionId: string) => `/practice/${sessionId}/results`,

  history: () => "/history",
  bookmarks: () => "/bookmarks",
  mistakes: () => "/mistakes",
  analytics: () => "/analytics",
  notes: () => "/notes",

  // ---------------------------------------------------------------------------
  // Admin
  // ---------------------------------------------------------------------------
  adminRoot: () => "/admin",
  adminSubjects: () => "/admin/subjects",
  adminTopics: () => "/admin/topics",
  adminQuestions: () => "/admin/questions",
  adminAudit: () => "/admin/audit",
} as const;

// -----------------------------------------------------------------------------
// Convenience
// -----------------------------------------------------------------------------

/**
 * Returns `true` if `pathname` matches `href` exactly or as a parent segment.
 * Safe for highlighting nav items.
 *
 * @example
 * isActive("/practice/abc", "/practice")   // true
 * isActive("/practitioner", "/practice")   // false
 */
export function isActive(pathname: string, href: string): boolean {
  if (pathname === href) return true;
  return pathname.startsWith(`${href}/`);
}

/**
 * Extracts the `next` param from a login redirect URL.
 * Returns `undefined` if missing or unsafe (open-redirect guard).
 */
export function parseNextParam(search: string): string | undefined {
  const params = new URLSearchParams(search);
  const next = params.get("next");
  if (!next || !next.startsWith("/") || next.startsWith("//")) return undefined;
  return next;
}
