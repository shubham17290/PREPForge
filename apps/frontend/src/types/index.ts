// -----------------------------------------------------------------------------
// types — public type surface.
//
// Import from `@/types` rather than deep file paths.
// -----------------------------------------------------------------------------

// -----------------------------------------------------------------------------
// API DTOs
// -----------------------------------------------------------------------------

export type {
  // Envelope
  ApiEnvelope,
  ApiErrorDetail,
  ApiErrorPayload,
  PaginationMeta,
  Paginated,

  // Shared refs
  SubjectRef,
  TopicRef,
  QuestionPreview,

  // Shared unions
  UserRole,
  QuestionTypeCode,
  Difficulty,
  QuestionStatus,
  SessionStatus,

  // Auth
  CurrentUser,
  LoginResult,

  // Taxonomy
  SubjectSummary,
  TopicSummary,

  // Questions (student view)
  PublicOption,
  NumericAnswer,
  QuestionAnswers,
  PublicQuestion,

  // Practice / sessions
  CreatedSession,
  SessionState,
  SessionQuestion,
  SessionAttemptView,
  PersistedAttempt,
  AttemptResponse,
  SessionResultQuestion,
  SessionResult,
  HistoryItem,

  // Analytics / dashboard
  PerformanceOverview,
  SubjectPerformance,
  TopicPerformance,
  WeakTopic,
  DifficultyItem,
  TypeItem,
  TrendPoint,

  // Bookmarks / mistakes / notes
  NoteItem,
  BookmarkItem,
  MistakeItem,

  // Admin
  AdminSubject,
  AdminTopic,
  AdminQuestion,
  AuditEntry,
} from "./api";

// -----------------------------------------------------------------------------
// Common utility types
// -----------------------------------------------------------------------------

export type {
  Timestamp,
  DateString,
  ID,
  Nullable,
  Maybe,
  MaybeNull,
  AsyncStatus,
  AsyncState,
  FormErrors,
  ChangeHandler,
  SortDir,
  SortSpec,
  Lazy,
  ValueOf,
  DeepReadonly,
  KeysOfType,
  NonEmptyArray,
  ExtractByTag,
  Prettify,
} from "./common";

export { resolveLazy, isNonEmpty } from "./common";

// -----------------------------------------------------------------------------
// Request params
// -----------------------------------------------------------------------------

export type {
  // Pagination
  PageParams,

  // Taxonomy / subjects
  SubjectListParams,
  TopicListParams,

  // Questions
  QuestionListParams,

  // Practice
  PracticeMode,
  SessionCreateParams,
  AttemptSubmitParams,
  SessionListParams,

  // Bookmarks / mistakes / notes
  BookmarkListParams,
  MistakeListParams,
  NoteListParams,
  NoteCreateParams,
  NoteUpdateParams,

  // Analytics
  AnalyticsRangeParams,
  TrendParams,

  // Admin
  AdminSubjectListParams,
  AdminTopicListParams,
  AdminQuestionListParams,
  AuditListParams,

  // Auth
  LoginRequest,
  RegisterRequest,
  ResetPasswordRequest,

  // Profile
  ProfileUpdateRequest,
} from "./api-params";
