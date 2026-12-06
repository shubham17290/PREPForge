// The active question: metadata strip, body, answer input, verdict and actions.
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { MathText } from "@/components/ui/math-text";
import { cn } from "@/lib/utils";
import type { AttemptResponse, SessionQuestion } from "@/types/api";
import { formatMarks } from "@/utils/format";
import { QuestionOptions } from "../question-options";
import type { AnswerDraft, SaveStatus } from "./session-model";

export function SessionQuestionPanel({
  question,
  index,
  draft,
  graded,
  isMarked,
  isLocked,
  markPulse,
  saveStatus,
  saving,
  onSelect,
  onToggleMark,
  onSave,
}: {
  question: SessionQuestion;
  index: number;
  draft: AnswerDraft;
  graded: AttemptResponse | undefined;
  isMarked: boolean;
  isLocked: boolean;
  markPulse: number;
  saveStatus: SaveStatus;
  saving: boolean;
  onSelect: (answer: AnswerDraft) => void;
  onToggleMark: () => void;
  onSave: () => void;
}) {
  const penaltyText =
    question.type_code !== "mcq"
      ? "No negative"
      : `−${formatMarks(question.negative_marks ?? question.marks / 3)} if wrong`;

  return (
    <>
      {/* Metadata strip */}
      <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-2">
        <p className="text-xs text-secondary">
          {[
            question.subject?.name,
            question.topic?.name,
            `GATE ${question.gate_year}`,
            question.difficulty,
          ]
            .filter(Boolean)
            .join(" · ")}
        </p>
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone="neutral">{question.type_code.toUpperCase()}</Badge>
          <span className="font-mono text-xs text-secondary">
            +{formatMarks(question.marks)} <span className="text-muted">/ {penaltyText}</span>
          </span>
          {graded && graded.is_correct !== null && graded.is_correct !== undefined && (
            <Badge tone={graded.is_correct ? "success" : "danger"}>
              {graded.is_correct ? "✓ Correct" : "✗ Incorrect"}
            </Badge>
          )}
          {isMarked && <Badge tone="warning">⚑ Marked</Badge>}
        </div>
      </div>

      {/* Question card */}
      <section
        key={question.id}
        className="mt-4 rounded-lg2 border border-line bg-surface p-5 sm:p-7"
      >
        <div className="flex items-start gap-4">
          <span className="hidden h-8 w-8 shrink-0 place-items-center rounded-md2 border border-line bg-surface-2 font-mono text-xs font-semibold text-secondary sm:grid">
            {String(index + 1).padStart(2, "0")}
          </span>
          <p className="whitespace-pre-wrap text-[16px] font-medium leading-[1.75] text-ink sm:text-[17px]">
            <MathText text={question.body} />
          </p>
        </div>

        <div className="mt-7">
          <QuestionOptions
            question={question}
            disabled={isLocked}
            selected={draft}
            onSelect={onSelect}
            gradedResult={graded ?? null}
          />
        </div>

        {graded && graded.is_correct !== null && graded.is_correct !== undefined && (
          <div
            role="status"
            className={cn(
              "mt-5 flex items-start gap-3 rounded-md2 border px-4 py-3.5 text-sm font-medium",
              graded.is_correct
                ? "border-success/30 bg-success-soft text-success"
                : "border-danger/30 bg-danger-soft text-danger",
            )}
          >
            <Icon
              name={graded.is_correct ? "check-circle" : "x-circle"}
              size={18}
              className="mt-0.5 shrink-0"
            />
            <div>
              {graded.is_correct ? (
                <p>Correct — +{formatMarks(graded.marks)} marks</p>
              ) : question.type_code === "msq" ? (
                <p>Incorrect — MSQ needs the exact set; no partial credit.</p>
              ) : (
                <p>
                  Incorrect — {formatMarks(graded.marks)} marks
                  {question.type_code === "mcq" &&
                    ` (net −${formatMarks(question.negative_marks ?? question.marks / 3)})`}
                </p>
              )}
            </div>
          </div>
        )}
      </section>

      {/* Question actions */}
      <div className="mt-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
        <button
          type="button"
          data-testid="mark-review-button"
          onClick={onToggleMark}
          disabled={isLocked}
          aria-pressed={isMarked}
          className={cn(
            "inline-flex min-h-11 items-center justify-center gap-2 rounded-md2 border px-4 text-sm font-semibold transition-colors",
            isMarked
              ? "border-warning/50 bg-warning-soft text-warning"
              : "border-line bg-surface text-secondary hover:border-line-strong hover:text-ink",
            "disabled:pointer-events-none disabled:opacity-40",
          )}
        >
          <span
            key={markPulse}
            className={cn("inline-flex items-center gap-2", markPulse > 0 && "anm5-pulse")}
          >
            <Icon name="flag" size={16} fill={isMarked ? "currentColor" : "none"} />
            {isMarked ? "Marked for review" : "Mark for review"}
          </span>
        </button>

        <div className="flex items-center gap-3">
          <span aria-live="polite" className="hidden text-xs text-muted sm:inline">
            {saveStatus === "saved"
              ? "Saved ✓"
              : saveStatus === "dirty"
                ? "Unsaved — saves when you move on"
                : saveStatus === "error"
                  ? "Save failed — tap Save to retry"
                  : ""}
          </span>
          <Button
            data-testid="save-answer-button"
            className="anm5-press w-full sm:w-auto"
            onClick={onSave}
            loading={saving}
            disabled={isLocked}
          >
            <Icon name="check" size={16} />
            {graded ? "Update answer" : "Save answer"}
          </Button>
        </div>
      </div>
    </>
  );
}
