// Sticky focus-mode header: position, save state, timer, bookmark/note, submit.
import Link from "next/link";
import { BrandMark } from "@/components/layout/brand-logo";
import { Button } from "@/components/ui/button";
import { Badge, SegmentProgress, type SegmentState } from "@/components/ui/card";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";
import { formatClock } from "@/utils/format";
import type { SaveStatus } from "./session-model";
import { SaveIndicator } from "./session-palette";

export function SessionHud({
  index,
  total,
  timed,
  saveStatus,
  displaySeconds,
  urgentTimer,
  criticalTimer,
  isBookmarked,
  bookmarkPulse,
  onToggleBookmark,
  hasNote,
  onOpenNote,
  onSubmit,
  completing,
  statesForProgress,
}: {
  index: number;
  total: number;
  timed: boolean;
  saveStatus: SaveStatus;
  displaySeconds: number;
  urgentTimer: boolean;
  criticalTimer: boolean;
  isBookmarked: boolean;
  bookmarkPulse: number;
  onToggleBookmark: () => void;
  hasNote: boolean;
  onOpenNote: () => void;
  onSubmit: () => void;
  completing: boolean;
  statesForProgress: SegmentState[];
}) {
  return (
    <header className="sticky top-0 z-30 border-b border-line-subtle bg-navbar">
      <div className="mx-auto max-w-[88rem] px-4 sm:px-6 lg:px-8">
        <div className="flex h-16 items-center justify-between gap-3">
          <div className="flex min-w-0 items-center gap-3">
            <Link
              href="/history"
              aria-label="Exit to practice history"
              title="Save & exit to history"
              className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md2 border border-line bg-surface text-secondary transition-colors hover:border-line-strong hover:text-ink sm:h-9 sm:w-9"
            >
              <Icon name="arrow-left" size={16} />
            </Link>
            <BrandMark size={30} className="hidden sm:inline-flex" />
            <div className="min-w-0">
              <div className="flex items-center gap-2">
                <p aria-live="polite" className="whitespace-nowrap text-sm font-semibold text-ink">
                  <span className="sm:hidden">
                    Q{index + 1} / {total}
                  </span>
                  <span className="hidden sm:inline">
                    Question {index + 1} of {total}
                  </span>
                </p>
                <Badge tone="neutral" className="hidden sm:inline-flex">
                  {timed ? "Timed" : "Practice"}
                </Badge>
              </div>
              <SaveIndicator status={saveStatus} />
            </div>
          </div>

          <div className="flex items-center gap-2">
            <span
              data-testid="timer"
              className={cn(
                "inline-flex h-9 items-center gap-1.5 rounded-md2 border px-3 font-mono text-sm font-semibold tabular-nums",
                timed
                  ? criticalTimer
                    ? "border-danger/50 bg-danger-soft text-danger"
                    : urgentTimer
                      ? "border-warning/50 bg-warning-soft text-warning"
                      : "border-line bg-surface-2 text-ink"
                  : "border-line bg-surface-2 text-ink",
              )}
            >
              <Icon name="clock" size={15} />
              {formatClock(displaySeconds)}
            </span>

            <button
              type="button"
              data-testid="bookmark-button"
              onClick={onToggleBookmark}
              aria-label={isBookmarked ? "Remove bookmark" : "Bookmark this question"}
              aria-pressed={isBookmarked}
              title={isBookmarked ? "Remove bookmark" : "Bookmark question"}
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-md2 border transition-colors sm:h-9 sm:w-9",
                isBookmarked
                  ? "border-line-strong bg-surface-3 text-ink"
                  : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink",
              )}
            >
              <span key={bookmarkPulse} className={bookmarkPulse > 0 ? "anm5-pulse" : undefined}>
                <Icon name="bookmark" size={17} fill={isBookmarked ? "currentColor" : "none"} />
              </span>
            </button>

            <button
              type="button"
              data-testid="note-button"
              onClick={onOpenNote}
              aria-label={hasNote ? "Edit note" : "Add note"}
              aria-pressed={hasNote}
              title={hasNote ? "Edit note" : "Add note"}
              className={cn(
                "flex h-10 w-10 items-center justify-center rounded-md2 border transition-colors sm:h-9 sm:w-9",
                hasNote
                  ? "border-line-strong bg-surface-3 text-ink"
                  : "border-line bg-surface text-muted hover:border-line-strong hover:text-ink",
              )}
            >
              <Icon name="notes" size={17} />
            </button>

            <Button
              size="sm"
              variant="secondary"
              className="hidden xl:inline-flex"
              onClick={onSubmit}
              disabled={completing}
            >
              Submit session
            </Button>
          </div>
        </div>
        <div className="pb-2">
          <SegmentProgress states={statesForProgress} />
        </div>
      </div>
    </header>
  );
}
