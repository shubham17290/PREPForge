"use client";
// FR-QREP-01/02 — student error reporting on published questions.
import { useState } from "react";
import { studentService } from "@/services";
import { ApiError } from "@/lib/api";
import type { QuestionReportReason } from "@/types/api";
import { Button } from "@/components/ui/button";
import { CONTROL_BASE, Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { Modal, useToast } from "@/components/ui/overlay";
import { cn } from "@/lib/utils";

const REASONS: Array<{ value: QuestionReportReason; label: string }> = [
  { value: "wrong_answer", label: "Wrong answer key" },
  { value: "ambiguous", label: "Ambiguous wording" },
  { value: "typo", label: "Typo or grammar error" },
  { value: "broken_content", label: "Broken formula / figure" },
  { value: "duplicate", label: "Duplicate question" },
  { value: "other", label: "Other issue" },
];

export function ReportQuestionDialog({
  questionId,
  disabled = false,
}: {
  questionId: string;
  disabled?: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [reason, setReason] = useState<QuestionReportReason>("wrong_answer");
  const [detail, setDetail] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [submitted, setSubmitted] = useState(false);
  const toast = useToast();

  async function onSubmit(event: React.FormEvent) {
    event.preventDefault();
    setSubmitting(true);
    try {
      await studentService.reportQuestion({
        question_id: questionId,
        reason,
        ...(detail.trim() ? { detail: detail.trim() } : {}),
      });
      setSubmitted(true);
      setOpen(false);
      setDetail("");
      toast.notify("Report sent to moderators — thank you!", "success");
    } catch (error) {
      if (error instanceof ApiError && error.status === 409) {
        setSubmitted(true);
        setOpen(false);
        toast.notify("You already have an open report on this question.", "info");
      } else {
        toast.notify(error instanceof ApiError ? error.message : "Could not send report", "error");
      }
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <>
      <Button
        type="button"
        variant="ghost"
        size="sm"
        disabled={disabled || submitted}
        onClick={() => setOpen(true)}
        className="text-muted hover:text-ink"
        data-testid={`report-question-${questionId}`}
      >
        <Icon name={submitted ? "check" : "flag"} size={14} />
        {submitted ? "Reported" : "Report issue"}
      </Button>

      <Modal
        open={open}
        title="Report a question issue"
        description="Flag an incorrect key, ambiguous wording, or typo. A moderator will review your report."
        onClose={() => setOpen(false)}
      >
        <form onSubmit={(e) => void onSubmit(e)} className="flex flex-col gap-4">
          <Select
            label="Issue type"
            value={reason}
            onChange={(e) => setReason(e.target.value as QuestionReportReason)}
          >
            {REASONS.map((r) => (
              <option key={r.value} value={r.value}>
                {r.label}
              </option>
            ))}
          </Select>
          <label className="flex flex-col gap-1.5 text-sm">
            <span className="font-semibold text-ink">Details (optional)</span>
            <textarea
              className={cn(CONTROL_BASE, "min-h-[100px] resize-y")}
              maxLength={1000}
              value={detail}
              onChange={(e) => setDetail(e.target.value)}
              placeholder="Explain what looks wrong (e.g. correct value, formula typo, conflicting options)."
              data-testid="report-detail"
            />
            <span className="text-xs text-muted">{detail.length}/1000</span>
          </label>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="secondary" onClick={() => setOpen(false)}>
              Cancel
            </Button>
            <Button
              type="submit"
              variant="primary"
              loading={submitting}
              data-testid="report-submit"
            >
              <Icon name="flag" size={15} />
              Send report
            </Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
