"use client";

import { useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useApi } from "@/hooks/use-api";
import { useAuth } from "@/hooks/use-auth";
import { ApiError } from "@/lib/api";
import { adminService, COMPLETE_LIST_PAGE_SIZE, type AdminQuestion } from "@/services";
import type { Difficulty, QuestionTypeCode } from "@/types/api";
import { Badge, Card, CardTitle, difficultyTone } from "@/components/ui/card";
import { Button, buttonVariants } from "@/components/ui/button";
import { CONTROL_BASE, Input, NumberInput, Select } from "@/components/ui/field";
import { Icon } from "@/components/ui/icon";
import { PageHeader } from "@/components/layout/page-header";
import { ConfirmDialog, Modal, useToast } from "@/components/ui/overlay";
import { useUnsavedChangesGuard } from "@/hooks/use-unsaved-changes-guard";
import { ErrorState, SkeletonList } from "@/components/ui/states";
import { formatMarks } from "@/lib/format";
import { cn } from "@/lib/utils";
import { statusTone } from "./admin-question-shared";
import { pushWithProgress } from "@/lib/route-progress-store";

interface OptionDraft {
  body: string;
  is_correct: boolean;
}
interface NumericDraft {
  numeric_value: string;
  tolerance_abs: string;
  unit: string;
}
interface EditorFields {
  readonly formSubjectId: string;
  readonly topicId: string;
  readonly typeCode: QuestionTypeCode;
  readonly body: string;
  readonly explanation: string;
  readonly marks: string;
  readonly negativeMarks: string;
  readonly difficulty: Difficulty;
  readonly gateYear: string;
  readonly options: readonly OptionDraft[];
  readonly numericAnswers: readonly NumericDraft[];
}

export function AdminQuestionEditorPage({ editId }: { editId?: string }) {
  return editId ? <EditQuestion id={editId} /> : <NewQuestion />;
}

function NewQuestion() {
  return <EditorForm title="Add question" initial={null} onSubmit={adminService.createQuestion} />;
}

function EditQuestion({ id }: { id: string }) {
  const { user } = useAuth();
  const detail = useApi(() => adminService.getQuestion(id), [id], { key: `admin:question:${id}` });
  const existing = detail.data;

  if (detail.initialLoading) {
    return (
      <div className="mx-auto max-w-content px-4 py-8 sm:px-8">
        <SkeletonList rows={6} />
      </div>
    );
  }
  if (detail.error || !existing) {
    return (
      <div className="mx-auto max-w-xl px-4 py-8">
        <ErrorState
          error={detail.error ?? { message: "Question not found." }}
          retry={detail.retry}
        />
        <div className="mt-4 text-center">
          <Link
            className="text-sm font-medium text-ink underline-offset-4 hover:underline"
            href="/admin/questions"
          >
            ← Back to questions
          </Link>
        </div>
      </div>
    );
  }
  if (user?.role === "moderator") {
    return <ModeratorReviewView question={existing} onChanged={detail.retry} />;
  }

  return (
    <EditorForm
      key={`${existing.id}-v${existing.version}`}
      title={existing.status === "published" ? "New revision" : "Edit question"}
      initial={existing}
      onSubmit={(body) => adminService.updateQuestion(id, body)}
    />
  );
}

