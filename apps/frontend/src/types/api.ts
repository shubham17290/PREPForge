// PHASE 5 §17 — shared DTOs mirroring the Phase 8 API contracts.
//
// Conventions:
// - Student-facing DTOs mirror the backend exactly (snake_case fields).
// - Admin DTOs mirror the admin backend (camelCase fields). Do not "fix" the
//   casing on one side without updating the other.
// - All fields are `readonly` — treat DTOs as immutable snapshots.

// =============================================================================
// API envelope
// =============================================================================

/** Field-level error detail returned inside a failed envelope. */
export interface ApiErrorDetail {
  readonly field: string;
  readonly code: string;
  readonly message?: string;
}

/** Error body inside a failed envelope. */
export interface ApiErrorPayload {
  readonly code: string;
  readonly message: string;
  readonly details: readonly ApiErrorDetail[];
}

/**
 * Standard response envelope.
 * On success `data` is populated; on failure `error` is populated.
 * Consumers should narrow via `success` first.
 */
export interface ApiEnvelope<T> {
  readonly success: boolean;
  readonly data?: T;
  readonly error?: ApiErrorPayload;
}

/** Pagination metadata returned alongside list endpoints. */
export interface PaginationMeta {
  readonly page: number;
  readonly page_size: number;
  readonly total: number;
}

/**
 * Paginated list response. `meta` is optional because some endpoints return
 * a plain list under the same shape.
 */
export interface Paginated<T> {
  readonly items: readonly T[];
  readonly meta?: PaginationMeta;
}

// =============================================================================
// Shared refs (extracted to avoid repetition)
// =============================================================================

