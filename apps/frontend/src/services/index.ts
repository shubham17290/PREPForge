// PHASE 5 §14 — typed API functions, one per Phase 8 endpoint used by the UI.
import { api, qs } from "@/lib/api";
import { invalidateQueries, setQueryData } from "@/lib/query-cache";
import { fetchCompleteList } from "@/lib/complete-list";
import type {
  AttemptResponse,
  AdminQuestion,
  AdminSubject,
  AdminTopic,
  AuditEntry,
  BookmarkItem,
  CreatedSession,
  CurrentUser,
  DifficultyItem,
  HistoryItem,
  LoginResult,
  MistakeItem,
  NoteItem,
  Paginated,
  PersistedAttempt,
  PerformanceOverview,
  PublicQuestion,
  QuestionReportItem,
  QuestionReportReason,
  QuestionReportStatus,
  SessionQuestion,
  SessionResult,
  SessionState,
  SubjectPerformance,
  SubjectSummary,
  TopicPerformance,
  TopicSummary,
  TrendPoint,
  TypeItem,
  WeakTopic,
} from "@/types/api";

export type {
  AttemptResponse,
  AdminQuestion,
  AdminSubject,
  AdminTopic,
  AuditEntry,
  BookmarkItem,
  CreatedSession,
  DifficultyItem,
  HistoryItem,
  LoginResult,
  MistakeItem,
  NoteItem,
  Paginated,
  PerformanceOverview,
  PublicQuestion,
  SessionResult,
  SessionState,
  SubjectPerformance,
  SubjectSummary,
  TopicPerformance,
  TopicSummary,
  TrendPoint,
  TypeItem,
  WeakTopic,
};

// ─── Auth ────────────────────────────────────────────────────────────────────
export const authService = {
  register: (body: {
    email: string;
    password: string;
    full_name: string;
    target_subject_id?: string;
  }) =>
    api.post<{ id: string; email: string; full_name: string; role: string }>(
      "/auth/register",
      body,
    ),
  login: (body: { email: string; password: string }) => api.post<LoginResult>("/auth/login", body),
  logout: () => api.post<null>("/auth/logout"),
  me: () => api.get<CurrentUser>("/auth/me"),
  resetPassword: (email: string) => api.post<null>("/auth/reset-password", { email }),
  confirmPasswordReset: (token: string, newPassword: string) =>
    api.post<null>("/auth/reset-password/confirm", { token, new_password: newPassword }),
  /** Self-service profile edit. `target_subject_id: null` clears the target. */
  updateProfile: (body: { full_name?: string; target_subject_id?: string | null }) =>
    api.patch<CurrentUser>("/auth/me", body),
  /** Keeps this session; signs out every other device. */
  changePassword: (currentPassword: string, newPassword: string) =>
    api.post<null>("/auth/change-password", {
      current_password: currentPassword,
      new_password: newPassword,
    }),
};

// ─── Subjects & topics ───────────────────────────────────────────────────────
export const subjectsService = {
  list: () => api.get<Paginated<SubjectSummary>>("/subjects"),
  detail: (id: string) => api.get<SubjectSummary>(`/subjects/${id}`),
  topics: (subjectId: string) => api.get<Paginated<TopicSummary>>(`/subjects/${subjectId}/topics`),
  topicQuestions: (subjectId: string, topicId: string, page = 1) =>
    api.get<Paginated<PublicQuestion>>(
      `/subjects/${subjectId}/topics/${topicId}/questions${qs({ page })}`,
    ),
};

export const questionsService = {
  get: (id: string) => api.get<PublicQuestion>(`/questions/${id}`),
  list: (params: Record<string, string | number | string[] | undefined>) =>
    api.get<Paginated<PublicQuestion>>(`/questions${qs(params)}`),
};

// ─── Practice ────────────────────────────────────────────────────────────────
export interface PracticeFilters {
  subject_id?: string;
  topic_id?: string;
  year?: number;
  difficulty?: string;
  question_types?: string[];
}

// Client SWR keys use the `analytics:` namespace (Dashboard/Topbar/exam pick these up).
const PRACTICE_INVALIDATIONS = ["analytics:", "history:", "mistakes:", "subjects:"] as const;