function ModeratorReviewView({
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
          {question.body}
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
                <span className="flex-1">{opt.body}</span>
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
            <p className="whitespace-pre-wrap">{question.explanation}</p>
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

type SubmitFn = (body: Record<string, unknown>) => Promise<unknown>;

function EditorForm({
  title,
  initial,
  onSubmit,
}: {
  title: string;
  initial: AdminQuestion | null;
  onSubmit: SubmitFn;
}) {
  const router = useRouter();
  const { notify } = useToast();
  const subjects = useApi(() => adminService.subjects(1, COMPLETE_LIST_PAGE_SIZE), [], {
    key: "admin:subjects:1:100",
    staleTime: 60_000,
  });

  // Fix: use the subject UUID (`subject.id`), falling back to code lookup for legacy DTOs.
  const resolvedSubjectId =
    initial?.subject.id ??
    (subjects.data?.items ?? []).find((s) => s.code === initial?.subject.code)?.id ??
    "";
  const [formSubjectId, setFormSubjectId] = useState(resolvedSubjectId);

  const topics = useApi(
    () =>
      formSubjectId
        ? adminService.topics({ subject_id: formSubjectId, page_size: COMPLETE_LIST_PAGE_SIZE })
        : Promise.resolve(null),
    [formSubjectId],
    {
      key: `admin:topics:${formSubjectId}:100`,
      enabled: Boolean(formSubjectId),
      staleTime: 60_000,
    },
  );

  const [topicId, setTopicId] = useState(initial?.topic?.id ?? "");
  const [typeCode, setTypeCode] = useState<QuestionTypeCode>(initial?.questionType.code ?? "mcq");
  const [body, setBody] = useState(initial?.body ?? "");
  const [explanation, setExplanation] = useState(initial?.explanation ?? "");
  const [marks, setMarks] = useState(String(initial?.marks ?? 1));
  const [negativeMarks, setNegativeMarks] = useState(
    initial?.negativeMarks != null ? String(initial.negativeMarks) : "",
  );
  const [difficulty, setDifficulty] = useState<Difficulty>(initial?.difficulty ?? "medium");
  const [gateYear, setGateYear] = useState(String(initial?.gateYear ?? new Date().getFullYear()));
  const [options, setOptions] = useState<OptionDraft[]>(
    initial?.options && initial.options.length > 0
      ? initial.options.map((o) => ({ body: o.body, is_correct: o.isCorrect }))
      : [
          { body: "", is_correct: false },
          { body: "", is_correct: false },
          { body: "", is_correct: false },
          { body: "", is_correct: false },
        ],
  );
  const [numericAnswers, setNumericAnswers] = useState<NumericDraft[]>(
    initial?.numericAnswers && initial.numericAnswers.length > 0
      ? initial.numericAnswers.map((a) => ({
          numeric_value: String(a.numericValue),
          tolerance_abs: String(a.toleranceAbs ?? 0),
          unit: a.unit ?? "",
        }))
      : [{ numeric_value: "", tolerance_abs: "0", unit: "" }],
  );
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [saving, setSaving] = useState(false);
  const [submitted, setSubmitted] = useState(false);

  const [initialFields] = useState<EditorFields>(() => ({
    formSubjectId: initial?.subject.id ?? "",
    topicId: initial?.topic?.id ?? "",
    typeCode: initial?.questionType.code ?? "mcq",
    body: initial?.body ?? "",
    explanation: initial?.explanation ?? "",
    marks: String(initial?.marks ?? 1),
    negativeMarks: initial?.negativeMarks != null ? String(initial.negativeMarks) : "",
    difficulty: initial?.difficulty ?? "medium",
    gateYear: String(initial?.gateYear ?? new Date().getFullYear()),
    options:
      initial?.options && initial.options.length > 0
        ? initial.options.map((o) => ({ body: o.body, is_correct: o.isCorrect }))
        : Array.from({ length: 4 }, () => ({ body: "", is_correct: false })),
    numericAnswers:
      initial?.numericAnswers && initial.numericAnswers.length > 0
        ? initial.numericAnswers.map((a) => ({
            numeric_value: String(a.numericValue),
            tolerance_abs: String(a.toleranceAbs ?? 0),
            unit: a.unit ?? "",
          }))
        : [{ numeric_value: "", tolerance_abs: "0", unit: "" }],
  }));
  const currentFields: EditorFields = {
    formSubjectId,
    topicId,
    typeCode,
    body,
    explanation,
    marks,
    negativeMarks,
    difficulty,
    gateYear,
    options,
    numericAnswers,
  };
  // New-question subject selection alone is navigation prep, not content loss;
  // compare all content fields with `formSubjectId` normalized to "" on both sides.
  const nonSubjectDirty =
    JSON.stringify({ ...currentFields, formSubjectId: "" }) !==
    JSON.stringify({ ...initialFields, formSubjectId: "" });
  const isFormDirty =
    !submitted && (nonSubjectDirty || Boolean(initial && formSubjectId !== initial.subject.id));
  const dirtyGuard = useUnsavedChangesGuard(isFormDirty && !saving);

  const isRevision = initial?.status === "published";

  function changeType(next: QuestionTypeCode) {
    setTypeCode(next);
    if (next === "mcq") {
      // Keep at most the first correct option when narrowing MSQ -> MCQ.
      let kept = false;
      setOptions((curr) =>
        curr.map((o) => {
          if (o.is_correct && !kept) {
            kept = true;
            return o;
          }
          return { ...o, is_correct: false };
        }),
      );
    }
    if (next === "nat") {
      setNegativeMarks("");
    }
  }

  function validate(): Record<string, string> {
    const found: Record<string, string> = {};
    if (body.trim().length < 5) found["body"] = "At least 5 characters.";
    if (!formSubjectId) found["subject"] = "Pick a subject.";
    const yearNumber = Number(gateYear);
    if (
      !Number.isInteger(yearNumber) ||
      yearNumber < 1990 ||
      yearNumber > new Date().getFullYear() + 1
    ) {
      found["gate_year"] = `Enter a valid year (1990–${new Date().getFullYear() + 1}).`;
    }
    const marksNumber = Number(marks);
    if (!Number.isFinite(marksNumber) || marksNumber <= 0 || marksNumber > 100) {
      found["marks"] = "Must be between 0 and 100 (GATE uses 1 or 2).";
    }
    if (negativeMarks !== "") {
      const neg = Number(negativeMarks);
      if (!Number.isFinite(neg) || neg < 0 || neg >= marksNumber) {
        found["negative_marks"] = "Penalty must be ≥ 0 and less than marks.";
      } else if (typeCode !== "mcq" && neg > 0) {
        found["negative_marks"] = "MSQ and NAT never carry negative marks.";
      }
    }

    if (typeCode === "mcq" || typeCode === "msq") {
      if (options.length < 2) found["options"] = "Provide at least 2 options.";
      else if (options.some((o) => !o.body.trim())) found["options"] = "Every option needs text.";
      else if (new Set(options.map((o) => o.body.trim().toLowerCase())).size !== options.length) {
        found["options"] = "Option texts must be unique.";
      } else if (typeCode === "mcq" && options.filter((o) => o.is_correct).length !== 1) {
        found["options"] = "MCQ needs exactly one correct option.";
      } else if (typeCode === "msq" && options.every((o) => !o.is_correct)) {
        found["options"] = "MSQ needs at least one correct option.";
      }
    } else {
      const values = numericAnswers.filter((k) => k.numeric_value.trim() !== "");
      if (values.length === 0) {
        found["numeric_answers"] = "Provide at least one accepted value.";
      } else {
        for (const v of values) {
          if (!Number.isFinite(Number(v.numeric_value))) {
            found["numeric_answers"] = "Every accepted value must be a finite number.";
            break;
          }
          const tol = v.tolerance_abs === "" ? 0 : Number(v.tolerance_abs);
          if (!Number.isFinite(tol) || tol < 0) {
            found["numeric_answers"] = "Tolerance must be ≥ 0.";
            break;
          }
        }
      }
    }
    return found;
  }

  async function onSave(event: React.FormEvent) {
    event.preventDefault();
    const found = validate();
    setErrors(found);
    if (Object.keys(found).length > 0) {
      notify("Fix the highlighted fields before saving.", "error");
      return;
    }

    setSaving(true);
    try {
      // Send ONLY the answer collection matching the active type so switching
      // types never leaves orphan options/numeric rows on the server.
      const payload: Record<string, unknown> = {
        type_code: typeCode,
        subject_id: formSubjectId,
        // null explicitly clears the topic on edit; undefined would mean "unchanged".
        topic_id: topicId ? topicId : null,
        body: body.trim(),
        explanation: explanation.trim() || null,
        marks: Number(marks),
        negative_marks:
          typeCode !== "mcq" ? null : negativeMarks === "" ? null : Number(negativeMarks),
        difficulty,
        gate_year: Number(gateYear),
        ...(typeCode === "nat"
          ? {
              numeric_answers: numericAnswers
                .filter((k) => k.numeric_value.trim() !== "")
                .map((k) => ({
                  numeric_value: Number(k.numeric_value),
                  tolerance_abs: k.tolerance_abs === "" ? 0 : Number(k.tolerance_abs),
                  unit: k.unit.trim() || null,
                })),
              options: [],
            }
          : {
              options: options.map((o, i) => ({
                body: o.body.trim(),
                is_correct: o.is_correct,
                sort_order: i + 1,
              })),
              numeric_answers: [],
            }),
      };
      if (isRevision) payload["create_revision"] = true;

      setSubmitted(true);
      await onSubmit(payload);
      notify(isRevision ? "New draft revision created ✓" : "Question saved ✓", "success");
      pushWithProgress(router, "/admin/questions");
    } catch (error) {
      setSubmitted(false);
      if (error instanceof ApiError) {
        setErrors(error.fieldErrors);
        const firstField = Object.values(error.fieldErrors)[0];
        notify(
          error.code === "VALIDATION_ERROR" && firstField ? firstField : error.message,
          "error",
        );
      } else {
        notify("Save failed", "error");
      }
    } finally {
      setSaving(false);
    }
  }

  const defaultPenalty = typeCode === "mcq" ? Number(marks || 1) / 3 : 0;

  return (
    <>
      <div className="mx-auto max-w-content px-4 py-6 sm:px-8 sm:py-8">
        <PageHeader
          breadcrumbs={[
            { label: "Admin", href: "/admin" },
            { label: "Questions", href: "/admin/questions" },
            { label: title },
          ]}
          eyebrow={initial ? `Version ${initial.version}` : "Question studio"}
          title={title}
          description="Published snapshots stay immutable — revisions go through review before going live."
          badge={
            initial && (
              <Badge tone={statusTone[initial.status]}>{initial.status.replace("_", " ")}</Badge>
            )
          }
        />

        {isRevision && (
          <div className="bg-info-soft/70 mb-5 flex items-start gap-3 rounded-lg2 border border-info/30 px-4 py-3.5 text-sm">
            <Icon name="info" size={18} className="mt-0.5 shrink-0 text-info" />
            <div>
              <p className="font-semibold text-ink">
                Creating a new revision from published v{initial?.version}
              </p>
              <p className="mt-0.5 text-xs text-muted">
                Active and completed sessions continue to use the published snapshot. Saving stages
                your edits for review; publishing creates v{(initial?.version ?? 1) + 1}.
              </p>
            </div>
          </div>
        )}

        <form
          onSubmit={onSave}
          noValidate
          className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_20rem]"
        >
          <div className="flex flex-col gap-5">
            {/* Prompt */}
            <Card>
              <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                <h2 className="flex items-center gap-2 text-[15px] font-semibold tracking-tight text-ink">
                  <span className="flex h-7 w-7 items-center justify-center rounded-md2 border border-line bg-surface-2 text-secondary">
                    <Icon name="edit" size={15} />
                  </span>
                  Prompt &amp; format
                </h2>
                <div
                  className="flex rounded-md2 border border-line bg-bg/50 p-1"
                  role="group"
                  aria-label="Question type"
                >
                  {(["mcq", "msq", "nat"] as const).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => changeType(t)}
                      aria-pressed={typeCode === t}
                      className={cn(
                        "rounded-[8px] px-3 py-1 text-xs font-bold uppercase transition-colors",
                        typeCode === t ? "bg-primary text-fill-ink" : "text-muted hover:text-ink",
                      )}
                    >
                      {t}
                    </button>
                  ))}
                </div>
              </div>
              <label className="block text-[13px] font-semibold text-ink">
                Question text
                <textarea
                  required
                  rows={5}
                  value={body}
                  onChange={(event) => setBody(event.target.value)}
                  aria-invalid={Boolean(errors["body"])}
                  placeholder="Paste or type the exact question stem…"
                  className={cn(
                    CONTROL_BASE,
                    "mt-2 leading-relaxed",
                    errors["body"] && "border-danger/70",
                  )}
                />
              </label>
              {errors["body"] && (
                <p role="alert" className="mt-1.5 text-xs text-danger">
                  {errors["body"]}
                </p>
              )}
              {errors["subject"] && (
                <p role="alert" className="mt-2 text-xs text-danger">
                  {errors["subject"]}
                </p>
              )}
            </Card>

            {/* Options / NAT key */}
            {typeCode !== "nat" ? (
              <Card>
                <CardTitle
                  icon="check-circle"
                  action={
                    <Badge tone={typeCode === "mcq" ? "primary" : "neutral"}>
                      {typeCode === "mcq" ? "Exactly 1 correct" : "1 or more correct"}
                    </Badge>
                  }
                >
                  Answer options
                </CardTitle>
                {errors["options"] && (
                  <p
                    role="alert"
                    className="mb-3 rounded-sm2 bg-danger-soft px-3 py-2 text-xs font-medium text-danger"
                  >
                    {errors["options"]}
                  </p>
                )}
                <ul className="flex flex-col gap-2.5">
                  {options.map((option, index) => (
                    <li
                      key={index}
                      className={cn(
                        "flex items-center gap-2.5 rounded-md2 border p-2 transition-colors",
                        option.is_correct
                          ? "bg-success-soft/50 border-success/45"
                          : "border-line bg-bg/40",
                      )}
                    >
                      <input
                        type={typeCode === "mcq" ? "radio" : "checkbox"}
                        name="correct-option"
                        aria-label={`Option ${index + 1} is correct`}
                        title="Mark as correct"
                        checked={option.is_correct}
                        onChange={() =>
                          setOptions((curr) =>
                            curr.map((item, pos) =>
                              typeCode === "mcq"
                                ? { ...item, is_correct: pos === index }
                                : pos === index
                                  ? { ...item, is_correct: !item.is_correct }
                                  : item,
                            ),
                          )
                        }
                        className="ml-1 h-4 w-4 shrink-0 accent-[color:var(--primary)]"
                      />
                      <span className="grid h-7 w-7 shrink-0 place-items-center rounded-full border border-line-strong font-mono text-xs font-bold text-muted">
                        {String.fromCharCode(65 + index)}
                      </span>
                      <input
                        value={option.body}
                        onChange={(event) =>
                          setOptions((curr) =>
                            curr.map((item, pos) =>
                              pos === index ? { ...item, body: event.target.value } : item,
                            ),
                          )
                        }
                        placeholder={`Option ${index + 1}`}
                        aria-label={`Option ${index + 1} text`}
                        className={cn(
                          CONTROL_BASE,
                          "border-transparent bg-transparent shadow-none focus:bg-[color:var(--input-bg)]",
                        )}
                      />
                      {options.length > 2 && (
                        <button
                          type="button"
                          aria-label={`Remove option ${index + 1}`}
                          onClick={() =>
                            setOptions((curr) => curr.filter((_, pos) => pos !== index))
                          }
                          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-sm2 text-muted transition-colors hover:bg-danger-soft hover:text-danger"
                        >
                          <Icon name="trash" size={15} />
                        </button>
                      )}
                    </li>
                  ))}
                </ul>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="mt-3"
                  onClick={() => setOptions((curr) => [...curr, { body: "", is_correct: false }])}
                >
                  + Add option
                </Button>
              </Card>
            ) : (
              <Card>
                <CardTitle icon="target">Accepted numeric answers</CardTitle>
                {errors["numeric_answers"] && (
                  <p
                    role="alert"
                    className="mb-3 rounded-sm2 bg-danger-soft px-3 py-2 text-xs font-medium text-danger"
                  >
                    {errors["numeric_answers"]}
                  </p>
                )}
                <ul className="flex flex-col gap-3">
                  {numericAnswers.map((key, index) => (
                    <NumericAnswerRow
                      key={index}
                      index={index}
                      value={key}
                      removable={numericAnswers.length > 1}
                      onChange={(next) =>
                        setNumericAnswers((curr) =>
                          curr.map((item, pos) => (pos === index ? next : item)),
                        )
                      }
                      onRemove={() =>
                        setNumericAnswers((curr) => curr.filter((_, pos) => pos !== index))
                      }
                    />
                  ))}
                </ul>
                <Button
                  type="button"
                  size="sm"
                  variant="secondary"
                  className="mt-3"
                  onClick={() =>
                    setNumericAnswers((curr) => [
                      ...curr,
                      { numeric_value: "", tolerance_abs: "0", unit: "" },
                    ])
                  }
                >
                  + Add accepted value
                </Button>
              </Card>
            )}

            {/* Explanation */}
            <Card>
              <CardTitle icon="sparkles">Explanation</CardTitle>
              <label className="block text-[13px] font-semibold text-ink">
                Shown after submission
                <textarea
                  rows={4}
                  value={explanation}
                  onChange={(event) => setExplanation(event.target.value)}
                  placeholder="Step-by-step reasoning referencing the official answer key…"
                  className={cn(CONTROL_BASE, "mt-2 font-normal leading-relaxed")}
                />
              </label>
            </Card>
          </div>

          {/* Metadata rail */}
          <aside className="flex flex-col gap-4 lg:sticky lg:top-24">
            <Card>
              <h2 className="mb-4 text-xs font-bold uppercase tracking-wider text-muted">
                Classification
              </h2>
              <div className="flex flex-col gap-4">
                <Select
                  label="Subject"
                  required
                  value={formSubjectId}
                  onChange={(event) => {
                    setFormSubjectId(event.target.value);
                    setTopicId("");
                  }}
                  error={errors["subject"]}
                >
                  <option value="">Select subject…</option>
                  {(subjects.data?.items ?? []).map((subject) => (
                    <option key={subject.id} value={subject.id}>
                      {subject.name}
                    </option>
                  ))}
                </Select>
                <Select
                  label="Topic"
                  value={topicId}
                  onChange={(event) => setTopicId(event.target.value)}
                  disabled={!formSubjectId || topics.initialLoading}
                  hint={topics.initialLoading ? "Loading topics…" : undefined}
                >
                  <option value="">None (subject-level)</option>
                  {(topics.data?.items ?? []).map((topic) => (
                    <option key={topic.id} value={topic.id}>
                      {topic.name}
                    </option>
                  ))}
                </Select>
                <Select
                  label="Difficulty"
                  value={difficulty}
                  onChange={(event) => setDifficulty(event.target.value as Difficulty)}
                >
                  <option value="easy">Easy</option>
                  <option value="medium">Medium</option>
                  <option value="hard">Hard</option>
                </Select>
                <NumberInput
                  label="GATE year"
                  required
                  value={gateYear}
                  onChange={(event) =>
                    setGateYear(event.target.value.replace(/\D/g, "").slice(0, 4))
                  }
                  error={errors["gate_year"]}
                />
              </div>
            </Card>

            <Card>
              <h2 className="mb-4 text-xs font-bold uppercase tracking-wider text-muted">
                Marking scheme
              </h2>
              <div className="flex flex-col gap-4">
                <div>
                  <p className="mb-1.5 text-[13px] font-semibold text-ink">Marks</p>
                  <div className="grid grid-cols-2 gap-2">
                    {["1", "2"].map((m) => (
                      <button
                        key={m}
                        type="button"
                        onClick={() => setMarks(m)}
                        aria-pressed={marks === m}
                        className={cn(
                          "h-10 rounded-md2 border font-mono text-sm font-bold",
                          marks === m
                            ? "border-primary bg-primary text-fill-ink"
                            : "border-line bg-bg text-secondary hover:border-line-strong hover:text-ink",
                        )}
                      >
                        {m} mark{m === "1" ? "" : "s"}
                      </button>
                    ))}
                  </div>
                  <Input
                    aria-label="Custom marks"
                    inputMode="decimal"
                    value={marks}
                    onChange={(e) => setMarks(e.target.value)}
                    error={errors["marks"]}
                    className="mt-2 h-9 py-1.5 font-mono text-xs"
                  />
                </div>

                <Input
                  label="Negative marks"
                  inputMode="decimal"
                  mono
                  disabled={typeCode !== "mcq"}
                  value={typeCode === "mcq" ? negativeMarks : ""}
                  onChange={(event) => setNegativeMarks(event.target.value)}
                  error={errors["negative_marks"]}
                  placeholder={
                    typeCode === "mcq"
                      ? `Default: ${formatMarks(defaultPenalty)}`
                      : "Not applicable"
                  }
                  hint={
                    typeCode === "mcq"
                      ? `Leave blank to apply official −⅓ (−${formatMarks(defaultPenalty)}).`
                      : "MSQ & NAT carry zero negative marking."
                  }
                />
              </div>
            </Card>

            <Card>
              <div className="flex flex-wrap gap-1.5">
                <Badge tone="info">{typeCode.toUpperCase()}</Badge>
                <Badge tone={difficultyTone(difficulty)}>{difficulty}</Badge>
                <Badge className="text-ink">+{formatMarks(Number(marks) || 0)}</Badge>
              </div>
              <div className="mt-4 flex flex-col gap-2">
                <Button type="submit" loading={saving} className="w-full">
                  {isRevision ? "Save as new revision" : "Save question"}
                </Button>
                <button
                  type="button"
                  onClick={() =>
                    dirtyGuard.requestNavigation(() => pushWithProgress(router, "/admin/questions"))
                  }
                  className={cn(buttonVariants({ variant: "secondary" }), "w-full")}
                >
                  Cancel
                </button>
              </div>
            </Card>
          </aside>
        </form>
      </div>
      <ConfirmDialog
        open={dirtyGuard.confirmOpen}
        title="Discard unsaved question?"
        description="You have unsaved edits in this question. Leaving now will discard them."
        confirmLabel="Discard edits"
        cancelLabel="Keep editing"
        onCancel={dirtyGuard.cancelNavigation}
        onConfirm={dirtyGuard.confirmNavigation}
      />
    </>
  );
}

