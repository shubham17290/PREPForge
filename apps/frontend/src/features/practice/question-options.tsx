"use client";
// Per-type answer inputs (MCQ single, MSQ multi, NAT numeric) with graded feedback states.
import { memo } from "react";
import type { AttemptResponse, PublicQuestion, SessionQuestion } from "@/types/api";
import { CONTROL_BASE } from "@/components/ui/field";
import { MathText } from "@/components/ui/math-text";
import { Icon } from "@/components/ui/icon";
import { cn } from "@/lib/utils";

interface Props {
  question: SessionQuestion;
  selected: Record<string, unknown> | null;
  onSelect: (answer: Record<string, unknown> | null) => void;
  disabled: boolean;
  gradedResult: AttemptResponse | null;
}

const LETTERS = ["A", "B", "C", "D", "E", "F"];

export const QuestionOptions = memo(function QuestionOptions({
  question,
  selected,
  onSelect,
  disabled,
  gradedResult,
}: Props) {
  if (question.type_code === "mcq" || question.type_code === "msq") {
    const multi = question.type_code === "msq";
    const revealed =
      gradedResult !== null &&
      gradedResult.is_correct !== null &&
      gradedResult.is_correct !== undefined;

    if (question.options.length === 0) {
      return (
        <p className="rounded-md2 border border-dashed border-line-strong bg-bg/50 px-4 py-6 text-center text-sm text-muted">
          Options for this question have not been published yet. Use the palette to move to the next
          question.
        </p>
      );
    }

    const currentIds = new Set(
      Array.isArray(selected?.["option_ids"])
        ? (selected?.["option_ids"] as string[])
        : selected?.["option_id"]
          ? [selected["option_id"] as string]
          : [],
    );

    function toggle(optionId: string) {
      if (multi) {
        const next = new Set(currentIds);
        if (next.has(optionId)) next.delete(optionId);
        else next.add(optionId);
        onSelect(next.size > 0 ? { option_ids: [...next] } : null);
      } else {
        const isSelected = currentIds.has(optionId);
        onSelect(isSelected ? null : { option_id: optionId });
      }
    }

    return (
      <fieldset disabled={disabled}>
        <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
          <legend className="float-left text-xs font-semibold uppercase tracking-wider text-muted">
            {multi ? "Select one or more correct options" : "Select one correct option"}
          </legend>
          {multi && currentIds.size > 0 && (
            <span className="text-xs font-medium text-secondary">{currentIds.size} selected</span>
          )}
        </div>
        <div
          role={multi ? "group" : "radiogroup"}
          aria-label={multi ? "Options (select all that apply)" : "Options (select one)"}
          className="flex flex-col gap-2.5"
        >
          {question.options.map((option, index) => {
            const isSelected = currentIds.has(option.id);
            let stateClass = "border-line bg-surface hover:border-line-strong hover:bg-surface-2";
            if (isSelected && !revealed) {
              stateClass = "border-primary bg-surface-3";
            }
            if (revealed) {
              stateClass = isSelected
                ? gradedResult!.is_correct
                  ? "border-success/60 bg-success-soft"
                  : "border-danger/60 bg-danger-soft"
                : "border-line-subtle bg-bg text-muted opacity-60";
            }
            const feedbackClass =
              revealed && isSelected
                ? gradedResult!.is_correct
                  ? "anm5-correct"
                  : "anm5-wrong"
                : undefined;

            return (
              <button
                key={option.id}
                type="button"
                data-testid={`option-${option.id}`}
                role={multi ? "checkbox" : "radio"}
                aria-checked={isSelected}
                aria-keyshortcuts={String(index + 1)}
                disabled={disabled}
                onClick={() => toggle(option.id)}
                className={cn(
                  "group flex w-full items-start gap-3.5 rounded-md2 border px-4 py-3.5 text-left text-[15px] leading-relaxed transition-colors duration-150 disabled:cursor-not-allowed",
                  stateClass,
                  feedbackClass,
                )}
              >
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 grid h-6 w-6 shrink-0 place-items-center border font-mono text-xs font-bold transition-colors",
                    multi ? "rounded-[6px]" : "rounded-full",
                    revealed && isSelected
                      ? gradedResult!.is_correct
                        ? "border-success/70 bg-success-soft text-success"
                        : "border-danger/70 bg-danger-soft text-danger"
                      : isSelected
                        ? "border-primary bg-primary text-fill-ink"
                        : "border-line-strong bg-surface-2 text-secondary group-hover:border-muted group-hover:text-ink",
                  )}
                >
                  {revealed && isSelected ? (
                    <Icon name={gradedResult!.is_correct ? "check" : "x"} size={13} />
                  ) : (
                    (LETTERS[index] ?? String(index + 1))
                  )}
                </span>
                <span className="flex-1 text-ink">
                  <MathText text={option.body} />
                </span>
              </button>
            );
          })}
        </div>
      </fieldset>
    );
  }

  // NAT — numeric input + optional unit.
  const value =
    typeof selected?.["value"] === "string" || typeof selected?.["value"] === "number"
      ? String(selected["value"])
      : "";
  const unit = typeof selected?.["unit"] === "string" ? (selected["unit"] as string) : "";
  const natCorrect =
    gradedResult && gradedResult.is_correct !== null && gradedResult.is_correct !== undefined
      ? gradedResult.is_correct
      : null;

  return (
    <div className="rounded-md2 border border-line bg-bg p-4 sm:p-5">
      <div className="flex flex-wrap items-end gap-3">
        <label className="min-w-48 flex-1 text-xs font-semibold uppercase tracking-wider text-muted">
          Numerical answer
          <input
            type="text"
            data-testid="nat-input"
            inputMode="decimal"
            autoComplete="off"
            disabled={disabled}
            value={value}
            onChange={(event) => {
              const raw = event.target.value;
              const base: Record<string, unknown> = { ...(selected ?? {}) };
              if (raw.trim() === "") delete base["value"];
              else base["value"] = raw;
              onSelect(Object.keys(base).length > 0 ? base : null);
            }}
            placeholder="e.g. 42 or 1.5e-3"
            className={cn(
              CONTROL_BASE,
              "mt-2 h-12 font-mono text-base normal-case tracking-normal",
              natCorrect === true && "anm5-correct border-success/70 bg-success-soft",
              natCorrect === false && "anm5-wrong border-danger/70 bg-danger-soft",
            )}
          />
        </label>
        <label className="w-28 text-xs font-semibold uppercase tracking-wider text-muted">
          Unit (optional)
          <input
            type="text"
            data-testid="nat-unit-input"
            autoComplete="off"
            spellCheck={false}
            disabled={disabled}
            value={unit}
            onChange={(event) => {
              const rawUnit = event.target.value;
              const base: Record<string, unknown> = { ...(selected ?? {}) };
              if (rawUnit.trim() === "") delete base["unit"];
              else base["unit"] = rawUnit;
              onSelect(Object.keys(base).length > 0 ? base : null);
            }}
            placeholder={question.unit ?? "—"}
            className={cn(CONTROL_BASE, "mt-2 h-12 font-mono text-sm normal-case tracking-normal")}
          />
        </label>
      </div>
      <p className="mt-2.5 text-xs font-normal normal-case tracking-normal text-muted">
        Decimals and scientific notation accepted (e.g. 0.25, 1.5e3). Graded within official
        answer-key tolerance — no negative marking on NAT.
      </p>
    </div>
  );
});

export function questionMeta(question: PublicQuestion): string[] {
  return [
    question.subject.name,
    question.topic?.name ?? "",
    `GATE ${question.gate_year}`,
    `${question.marks} mark${question.marks === 1 ? "" : "s"}`,
    question.difficulty,
  ].filter(Boolean);
}