export const practiceService = {
  create: async (body: {
    mode: string;
    filters: PracticeFilters;
    timed: boolean;
    question_count: number;
  }) => {
    const created = await api.post<CreatedSession>("/practice-sessions", body);
    invalidateQueries("history:");
    return created;
  },
  start: async (sessionId: string) => {
    const started = await api.post<SessionState>(`/practice-sessions/${sessionId}/start`);
    invalidateQueries("history:", "analytics:");
    return started;
  },
  state: (sessionId: string) => api.get<SessionState>(`/practice-sessions/${sessionId}`),
  questions: (sessionId: string) =>
    api.get<SessionQuestion[]>(`/practice-sessions/${sessionId}/questions`),
  attempt: async (
    sessionId: string,
    body: {
      question_id: string;
      answer: Record<string, unknown>;
      time_taken_seconds: number;
      marked_for_review?: boolean;
    },
  ) => {
    const result = await api.post<AttemptResponse>(
      `/practice-sessions/${sessionId}/attempts`,
      body,
    );
    invalidateQueries(...PRACTICE_INVALIDATIONS);
    return result;
  },
  saveDraft: async (
    sessionId: string,
    body: {
      question_id: string;
      answer: Record<string, unknown> | null;
      time_taken_seconds: number;
      marked_for_review?: boolean;
    },
  ) => {
    const saved = await api.post<PersistedAttempt>(`/practice-sessions/${sessionId}/draft`, body);
    invalidateQueries("history:");
    return saved;
  },
  attempts: (sessionId: string) =>
    api.get<PersistedAttempt[]>(`/practice-sessions/${sessionId}/attempts`),
  complete: async (sessionId: string) => {
    const result = await api.post<SessionResult>(`/practice-sessions/${sessionId}/complete`, {
      unanswered_policy: "skipped",
    });
    // Prime the result cache so navigating to /results/:id paints instantly.
    setQueryData(`results:${sessionId}`, () => result);
    invalidateQueries(...PRACTICE_INVALIDATIONS);
    return result;
  },
  result: (sessionId: string) => api.get<SessionResult>(`/practice-sessions/${sessionId}/result`),
  history: (params: { page?: number; page_size?: number; status?: string; mode?: string } = {}) =>
    api.get<Paginated<HistoryItem>>(
      `/practice-sessions${qs(params as Record<string, string | number | undefined>)}`,
    ),
};

// ─── Bookmarks / mistakes / notes / analytics / dashboard ──────────────────
export const studentService = {
  bookmarks: (page = 1, pageSize = 20) =>
    api.get<Paginated<BookmarkItem>>(`/bookmarks${qs({ page, page_size: pageSize })}`),
  /** Fetches every bookmark across pages so toggles stay accurate beyond page 1. */
  allBookmarks: async (): Promise<Record<string, string>> => {
    const map: Record<string, string> = {};
    let page = 1;
    const pageSize = 100;
    // Hard cap at 20 pages (2000 bookmarks) to bound client work.
    while (page <= 20) {
      const res = await studentService.bookmarks(page, pageSize);
      for (const item of res.items ?? []) map[item.question.id] = item.id;
      const total = res.meta?.total ?? res.items.length;
      if (res.items.length < pageSize || page * pageSize >= total) break;
      page += 1;
    }
    return map;
  },
  /** Single-query lookup of bookmark IDs for a set of questions (e.g. one session). */
  bookmarksForQuestions: async (
    questionIds: readonly string[],
  ): Promise<Record<string, string>> => {
    const unique = [...new Set(questionIds)].filter(Boolean).slice(0, 100);
    if (unique.length === 0) return {};
    const res = await api.get<{
      items: Array<{ id: string; question: { id: string } }>;
    }>(`/bookmarks${qs({ question_ids: unique })}`);
    const map: Record<string, string> = {};
    for (const item of res.items ?? []) map[item.question.id] = item.id;
    return map;
  },
  addBookmark: async (questionId: string) => {
    const created = await api.post<{ id: string; question_id: string }>("/bookmarks", {
      question_id: questionId,
    });
    invalidateQueries("bookmarks:");
    return created;
  },
  reportQuestion: async (body: {
    question_id: string;
    reason: QuestionReportReason;
    detail?: string;
  }) => {
    const report = await api.post<{
      id: string;
      question_id: string;
      status: QuestionReportStatus;
    }>("/question-reports", body);
    invalidateQueries("admin:");
    return report;
  },
  removeBookmark: async (id: string) => {
    await api.del<void>(`/bookmarks/${id}`);
    invalidateQueries("bookmarks:");
  },
  mistakes: (page = 1, filters: { topic_id?: string; subject_id?: string } = {}) =>
    api.get<Paginated<MistakeItem>>(`/mistakes${qs({ page, page_size: 20, ...filters })}`),
};

