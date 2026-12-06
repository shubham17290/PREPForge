// Presentational pieces of the practice HUD: save indicator, palette, legend.
import type { AttemptResponse } from "@/types/api";
import { cn } from "@/lib/utils";
import type { SaveStatus } from "./session-model";

export function SaveIndicator({ status }: { status: SaveStatus }) {
  if (status === "saving") {
    return (
      <span className="mt-0.5 flex items-center gap-1 whitespace-nowrap text-[11px] text-muted">
        <span className="h-1.5 w-1.5 rounded-full bg-muted" />
        Saving…
      </span>
    );
  }
  if (status === "dirty") {
    return (
      <span className="mt-0.5 block whitespace-nowrap text-[11px] text-warning">
        Unsaved changes
      </span>
    );
  }
  if (status === "error") {
    return (
      <span className="mt-0.5 block whitespace-nowrap text-[11px] text-danger">
        Save failed — tap Save to retry
      </span>
    );
  }
  if (status === "saved") {
    return <span className="mt-0.5 block whitespace-nowrap text-[11px] text-muted">Saved ✓</span>;
  }
  return (
    <span className="mt-0.5 hidden whitespace-nowrap text-[11px] text-muted sm:block">
      Answers auto-save on navigation
    </span>
  );
}

export function SummaryTile({
  label,
  value,
  tone,
}: {
  label: string;
  value: number;
  tone: string;
}) {
  return (
    <div className="rounded-md2 border border-line bg-bg px-3 py-3 text-center">
      <p className={cn("text-xl font-semibold tabular-nums", tone)}>{value}</p>
      <p className="mt-0.5 text-[11px] font-medium text-muted">{label}</p>
    </div>
  );
}

export function PaletteLegend({ timed }: { timed: boolean }) {
  return (
    <div className="mt-4 grid grid-cols-2 gap-x-3 gap-y-2.5 text-[11px] text-secondary">
      <span className="flex items-center gap-2">
        <span
          className={cn(
            "h-3 w-3 shrink-0 rounded-[3px] border",
            timed ? "border-primary bg-primary" : "border-success/60 bg-success-soft",
          )}
        />
        {timed ? "Answered" : "Correct"}
      </span>
      <span className="flex items-center gap-2">
        <span className="h-3 w-3 shrink-0 rounded-[3px] border border-line bg-bg" />
        Unanswered
      </span>
      {!timed && (
        <span className="flex items-center gap-2">
          <span className="h-3 w-3 shrink-0 rounded-[3px] border border-danger/60 bg-danger-soft" />
          Incorrect
        </span>
      )}
      <span className="flex items-center gap-2">
        <span className="relative h-3 w-3 shrink-0 rounded-[3px] border border-line bg-bg">
          <span className="absolute -right-1 -top-1 h-1.5 w-1.5 rounded-full bg-warning" />
        </span>
        Marked
      </span>
      <span className="flex items-center gap-2">
        <span className="h-3 w-3 shrink-0 rounded-[3px] border border-line bg-bg outline-1 outline-offset-1 outline-primary" />
        Current
      </span>
    </div>
  );
}

export function Palette({
  current,
  ids,
  isMarked,
  isGraded,
  onGo,
}: {
  current: number;
  ids: string[];
  isMarked: (id: string) => boolean;
  isGraded: (id: string) => AttemptResponse | undefined;
  onGo: (index: number) => void;
}) {
  return (
    <ol className="grid grid-cols-5 gap-2" aria-label="Question palette" data-testid="palette">
      {ids.map((id, index) => {
        const itemResult = isGraded(id);
        const flagged = isMarked(id);
        const stateClass = itemResult
          ? itemResult.is_correct === null || itemResult.is_correct === undefined
            ? "border-primary bg-primary text-fill-ink"
            : itemResult.is_correct
              ? "border-success/60 bg-success-soft text-success"
              : "border-danger/60 bg-danger-soft text-danger"
          : "border-line bg-bg text-secondary hover:border-line-strong hover:text-ink";

        return (
          <li key={id} className="relative">
            <button
              type="button"
              data-testid={`palette-cell-${index + 1}`}
              onClick={() => onGo(index)}
              aria-label={`Question ${index + 1}${
                itemResult
                  ? itemResult.is_correct === null || itemResult.is_correct === undefined
                    ? ", answered"
                    : itemResult.is_correct
                      ? ", correct"
                      : ", incorrect"
                  : flagged
                    ? ", marked for review"
                    : ", unanswered"
              }`}
              aria-current={index === current || undefined}
              className={cn(
                "relative h-10 w-full rounded-md2 border font-mono text-xs font-semibold tabular-nums transition-colors duration-150",
                stateClass,
                index === current && "outline-2 outline-offset-2 outline-primary",
              )}
            >
              {index + 1}
              {flagged && (
                <span
                  aria-hidden="true"
                  className="absolute -right-1 -top-1 h-2.5 w-2.5 rounded-full border border-[color:var(--surface-rgb)] bg-warning"
                />
              )}
            </button>
          </li>
        );
      })}
    </ol>
  );
}
