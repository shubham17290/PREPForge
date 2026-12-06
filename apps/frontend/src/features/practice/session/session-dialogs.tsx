// Practice-session dialogs and the "session no longer live" screen.
import Link from "next/link";
import { Button, buttonVariants } from "@/components/ui/button";
import { CONTROL_BASE } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Modal } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";
import { SummaryTile } from "./session-palette";

export function SubmitConfirmModal({
  open,
  onClose,
  onSubmit,
  completing,
  answeredCount,
  unansweredCount,
  markedCount,
  pendingCount,
  totalCount,
}: {
  open: boolean;
  onClose: () => void;
  onSubmit: () => void;
  completing: boolean;
  answeredCount: number;
  unansweredCount: number;
  markedCount: number;
  pendingCount: number;
  totalCount: number;
}) {
  return (
    <Modal
      open={open}
      title="Submit session?"
      description="Once submitted, answers lock and full explanations are revealed."
      onClose={onClose}
    >
      <div className="grid grid-cols-3 gap-2.5">
        <SummaryTile label="Answered" value={answeredCount} tone="text-ink" />
        <SummaryTile
          label="Unanswered"
          value={unansweredCount}
          tone={unansweredCount > 0 ? "text-warning" : "text-muted"}
        />
        <SummaryTile
          label="Marked"
          value={markedCount}
          tone={markedCount > 0 ? "text-warning" : "text-muted"}
        />
      </div>
      <p className="mt-4 text-sm text-secondary">
        You answered <strong className="text-ink">{answeredCount}</strong> of{" "}
        <strong className="text-ink">{totalCount}</strong> questions.
        {unansweredCount > 0 && (
          <>
            {" "}
            <strong className="text-warning">{unansweredCount} unanswered</strong> — they will be
            skipped with zero penalty.
          </>
        )}
      </p>
      {pendingCount > 0 && (
        <p
          data-testid="submit-pending-notice"
          className="mt-3 rounded-md2 border border-line bg-surface-2 px-3.5 py-2.5 text-sm text-secondary"
        >
          <strong className="text-ink">
            {pendingCount} selection{pendingCount === 1 ? " is" : "s are"} not saved yet.
          </strong>{" "}
          {pendingCount === 1 ? "It" : "They"} will be saved and graded when you submit — including
          negative marking for wrong MCQ answers. Clear a selection first if you want to skip it.
        </p>
      )}
      <div className="mt-6 flex justify-end gap-2">
        <Button variant="secondary" onClick={onClose}>
          Keep solving
        </Button>
        <Button loading={completing} onClick={onSubmit}>
          Submit &amp; view result
        </Button>
      </div>
    </Modal>
  );
}

export function NoteEditorModal({
  open,
  hasNote,
  draft,
  saving,
  onDraftChange,
  onClose,
  onSave,
  onDelete,
}: {
  open: boolean;
  hasNote: boolean;
  draft: string;
  saving: boolean;
  onDraftChange: (value: string) => void;
  onClose: () => void;
  onSave: () => void;
  onDelete: () => void;
}) {
  return (
    <Modal
      open={open}
      title={hasNote ? "Edit note" : "Add note"}
      description="Private to you — visible whenever you revisit this question."
      onClose={onClose}
    >
      <label htmlFor="practice-note-body" className="text-[13px] font-semibold text-ink">
        Your note (plain text, 1–1000 chars)
      </label>
      <textarea
        id="practice-note-body"
        data-testid="note-editor"
        className={cn(CONTROL_BASE, "mt-2 min-h-[140px] leading-relaxed")}
        value={draft}
        onChange={(e) => onDraftChange(e.target.value)}
        maxLength={1000}
        placeholder="Write a personal note for this question..."
      />
      <p className="mt-1 text-right text-xs text-muted">{draft.length} / 1000</p>
      <div className="mt-4 flex justify-between gap-2">
        {hasNote ? (
          <Button
            variant="ghost"
            className="text-danger hover:bg-danger-soft"
            onClick={onDelete}
            disabled={saving}
          >
            Delete
          </Button>
        ) : (
          <span />
        )}
        <div className="flex gap-2">
          <Button variant="secondary" onClick={onClose} disabled={saving}>
            Cancel
          </Button>
          <Button
            data-testid="note-save-button"
            onClick={onSave}
            loading={saving}
            disabled={draft.trim().length === 0}
          >
            Save
          </Button>
        </div>
      </div>
    </Modal>
  );
}

export function SessionNotLive({
  sessionId,
  reason,
}: {
  sessionId: string;
  reason: "completed" | "abandoned";
}) {
  return (
    <div className="mx-auto flex min-h-[80dvh] max-w-md flex-col justify-center px-4 py-16 text-center">
      <div className="rounded-lg2 border border-line bg-surface p-8">
        <div className="mx-auto mb-4 flex h-11 w-11 items-center justify-center rounded-md2 border border-line bg-surface-2 text-ink">
          <Icon name={reason === "abandoned" ? "clock" : "check-circle"} size={26} />
        </div>
        <h1 className="text-xl font-semibold tracking-tight text-ink">
          {reason === "abandoned"
            ? "This session was abandoned"
            : "This session is already completed"}
        </h1>
        <p className="mt-2 text-sm text-secondary">
          Review your score, per-topic breakdown, and detailed explanations.
        </p>
        <div className="mt-6 flex flex-col justify-center gap-2.5 sm:flex-row">
          <Link href="/practice" className={buttonVariants({ variant: "secondary" })}>
            New session
          </Link>
          <Link href={`/results/${sessionId}`} className={buttonVariants()}>
            View result
          </Link>
        </div>
      </div>
    </div>
  );
}