/** Compact subject reference embedded in other DTOs. */
export interface SubjectRef {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

/** Compact topic reference embedded in other DTOs. */
export interface TopicRef {
  readonly id: string;
  readonly name: string;
}

// =============================================================================
// Shared unions
// =============================================================================

export type UserRole = "student" | "moderator" | "admin";

export type QuestionTypeCode = "mcq" | "msq" | "nat";

export type Difficulty = "easy" | "medium" | "hard";

export type QuestionStatus = "draft" | "in_review" | "published" | "rejected" | "archived";

export type SessionStatus = "in_progress" | "submitted" | "completed" | "abandoned";

// =============================================================================
// Auth
// =============================================================================

export interface CurrentUser {
  readonly id: string;
  readonly email: string;
  readonly full_name: string;
  readonly role: UserRole;
  readonly target_subject_id: string | null;
  readonly email_verified: boolean;
  readonly created_at: string;
}

export interface LoginResult {
  // NOTE (Backlog Item 2, H1): the raw session token is delivered ONLY via
  // the HttpOnly cookie set by POST /auth/login — it is intentionally absent
  // from this response body. The frontend authenticates via the cookie
  // (credentials: "include") and never reads a token from here.
  readonly expires_at: string;
  readonly user: {
    readonly id: string;
    readonly email: string;
    readonly role: UserRole;
  };
}

// =============================================================================
// Taxonomy
// =============================================================================

export interface SubjectSummary {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly sort_order: number;
  readonly topics_count: number;
  readonly questions_count: number;
  readonly accuracy?: number | null;
}

export interface TopicSummary {
  readonly id: string;
  readonly subject_id: string;
  readonly chapter_id: string | null;
  readonly name: string;
  readonly sort_order: number;
  readonly questions_count: number;
}

// =============================================================================
// Questions (student view — answers hidden except after submit)
// =============================================================================

/** Privileged answer option (admin/grader view) — includes correctness.
 *  NOT part of the student-facing question payload; students never receive
 *  `is_correct` via public question endpoints. */
export interface PublicOption {
  readonly id: string;
  readonly body: string;
  readonly is_correct: boolean;
}

/** NAT (numeric) answer definition. */
export interface NumericAnswer {
  readonly numeric_value: number;
  readonly tolerance_abs: number | null;
  readonly tolerance_rel: number | null;
  readonly unit: string | null;
  readonly precision: number | null;
}

/** Answer payload returned after a question is submitted. */
export interface QuestionAnswers {
  readonly options: readonly PublicOption[];
  readonly numeric_answers: readonly NumericAnswer[];
}

export interface SafeOption {
  readonly id: string;
  readonly body: string;
  readonly sort_order: number;
}

export interface PublicQuestion {
  readonly id: string;
  readonly body: string;
  readonly type_code: QuestionTypeCode;
  readonly difficulty: Difficulty;
  readonly gate_year: number;
  readonly marks: number;
  readonly negative_marks: number | null;
  readonly subject: SubjectRef;
  readonly topic: TopicRef | null;
  /** Safe option text (NO `is_correct` flag ever sent to students). */
  readonly options?: readonly SafeOption[];
  /** Optional unit label for NAT questions (never reveals tolerance/value). */
  readonly unit?: string | null;
  // NOTE: `explanation` and correct answers/tolerances are privileged — only
  // disclosed to admin/moderator or via authorized post-session results.
  readonly explanation?: string | null;
}

// =============================================================================
// Practice / sessions
// =============================================================================

export interface CreatedSession {
  readonly id: string;
  readonly mode: string;
  readonly timed: boolean;
  readonly total_questions: number;
  readonly status: SessionStatus;
  readonly started_at: string;
  readonly expires_at: string | null;
  /** Server clock at response time (ISO) — used to correct device clock skew. */
  readonly server_time?: string;
}

/** Public session DTO — currently identical to `CreatedSession`. */
export type SessionState = CreatedSession;

export interface SessionQuestion {
  readonly id: string;
  readonly body: string;
  readonly type_code: QuestionTypeCode;
  readonly gate_year: number;
  readonly marks: number;
  readonly negative_marks?: number | null;
  readonly difficulty: Difficulty;
  readonly subject?: { readonly id: string; readonly code: string; readonly name: string };
  readonly topic?: { readonly id: string; readonly name: string } | null;
  readonly unit?: string | null;
  readonly options: ReadonlyArray<{
    readonly id: string;
    readonly body: string;
    readonly sort_order: number;
  }>;
}

export interface SessionAttemptView {
  readonly attempt_id: string;
  readonly question_id: string | null;
  readonly is_correct: boolean | null;
  readonly marks: number | null;
  readonly time_taken_seconds: number;
}

export interface PersistedAttempt {
  readonly questionId: string | null;
  readonly questionVersionId: string;
  readonly questionNumber: number;
  readonly selectedAnswers: readonly string[] | null;
  readonly numericAnswer: number | null;
  readonly answerState?: string;
  readonly markedForReview?: boolean;
  readonly isCorrect: boolean | null;
  readonly marks: number | null;
  readonly timeTakenSeconds: number;
  readonly attemptId: string;
}

export interface AttemptResponse {
  readonly attempt_id: string;
  readonly question_id: string;
  readonly is_correct: boolean | null;
  readonly marks: number | null;
  readonly time_taken_seconds: number;
}

/** Per-question summary inside a session result. */
export interface SessionResultQuestion {
  readonly questionId: string;
  readonly questionVersionId: string;
  readonly questionNumber: number;
  readonly sequence: number;
  readonly questionType: string;
  readonly body?: string;
  readonly gateYear?: number | null;
  readonly subjectName?: string | null;
  readonly topicId?: string | null;
  readonly topicName?: string | null;
  readonly marks: number;
  readonly difficulty: Difficulty;
  readonly attempted: boolean;
  readonly correct: boolean;
  readonly marksAwarded: number;
  readonly negativeMarksApplied: number;
  readonly markedForReview?: boolean;
  readonly explanation?: string | null;
  readonly timeTakenSeconds?: number;
  readonly studentAnswer: {
    readonly selectedAnswers?: readonly string[];
    readonly numericAnswer?: number | null;
  };
  readonly options?: ReadonlyArray<{
    readonly id: string;
    readonly body: string;
    readonly sortOrder: number;
    readonly selected: boolean;
    readonly isCorrect?: boolean;
  }>;
  readonly correctValue?: number;
  readonly correctRange?: { readonly min: number; readonly max: number } | null;
}

export interface SessionResult {
  readonly session_id: string;
  readonly mode: string;
  readonly timed: boolean;
  readonly status: SessionStatus;
  readonly started_at: string;
  readonly ended_at: string | null;
  readonly score: {
    readonly total_marks: number;
    readonly max_marks: number;
    readonly negative_marks: number;
    readonly gross_marks?: number;
  };
  readonly summary: {
    readonly attempted: number;
    readonly correct: number;
    readonly incorrect: number;
    readonly skipped: number;
  };
  readonly per_topic: ReadonlyArray<{
    readonly topic_id: string | null;
    readonly topic_name?: string | null;
    readonly subject_name?: string | null;
    readonly attempted: number;
    readonly correct: number;
    readonly incorrect?: number;
  }>;
  readonly mistakes: readonly string[];
  readonly explanations: ReadonlyArray<{
    readonly question_id: string;
    readonly explanation: string;
  }>;
  readonly questions: readonly SessionResultQuestion[];
}

export interface HistoryItem {
  readonly id: string;
  readonly mode: string;
  readonly timed: boolean;
  readonly total_questions: number;
  readonly status: SessionStatus;
  readonly started_at: string;
  readonly ended_at: string | null;
  readonly expires_at: string | null;
  readonly score: {
    readonly total_marks: number;
    readonly max_marks: number;
    readonly negative_marks: number;
  } | null;
  readonly summary: {
    readonly attempted: number;
    readonly correct: number;
    readonly incorrect: number;
    readonly skipped: number;
  } | null;
}

// =============================================================================
// Analytics / dashboard
// =============================================================================

export interface PerformanceOverview {
  readonly total_attempts: number;
  readonly accuracy: number;
  readonly avg_time_s: number;
  readonly streak_days: number;
  readonly last_session: {
    readonly id: string;
    readonly mode: string;
    readonly status: string;
    readonly started_at: string;
  } | null;
}

export interface SubjectPerformance {
  readonly subject_id: string;
  readonly subject_name?: string;
  readonly attempts: number;
  readonly correct: number;
  readonly accuracy: number;
  readonly avg_time_s: number;
}

export interface TopicPerformance {
  readonly topic_id: string;
  readonly topic_name?: string;
  readonly subject_id: string;
  readonly subject_name?: string;
  readonly attempts: number;
  readonly correct: number;
  readonly accuracy: number;
  readonly avg_time_s: number;
  readonly weak: boolean;
  readonly last_activity: string | null;
}

export interface WeakTopic {
  readonly topic_id: string;
  readonly topic_name?: string;
  readonly attempts: number;
  readonly accuracy: number;
  readonly weak: boolean;
  readonly priority: number;
  readonly recommendation: {
    readonly mode: string;
    readonly filters: { readonly topic_id?: string };
    readonly timed: boolean;
  };
}

export interface DifficultyItem {
  readonly difficulty: Difficulty;
  readonly attempts: number;
  readonly correct: number;
  readonly accuracy: number;
  readonly avg_time_s: number;
}

export interface TypeItem {
  readonly type_code: QuestionTypeCode;
  readonly attempts: number;
  readonly correct: number;
  readonly accuracy: number;
  readonly avg_time_s: number;
}

export interface TrendPoint {
  readonly week: string;
  readonly attempts: number;
  readonly accuracy: number;
  readonly avg_time_s: number;
}

// =============================================================================
// Bookmarks / mistakes / notes
// =============================================================================

/** Compact question preview embedded in bookmarks and notes. */
export interface QuestionPreview {
  readonly id: string;
  readonly body: string;
  readonly difficulty: Difficulty | null;
  readonly gate_year: number | null;
  readonly type_code?: QuestionTypeCode;
  readonly marks?: number;
  readonly subject?: SubjectRef;
  readonly topic?: TopicRef | null;
}

export interface NoteItem {
  readonly id: string;
  readonly question_id: string;
  readonly body: string;
  readonly created_at: string;
  readonly updated_at: string;
  readonly question?: QuestionPreview;
}

export interface BookmarkItem {
  readonly id: string;
  readonly created_at: string;
  readonly question: {
    readonly id: string;
    readonly body: string;
    readonly difficulty: Difficulty;
    readonly gate_year: number;
    readonly subject: SubjectRef;
    readonly topic: TopicRef | null;
  };
}

export interface MistakeItem {
  readonly question_id: string;
  readonly last_incorrect_at: string;
  readonly incorrect_count?: number;
  readonly question?: QuestionPreview;
}

// =============================================================================
// Admin (camelCase — mirrors the admin backend)
// =============================================================================

export interface AdminSubject {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly deletedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface AdminTopic {
  readonly id: string;
  readonly subjectId: string;
  readonly chapterId: string | null;
  readonly name: string;
  readonly sortOrder: number;
  readonly isActive: boolean;
  readonly subject: {
    readonly code: string;
    readonly name: string;
  };
}

export interface AdminQuestion {
  readonly id: string;
  readonly body: string;
  readonly explanation: string | null;
  // Prisma Decimal columns on the raw admin row: JSON wire type is string.
  readonly marks: string;
  readonly negativeMarks: string | null;
  readonly difficulty: Difficulty;
  readonly status: QuestionStatus;
  readonly version: number;
  readonly gateYear: number;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly subject: {
    readonly id: string;
    readonly code: string;
    readonly name: string;
  };
  readonly topic: TopicRef | null;
  readonly questionType: {
    readonly code: QuestionTypeCode;
    readonly name: string;
  };
  readonly _count?: {
    readonly options: number;
    readonly numericAnswers: number;
  };
  readonly options?: readonly {
    readonly id: string;
    readonly body: string;
    readonly isCorrect: boolean;
    readonly sortOrder: number;
  }[];
  readonly numericAnswers?: readonly {
    readonly id: string;
    readonly numericValue: string;
    readonly toleranceAbs: string | null;
    readonly unit: string | null;
  }[];
}

export interface AuditEntry {
  readonly id: string;
  readonly actor: {
    readonly id: string;
    readonly email: string;
  } | null;
  readonly action: string;
  readonly entity_type: string;
  readonly entity_id: string;
  readonly before: unknown;
  readonly after: unknown;
  readonly created_at: string;
}

export type QuestionReportReason =
  "wrong_answer" | "ambiguous" | "typo" | "broken_content" | "duplicate" | "other";

export type QuestionReportStatus = "open" | "reviewed" | "resolved" | "dismissed";

export interface QuestionReportItem {
  readonly id: string;
  readonly question_id: string;
  readonly reason: QuestionReportReason | string;
  readonly detail: string | null;
  readonly status: QuestionReportStatus;
  readonly resolution: string | null;
  readonly created_at: string;
  readonly question: {
    readonly id: string;
    readonly body: string;
    readonly status: string;
    readonly gate_year: number;
    readonly subject: { readonly id: string; readonly code: string; readonly name: string };
    readonly topic: { readonly id: string; readonly name: string } | null;
  };
}