export const notesService = {
  list: (
    params: {
      page?: number;
      page_size?: number;
      question_id?: string;
      question_ids?: readonly string[];
    } = {},
  ) => api.get<Paginated<NoteItem>>(`/notes${qs(params)}`),
  /** Finds the current user's note for a specific question without scanning pages. */
  forQuestion: async (questionId: string): Promise<NoteItem | null> => {
    const res = await notesService.list({ question_id: questionId, page: 1, page_size: 1 });
    return res.items[0] ?? null;
  },
  /** Batch-loads all of the current user's notes for a set of question IDs. */
  forQuestions: async (questionIds: readonly string[]): Promise<Record<string, NoteItem>> => {
    const unique = [...new Set(questionIds)].filter(Boolean).slice(0, 100);
    if (unique.length === 0) return {};
    const res = await notesService.list({ question_ids: unique, page: 1, page_size: 100 });
    const map: Record<string, NoteItem> = {};
    for (const item of res.items ?? []) map[item.question_id] = item;
    return map;
  },
  get: (id: string) => api.get<NoteItem>(`/notes/${id}`),
  create: async (body: { question_id: string; body: string }) => {
    const created = await api.post<NoteItem>("/notes", body);
    invalidateQueries("notes:");
    return created;
  },
  update: async (id: string, body: { body: string }) => {
    const updated = await api.patch<NoteItem>(`/notes/${id}`, body);
    invalidateQueries("notes:");
    return updated;
  },
  remove: async (id: string) => {
    await api.del<void>(`/notes/${id}`);
    invalidateQueries("notes:");
  },
};

/**
 * Backend page_size maximum (PAGE_SIZE_MAX, default 100; larger values are
 * clamped). The *Complete service methods below page through at this size
 * until every row is collected, so views that render a list as complete
 * (analytics, dashboard, admin dropdowns) are never silently truncated
 * at 100 rows.
 */
export const COMPLETE_LIST_PAGE_SIZE = 100;

export const analyticsService = {
  overview: () => api.get<PerformanceOverview>("/performance/overview"),
  subjects: (page = 1, page_size?: number) =>
    api.get<Paginated<SubjectPerformance>>(`/performance/subjects${qs({ page, page_size })}`),
  topics: (
    page = 1,
    filters: { subject_id?: string; topic_id?: string; page_size?: number } = {},
  ) => api.get<Paginated<TopicPerformance>>(`/performance/topics${qs({ page, ...filters })}`),
  subjectsComplete: () =>
    fetchCompleteList(
      (page, page_size) => analyticsService.subjects(page, page_size),
      COMPLETE_LIST_PAGE_SIZE,
    ),
  topicsComplete: (filters: { subject_id?: string; topic_id?: string } = {}) =>
    fetchCompleteList(
      (page, page_size) => analyticsService.topics(page, { ...filters, page_size }),
      COMPLETE_LIST_PAGE_SIZE,
    ),
  dashboardSummary: () => api.get<PerformanceOverview>("/dashboard/summary"),
  dashboardWeak: (limit = 5) => api.get<WeakTopic[]>(`/dashboard/weak${qs({ limit })}`),
  difficulty: () => api.get<Paginated<DifficultyItem>>("/performance/difficulty"),
  types: () => api.get<Paginated<TypeItem>>("/performance/types"),
  trend: (weeks = 12) => api.get<{ points: TrendPoint[] }>(`/performance/trend${qs({ weeks })}`),
};

// ─── Admin ───────────────────────────────────────────────────────────────────
export interface AdminUserRow {
  id: string;
  email: string;
  full_name: string;
  role: "student" | "moderator" | "admin";
  status: "active" | "disabled";
  created_at: string;
  deleted_at: string | null;
}

function withAdminInvalidation<T extends (...args: never[]) => Promise<unknown>>(fn: T): T {
  return (async (...args: Parameters<T>) => {
    const result = await fn(...args);
    invalidateQueries("admin:", "subjects:", "questions:", "analytics:");
    return result;
  }) as T;
}

