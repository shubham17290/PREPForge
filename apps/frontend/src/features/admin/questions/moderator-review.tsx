"use client";
// Read-only moderator view: inspect a question and publish or reject it.
import { useState } from "react";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api";
import { adminService, type AdminQuestion } from "@/services";
import { Badge, Card, difficultyTone } from "@/components/ui/card";
import { MathText } from "@/components/ui/math-text";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { Modal, useToast } from "@/components/ui/overlay";
import { formatMarks } from "@/utils/format";
import { cn } from "@/lib/utils";
import { statusTone } from "./question-status";

export function ModeratorReviewView({
  question,
  onChanged,
}: {
  question: AdminQuestion;
  onChanged: () => void;
}) {
  const { user } = useAuth();
  const { notify } = useToast();
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [reason, setReason] = useState("");

  const reviewable = question.status === "draft" || question.status === "in_review";
  const ownWork = Boolean(
    user && (question as AdminQuestion & { createdById?: string }).createdById === user.id,
  );
  const typeCode = question.questionType.code;

  async function publish() {
    setBusy(true);
    try {
      await adminService.publishQuestion(question.id);
      notify(`Published v${question.version + 1} ✓`, "success");
      onChanged();
    } catch (error) {
      notify(error instanceof ApiError ? error.message : "Publish failed", "error");
    } finally {
      setBusy(false);
    }
  }

  async function reject(event: React.FormEvent) {
    event.preventDefault();
    if (reason.trim().length < 10) {
      notify("Provide a rejection reason of at least 10 characters.", "error");
      return;
    }
    setBusy(true);
    try {
      await adminService.rejectQuestion(question.id, reason.trim());
      notify("Question rejected", "info");
      setRejectOpen(false);
      setReason("");
      onChanged();
    } catch (error) {
      notify(error instanceof ApiError ? error.message : "Reject failed", "error");
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-5 px-4 py-6 sm:px-8 sm:py-8">
      <PageHeader
        breadcrumbs={[
          { label: "Admin", href: "/admin" },
          { label: "Questions", href: "/admin/questions" },
          { label: "Review" },
        ]}
        eyebrow="Moderator review"
        title="Review question"
        description="Read-only review. Only administrators can edit question content."
        actions={
          reviewable ? (
            <div className="flex flex-wrap gap-2">
              <Button
                variant="ghost"
                className="text-danger hover:bg-danger-soft"
                disabled={busy || ownWork}
                onClick={() => setRejectOpen(true)}
              >
                Reject
              </Button>
              <Button
                variant="primary"
                loading={busy}
                disabled={ownWork}
                title={ownWork ? "Authors cannot publish their own questions" : "Publish question"}
                onClick={() => void publish()}
              >
                <Icon name="check" size={16} />
                Publish
              </Button>
            </div>
          ) : undefined
        }
      />
      {ownWork && reviewable && (
        <p className="bg-warning-soft/50 rounded-md2 border border-warning/30 px-4 py-2.5 text-sm text-ink">
          You authored this question — four-eyes review requires another moderator or admin to
          publish it.
        </p>
      )}

      <Card className="space-y-4 p-6">
        <div className="flex flex-wrap items-center gap-2">
          <Badge tone={statusTone[question.status]}>{question.status.replace("_", " ")}</Badge>
          <Badge tone="info">{typeCode.toUpperCase()}</Badge>
          <Badge tone={difficultyTone(question.difficulty)}>{question.difficulty}</Badge>
          <span className="text-xs text-muted">
            v{question.version} · {question.subject.name}
            {question.topic ? ` · ${question.topic.name}` : ""} · GATE {question.gateYear} ·{" "}
            {formatMarks(Number(question.marks))} marks
          </span>
        </div>

        <p className="whitespace-pre-wrap text-[16px] font-medium leading-relaxed text-ink">
          <MathText text={question.body} />
        </p>

        {(typeCode === "mcq" || typeCode === "msq") && (
          <ul className="grid gap-2 sm:grid-cols-2">
            {(question.options ?? []).map((opt, idx) => (
              <li
                key={opt.id}
                className={cn(
                  "flex items-start gap-2.5 rounded-md2 border px-3.5 py-2.5 text-sm",
                  opt.isCorrect
                    ? "border-success/45 bg-success-soft text-ink"
                    : "border-line bg-bg/40 text-ink/85",
                )}
              >
                <span className="mt-0.5 font-mono text-xs font-bold text-muted">
                  {String.fromCharCode(65 + idx)}
                </span>
                <span className="flex-1">
                  <MathText text={opt.body} />
                </span>
                {opt.isCorrect && <Badge tone="success">Correct</Badge>}
              </li>
            ))}
          </ul>
        )}

        {typeCode === "nat" && (
          <div className="rounded-md2 border border-line bg-bg/40 p-4 text-sm">
            <p className="mb-2 text-xs font-semibold uppercase tracking-wider text-muted">
              Accepted numeric answers
            </p>
            <ul className="space-y-1 font-mono">
              {(question.numericAnswers ?? []).map((ans, idx) => (
                <li key={idx}>
                  {String(ans.numericValue)}
                  {ans.toleranceAbs != null && Number(ans.toleranceAbs) > 0
                    ? ` ± ${String(ans.toleranceAbs)}`
                    : ""}
                  {ans.unit ? ` ${ans.unit}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}

        {question.explanation && (
          <div className="rounded-md2 border border-line bg-surface-2 p-4 text-sm leading-relaxed text-secondary">
            <p className="mb-1 text-xs font-medium uppercase tracking-wider text-secondary">
              Explanation
            </p>
            <p className="whitespace-pre-wrap">
              <MathText text={question.explanation} />
            </p>
          </div>
        )}
      </Card>

      <Modal
        open={rejectOpen}
        title="Reject question"
        description="Shared with the author so they can correct and resubmit."
        onClose={() => setRejectOpen(false)}
      >
        <form onSubmit={(e) => void reject(e)} className="flex flex-col gap-4">
          <Input
            label="Reason (10–500 characters)"
            required
            value={reason}
            onChange={(e) => setReason(e.target.value)}
            hint="Be specific about the answer key, options, or wording issue."
          />
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setRejectOpen(false)}>
              Cancel
            </Button>
            <Button type="submit" variant="danger" loading={busy}>
              Reject question
            </Button>
          </div>
        </form>
      </Modal>
    </div>
  );
}
