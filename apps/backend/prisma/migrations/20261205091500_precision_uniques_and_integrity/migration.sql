-- Phase 3 hardening: 3-decimal scoring precision, idempotent uniqueness,
-- owner-scoped lookup indexes, and DB-enforced payload invariants.

-- 1. 3-decimal precision for 1/3 negative marking (0.333 / 0.667).
ALTER TABLE "practice_sessions" ALTER COLUMN "score" TYPE NUMERIC(8,3);
ALTER TABLE "attempts" ALTER COLUMN "marks" TYPE NUMERIC(6,3);

-- NULL negative_marks means "GATE default (marks / 3)" for MCQ, not 0.
ALTER TABLE "questions" ALTER COLUMN "negative_marks" DROP DEFAULT;

-- 2. Backfill historical wrong-MCQ rows where the penalty was recorded in
-- selected_answers.__negativeMarksApplied but never subtracted from marks.
UPDATE "attempts"
SET "marks" = -ROUND(("selected_answers"->>'__negativeMarksApplied')::numeric, 3)
WHERE "is_correct" = false
  AND "marks" = 0
  AND COALESCE(("selected_answers"->>'__draft')::boolean, false) = false
  AND ("selected_answers"->>'__negativeMarksApplied') ~ '^[0-9]+(\.[0-9]+)?$'
  AND ("selected_answers"->>'__negativeMarksApplied')::numeric > 0;

UPDATE "practice_sessions" ps
SET "score" = COALESCE(t.net_score, 0)
FROM (
  SELECT a."session_id", SUM(a."marks") AS net_score
  FROM "attempts" a
  WHERE COALESCE((a."selected_answers"->>'__draft')::boolean, false) = false
  GROUP BY a."session_id"
) t
WHERE ps."id" = t."session_id" AND ps."status" = 'completed';

-- 3. Practice session lookup indexes (history list + owner state checks).
CREATE INDEX "ix_practice_sessions_user_id_started_at"
  ON "practice_sessions" ("user_id", "started_at" DESC);
CREATE INDEX "ix_practice_sessions_user_id_status"
  ON "practice_sessions" ("user_id", "status");

-- 4. One attempt per (session, question_version): collapse any historical
-- duplicates (keep most recently answered) before enforcing uniqueness.
DELETE FROM "attempts" a
USING "attempts" b
WHERE a."session_id" = b."session_id"
  AND a."question_version_id" = b."question_version_id"
  AND (a."answered_at", a."id") < (b."answered_at", b."id");

DROP INDEX IF EXISTS "ix_attempts_session_id";
CREATE UNIQUE INDEX "uq_attempts_session_question_version"
  ON "attempts" ("session_id", "question_version_id");

ALTER TABLE "attempts" ADD CONSTRAINT "ck_attempts_time_nonneg"
  CHECK ("time_taken_seconds" >= 0) NOT VALID;
ALTER TABLE "attempts" ADD CONSTRAINT "ck_attempts_selected_answers_shape"
  CHECK (
    jsonb_typeof("selected_answers") IN ('object', 'array')
    AND (
      jsonb_typeof("selected_answers") <> 'object'
      OR (
        ("selected_answers" ? 'values' = false OR jsonb_typeof("selected_answers"->'values') = 'array')
        AND ("selected_answers" ? '__markedForReview' = false OR jsonb_typeof("selected_answers"->'__markedForReview') = 'boolean')
        AND ("selected_answers" ? '__draft' = false OR jsonb_typeof("selected_answers"->'__draft') = 'boolean')
      )
    )
  ) NOT VALID;

-- 5. Notes: at most one note per (user, question), fast updated_at listing.
DELETE FROM "notes" a
USING "notes" b
WHERE a."user_id" = b."user_id"
  AND a."question_id" = b."question_id"
  AND (a."updated_at", a."id") < (b."updated_at", b."id");

CREATE UNIQUE INDEX "uq_notes_user_question" ON "notes" ("user_id", "question_id");
CREATE INDEX "ix_notes_user_id_updated_at" ON "notes" ("user_id", "updated_at" DESC);
ALTER TABLE "notes" ADD CONSTRAINT "ck_notes_body_len"
  CHECK (char_length(btrim("body")) BETWEEN 1 AND 1000) NOT VALID;

-- 6. Question reports: one open report per reporter per question.
CREATE INDEX "ix_question_reports_reporter_question"
  ON "question_reports" ("reporter_user_id", "question_id");
CREATE UNIQUE INDEX "uq_question_reports_open_reporter"
  ON "question_reports" ("reporter_user_id", "question_id")
  WHERE "status" = 'open';