const rawAdminService = {
  subjects: (page = 1, page_size?: number) =>
    api.get<Paginated<AdminSubject>>(`/admin/subjects${qs({ page, page_size })}`),
  createSubject: (body: { code: string; name: string; sort_order?: number }) =>
    api.post<AdminSubject>("/admin/subjects", body),
  updateSubject: (id: string, body: { name?: string; sort_order?: number; is_active?: boolean }) =>
    api.put<AdminSubject>(`/admin/subjects/${id}`, body),
  deactivateSubject: (id: string) => api.del<null>(`/admin/subjects/${id}`),

  topics: (params: { subject_id?: string; page?: number; page_size?: number } = {}) =>
    api.get<Paginated<AdminTopic>>(`/admin/topics${qs(params)}`),
  subjectsComplete: () =>
    fetchCompleteList(
      (page, page_size) =>
        api.get<Paginated<AdminSubject>>(`/admin/subjects${qs({ page, page_size })}`),
      COMPLETE_LIST_PAGE_SIZE,
    ),
  topicsComplete: (params: { subject_id?: string } = {}) =>
    fetchCompleteList(
      (page, page_size) =>
        api.get<Paginated<AdminTopic>>(`/admin/topics${qs({ ...params, page, page_size })}`),
      COMPLETE_LIST_PAGE_SIZE,
    ),
  createTopic: (body: { subject_id: string; name: string; sort_order?: number }) =>
    api.post<AdminTopic>("/admin/topics", body),
  updateTopic: (id: string, body: { name?: string; sort_order?: number; is_active?: boolean }) =>
    api.put<AdminTopic>(`/admin/topics/${id}`, body),
  deactivateTopic: (id: string) => api.del<null>(`/admin/topics/${id}`),

  questions: (
    params: { status?: string; subject_id?: string; page?: number; page_size?: number } = {},
  ) => api.get<Paginated<AdminQuestion>>(`/admin/questions${qs(params)}`),
  getQuestion: (id: string) => api.get<AdminQuestion>(`/admin/questions/${id}`),
  createQuestion: (body: Record<string, unknown>) =>
    api.post<AdminQuestion>("/admin/questions", body),
  updateQuestion: (id: string, body: Record<string, unknown>) =>
    api.put<AdminQuestion>(`/admin/questions/${id}`, body),
  publishQuestion: (id: string) =>
    api.post<{ id: string; version: number; status: string }>(`/admin/questions/${id}/publish`),
  rejectQuestion: (id: string, reason: string) =>
    api.post<{ id: string; status: string }>(`/admin/questions/${id}/reject`, { reason }),

  users: (page = 1, page_size?: number) =>
    api.get<Paginated<AdminUserRow>>(`/admin/users${qs({ page, page_size })}`),
  updateUser: (id: string, body: { status?: "active" | "disabled"; role_code?: string }) =>
    api.patch<{ id: string; email: string; full_name: string; role: string; status: string }>(
      `/admin/users/${id}`,
      body,
    ),

  audit: (
    params: { entity_type?: string; actor_id?: string; page?: number; page_size?: number } = {},
  ) => api.get<Paginated<AuditEntry>>(`/admin/audit${qs(params)}`),

  questionReports: (
    params: { status?: QuestionReportStatus; page?: number; page_size?: number } = {},
  ) => api.get<Paginated<QuestionReportItem>>(`/admin/question-reports${qs(params)}`),
  resolveQuestionReport: (
    id: string,
    body: { status: "reviewed" | "resolved" | "dismissed"; resolution?: string },
  ) =>
    api.patch<{ id: string; status: QuestionReportStatus; resolution: string | null }>(
      `/admin/question-reports/${id}`,
      body,
    ),
};

const MUTATING_ADMIN_METHODS = new Set([
  "createSubject",
  "updateSubject",
  "deactivateSubject",
  "createTopic",
  "updateTopic",
  "deactivateTopic",
  "createQuestion",
  "updateQuestion",
  "publishQuestion",
  "rejectQuestion",
  "updateUser",
  "resolveQuestionReport",
]);

export const adminService = Object.fromEntries(
  Object.entries(rawAdminService).map(([name, fn]) => [
    name,
    MUTATING_ADMIN_METHODS.has(name)
      ? withAdminInvalidation(fn as (...args: never[]) => Promise<unknown>)
      : fn,
  ]),
) as unknown as typeof rawAdminService;
