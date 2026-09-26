// Typed request params for API endpoints.
//
// Design notes:
// - Every shape here mirrors a query string or POST body the backend accepts.
// - Fields are optional where the backend treats them as optional.
// - Use `qs()` from `@/lib/api` to serialize these into query strings.
// - Keep this file in sync with the backend contract — mismatches here
//   surface as 400s at runtime.

import type { Difficulty, QuestionTypeCode, SessionStatus } from "./api";

// =============================================================================
// Pagination
// =============================================================================

/** Standard pagination params accepted by every list endpoint. */
export interface PageParams {
  readonly page?: number;
  readonly page_size?: number;
}

// =============================================================================
// Taxonomy / subjects
// =============================================================================

export interface SubjectListParams extends PageParams {
  readonly q?: string;
  readonly sort?: "sort_order" | "name" | "questions_count";
}

export interface TopicListParams extends PageParams {
  readonly subject_id?: string;
  readonly chapter_id?: string;
  readonly q?: string;
}

// =============================================================================
// Questions
// =============================================================================

export interface QuestionListParams extends PageParams {
  readonly subject_id?: string;
  readonly topic_id?: string;
  readonly chapter_id?: string;
  readonly difficulty?: Difficulty;
  readonly type_code?: QuestionTypeCode;
  readonly gate_year?: number;
  readonly q?: string;
  readonly bookmarked?: boolean;
  readonly attempted?: boolean;
}

// =============================================================================
// Practice sessions
// =============================================================================

export type PracticeMode =
  | "practice" // untimed, per-topic
  | "mock" // timed, full syllabus
  | "weak" // untimed, weak topics
  | "bookmarks" // untimed, bookmarked questions
  | "mistakes" // untimed, previously wrong
  | "custom";

export interface SessionCreateParams {
  readonly mode: PracticeMode;
  readonly subject_id?: string;
  readonly topic_id?: string;
  readonly difficulty?: Difficulty;
  readonly gate_year?: number;
  readonly limit?: number;
  readonly timed?: boolean;
  readonly duration_seconds?: number;
}

export interface AttemptSubmitParams {
  readonly question_id: string;
  readonly selected_answers?: readonly string[];
  readonly numeric_answer?: number;
  readonly time_taken_seconds?: number;
  readonly marked_for_review?: boolean;
}

export interface SessionListParams extends PageParams {
  readonly status?: SessionStatus;
  readonly mode?: PracticeMode;
  readonly from?: string; // ISO date
  readonly to?: string; // ISO date
}

// =============================================================================
// Bookmarks / mistakes / notes
// =============================================================================

export interface BookmarkListParams extends PageParams {
  readonly subject_id?: string;
  readonly topic_id?: string;
  readonly q?: string;
}

export interface MistakeListParams extends PageParams {
  readonly subject_id?: string;
  readonly topic_id?: string;
}

export interface NoteListParams extends PageParams {
  readonly question_id?: string;
  readonly q?: string;
}

export interface NoteCreateParams {
  readonly question_id: string;
  readonly body: string;
}

export interface NoteUpdateParams {
  readonly body: string;
}

// =============================================================================
// Analytics
// =============================================================================

export interface AnalyticsRangeParams {
  readonly from?: string; // ISO date
  readonly to?: string; // ISO date
  readonly subject_id?: string;
}

export interface TrendParams extends AnalyticsRangeParams {
  /** Bucket granularity. */
  readonly granularity?: "week" | "month";
}

// =============================================================================
// Admin
// =============================================================================

export interface AdminSubjectListParams extends PageParams {
  readonly q?: string;
  readonly is_active?: boolean;
  readonly include_deleted?: boolean;
}

export interface AdminTopicListParams extends PageParams {
  readonly subject_id?: string;
  readonly q?: string;
  readonly is_active?: boolean;
}

export interface AdminQuestionListParams extends PageParams {
  readonly subject_id?: string;
  readonly topic_id?: string;
  readonly status?:
    "draft" | "in_review" | "published" | "rejected" | "archived";
  readonly difficulty?: Difficulty;
  readonly type_code?: QuestionTypeCode;
  readonly q?: string;
}

export interface AuditListParams extends PageParams {
  readonly action?: string;
  readonly entity_type?: string;
  readonly entity_id?: string;
  readonly actor_id?: string;
  readonly from?: string;
  readonly to?: string;
}

// =============================================================================
// Auth
// =============================================================================

export interface LoginRequest {
  readonly email: string;
  readonly password: string;
}

export interface RegisterRequest {
  readonly email: string;
  readonly password: string;
  readonly full_name: string;
}

export interface ResetPasswordRequest {
  readonly email: string;
}

// =============================================================================
// Profile
// =============================================================================

export interface ProfileUpdateRequest {
  readonly full_name?: string;
  readonly target_subject_id?: string | null;
}