function NumericAnswerRow({
  index,
  value,
  removable,
  onChange,
  onRemove,
}: {
  index: number;
  value: NumericDraft;
  removable: boolean;
  onChange: (next: NumericDraft) => void;
  onRemove: () => void;
}) {
  const [rangeMin, setRangeMin] = useState("");
  const [rangeMax, setRangeMax] = useState("");

  function applyRange() {
    const lo = Number(rangeMin);
    const hi = Number(rangeMax);
    if (!Number.isFinite(lo) || !Number.isFinite(hi) || hi < lo) return;
    const mid = (lo + hi) / 2;
    const tol = (hi - lo) / 2;
    onChange({
      ...value,
      numeric_value: String(Math.round(mid * 1e6) / 1e6),
      tolerance_abs: String(Math.round(tol * 1e6) / 1e6),
    });
  }

  return (
    <li className="rounded-md2 border border-line bg-bg/40 p-3.5">
      <div className="grid grid-cols-[1.5fr_1fr_1fr_auto] items-end gap-2.5">
        <Input
          label={index === 0 ? "Value (midpoint)" : "Value"}
          mono
          value={value.numeric_value}
          onChange={(e) => onChange({ ...value, numeric_value: e.target.value })}
          placeholder="e.g. 42.5"
        />
        <Input
          label={index === 0 ? "± Tolerance" : "± Tol"}
          mono
          value={value.tolerance_abs}
          onChange={(e) => onChange({ ...value, tolerance_abs: e.target.value })}
          placeholder="0"
        />
        <Input
          label={index === 0 ? "Unit" : "Unit"}
          value={value.unit}
          onChange={(e) => onChange({ ...value, unit: e.target.value })}
          placeholder="—"
        />
        {removable ? (
          <button
            type="button"
            aria-label={`Remove answer ${index + 1}`}
            onClick={onRemove}
            className="flex h-[42px] w-9 items-center justify-center rounded-sm2 text-muted hover:bg-danger-soft hover:text-danger"
          >
            <Icon name="trash" size={15} />
          </button>
        ) : (
          <span className="w-2" />
        )}
      </div>
      <details className="mt-2.5">
        <summary className="cursor-pointer text-xs font-medium text-secondary hover:text-ink">
          Official key gives a range (X to Y)?
        </summary>
        <div className="mt-2 flex flex-wrap items-end gap-2">
          <Input
            aria-label="Range minimum"
            mono
            placeholder="Min (X)"
            value={rangeMin}
            onChange={(e) => setRangeMin(e.target.value)}
            className="w-28"
          />
          <span className="pb-2.5 text-xs text-muted">to</span>
          <Input
            aria-label="Range maximum"
            mono
            placeholder="Max (Y)"
            value={rangeMax}
            onChange={(e) => setRangeMax(e.target.value)}
            className="w-28"
          />
          <Button type="button" size="sm" variant="secondary" onClick={applyRange}>
            Convert to value ± tolerance
          </Button>
        </div>
      </details>
    </li>
  );
}
