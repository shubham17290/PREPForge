"use client";

// Memoized live-exam HUD building blocks. In particular `ExamClock` owns its
// own 1s interval so ticking never re-renders the question stem, options,
// palette, or modals.

import { memo, useEffect, useRef, useState } from "react";
import { Icon } from "@/components/ui/icon";
import { formatClock } from "@/lib/format";
import { cn } from "@/lib/utils";
import type { SaveStatus } from "./exam-save-queue";

export type PaletteVerdict = "unanswered" | "answered" | "correct" | "incorrect";

export interface PaletteCellState {
  readonly verdict: PaletteVerdict;
  readonly flagged: boolean;
}

export const ExamClock = memo(function ExamClock({
  startedAt,
  expiresAt,
  timed,
  live,
  onExpire,
  serverOffsetMs = 0,
}: {
  startedAt: string;
  expiresAt: string | null;
  timed: boolean;
  live: boolean;
  onExpire: () => void;
  /** Server clock minus device clock (ms), estimated from `server_time` on load. */
  serverOffsetMs?: number;
}) {
  const [now, setNow] = useState(() => Date.now());
  const expiredNotifiedRef = useRef(false);
  const onExpireRef = useRef(onExpire);

  useEffect(() => {
    onExpireRef.current = onExpire;
  }, [onExpire]);

  const startedMs = new Date(startedAt).getTime();
  const expiresMs = timed && expiresAt ? new Date(expiresAt).getTime() : null;

  useEffect(() => {
    if (!live) return;
    const interval = window.setInterval(() => {
      if (document.visibilityState === "visible") setNow(Date.now());
    }, 1000);
    // Re-sync immediately when returning from a background tab (mobile browsers
    // throttle timers, so wall-clock recomputation prevents countdown drift).
    const onVisibility = () => {
      if (document.visibilityState === "visible") setNow(Date.now());
    };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.clearInterval(interval);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [live, startedMs, expiresMs]);

  const serverNow = now + serverOffsetMs;
  const displaySeconds =
    expiresMs !== null
      ? Math.max(0, Math.ceil((expiresMs - serverNow) / 1000))
      : Math.max(0, Math.floor((serverNow - startedMs) / 1000));

  const totalDurationSec = expiresMs !== null ? Math.max(1, (expiresMs - startedMs) / 1000) : 0;
  const urgentTimer = expiresMs !== null && displaySeconds <= Math.min(300, totalDurationSec * 0.2);
  const criticalTimer =
    expiresMs !== null && displaySeconds <= Math.min(60, totalDurationSec * 0.1);

  useEffect(() => {
    if (!live || expiresMs === null || displaySeconds > 0 || expiredNotifiedRef.current) return;
    expiredNotifiedRef.current = true;
    onExpireRef.current();
  }, [live, expiresMs, displaySeconds]);

  return (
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
      <span className="sr-only" role="status" aria-live="polite">
        {live && expiresMs !== null && displaySeconds > 0 && displaySeconds <= 60
          ? "1 minute remaining in this timed session."
          : ""}
      </span>
    </span>
  );
});

export const SaveIndicator = memo(function SaveIndicator({
  status,
  online = true,
  onRetry,
}: {
  status: SaveStatus;
  online?: boolean;
  onRetry?: () => void;
}) {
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
    if (!online) {
      return (
        <span className="mt-0.5 block whitespace-nowrap text-[11px] text-warning">
          Offline — will save on reconnect
        </span>
      );
    }
    return (
      <button
        type="button"
        onClick={onRetry}
        className="mt-0.5 block whitespace-nowrap rounded-sm2 text-[11px] font-medium text-danger underline-offset-2 hover:underline focus-visible:outline focus-visible:outline-1 focus-visible:outline-primary"
      >
        Save failed — retrying · click to retry now
      </button>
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
});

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

const VERDICT_CLASSES: Record<PaletteVerdict, string> = {
  unanswered: "border-line bg-bg text-secondary hover:border-line-strong hover:text-ink",
  answered: "border-primary bg-primary text-fill-ink",
  correct: "border-success/60 bg-success-soft text-success",
  incorrect: "border-danger/60 bg-danger-soft text-danger",
};

const VERDICT_LABELS: Record<PaletteVerdict, string> = {
  unanswered: "unanswered",
  answered: "answered",
  correct: "correct",
  incorrect: "incorrect",
};

export const Palette = memo(function Palette({
  current,
  ids,
  cells,
  onGo,
}: {
  current: number;
  ids: readonly string[];
  cells: readonly PaletteCellState[];
  onGo: (index: number) => void;
}) {
  return (
    <ol className="grid grid-cols-5 gap-2" aria-label="Question palette" data-testid="palette">
      {ids.map((id, index) => {
        const cell = cells[index] ?? { verdict: "unanswered" as const, flagged: false };
        const { verdict, flagged } = cell;
        const isCurrent = index === current;
        return (
          <li key={id} className="relative">
            <button
              type="button"
              data-testid={`palette-cell-${index + 1}`}
              onClick={() => onGo(index)}
              aria-label={`Question ${index + 1}, ${
                verdict === "unanswered" && flagged ? "marked for review" : VERDICT_LABELS[verdict]
              }`}
              aria-current={isCurrent || undefined}
              className={cn(
                "relative h-10 w-full rounded-md2 border font-mono text-xs font-semibold tabular-nums transition-colors duration-150",
                VERDICT_CLASSES[verdict],
                isCurrent && "outline-2 outline-offset-2 outline-primary",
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
});
