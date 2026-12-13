// PHASE 8 — Admin content service: taxonomy CRUD, question lifecycle, import (Phase 4 §3.2.13)
import { Prisma } from "../../core/repositories/prisma-client";
import { AppError, errors } from "../errors";
import * as questionsRepo from "../repositories/questions.repo";
import type {
  QuestionWriteInput,
  OptionWrite,
  NumericAnswerWrite,
} from "../repositories/questions.repo";
import {
  createSubject,
  updateSubject,
  deactivateSubject,
  findSubjectById,
  createTopic,
  updateTopic,
  deactivateTopic,
  findTopicById,
  ensureQuestionType,
  findActiveChapterInSubject,
  findQuestionSourceById,
  subjectExistsById,
} from "../repositories/taxonomy.repo";
import { writeAuditEntry } from "../repositories/analytics.repo";

const SUBJECT_CODE_RE = /^[a-z0-9_]{2,40}$/;

/** Which subject unique constraint fired on P2002 ("code" | "name"), or null when unknown. */
function subjectConflictField(error: unknown): "code" | "name" | null {
  if (!(error instanceof Prisma.PrismaClientKnownRequestError)) return null;
  let haystack = "";
  try {
    haystack = JSON.stringify(error.meta ?? {});
  } catch {
    return null;
  }
  if (haystack.includes("uq_subjects_name")) return "name";
  if (haystack.includes("uq_subjects_code")) return "code";
  return null;
}

function mapUniqueViolation(
  error: unknown,
  code: string,
  message: string,
): unknown {
  if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
    // A name-unique violation was historically reported as CONFLICT_CODE_EXISTS —
    // attribute it correctly instead of lying about the field. Unknown shape falls
    // back to the historical code-conflict response.
    if (subjectConflictField(error) === "name") {
      return errors.conflict("CONFLICT_NAME_EXISTS", "A subject with this name already exists.");
    }
    return errors.conflict(code, message);
  }
  if (error instanceof AppError) return error;
  return error;
}

function currentYearPlusOne(): number {
  return new Date().getUTCFullYear() + 1;
}

// ─── Subjects (admin) ────────────────────────────────────────────────────────

export async function createSubjectValidated(
  actorId: string,
  body: { code: string; name: string; sort_order?: number },
) {
  if (!SUBJECT_CODE_RE.test(body.code)) {
    throw errors.validation([
      {
        field: "code",
        code: "VALIDATION_INVALID_CODE",
        message: "Code must be 2-40 chars of a-z, 0-9 or underscore.",
      },
    ]);
  }
  try {
    const subject = await createSubject({
      code: body.code,
      name: body.name,
      sortOrder: body.sort_order,
    });
    await writeAuditEntry({
      actorId,
      action: "subject.create",
      entityType: "subjects",
      entityId: subject.id,
      after: { code: subject.code, name: subject.name },
    });
    return subject;
  } catch (error) {
    throw mapUniqueViolation(
      error,
      "CONFLICT_CODE_EXISTS",
      "A subject with this code already exists.",
    );
  }
}

export async function updateSubjectValidated(
  actorId: string,
  id: string,
  patch: { name?: string; sort_order?: number; is_active?: boolean },
) {
  const existing = await findSubjectById(id);
  const anyExisting = existing ?? (await prismaSubjectExists(id));
  if (!anyExisting) throw errors.notFound("RESOURCE_NOT_FOUND", "Subject not found.");
  const updated = await updateSubject(id, {
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.sort_order !== undefined ? { sortOrder: patch.sort_order } : {}),
    ...(patch.is_active !== undefined ? { isActive: patch.is_active } : {}),
  });
  await writeAuditEntry({
    actorId,
    action: "subject.update",
    entityType: "subjects",
    entityId: id,
    after: { name: updated.name, isActive: updated.isActive },
  });
  return updated;
}

export async function deactivateSubjectValidated(actorId: string, id: string): Promise<void> {
  if (!(await prismaSubjectExists(id)))
    throw errors.notFound("RESOURCE_NOT_FOUND", "Subject not found.");
  await deactivateSubject(id);
  await writeAuditEntry({
    actorId,
    action: "subject.deactivate",
    entityType: "subjects",
    entityId: id,
  });
}

async function prismaSubjectExists(id: string): Promise<boolean> {
  return subjectExistsById(id);
}

// ─── Topics (admin) ──────────────────────────────────────────────────────────

export async function createTopicValidated(
  actorId: string,
  body: { subject_id: string; name: string; chapter_id?: string | null; sort_order?: number },
) {
  const subject = await findSubjectById(body.subject_id);
  if (!subject) {
    throw errors.validation([
      {
        field: "subject_id",
        code: "VALIDATION_UNKNOWN_SUBJECT",
        message: "Subject does not exist or is inactive.",
      },
    ]);
  }
  if (body.chapter_id) {
    const chapter = await findActiveChapterInSubject(body.chapter_id, body.subject_id);
    if (!chapter) {
      throw errors.validation([
        {
          field: "chapter_id",
          code: "VALIDATION_UNKNOWN_CHAPTER",
          message: "Chapter does not exist in this subject.",
        },
      ]);
    }
  }
  const topic = await createTopic({
    subjectId: body.subject_id,
    name: body.name,
    ...(body.chapter_id !== undefined ? { chapterId: body.chapter_id } : {}),
    sortOrder: body.sort_order,
  });
  await writeAuditEntry({
    actorId,
    action: "topic.create",
    entityType: "topics",
    entityId: topic.id,
    after: { name: topic.name },
  });
  return topic;
}

export async function updateTopicValidated(
  actorId: string,
  id: string,
  patch: { name?: string; sort_order?: number; is_active?: boolean; chapter_id?: string | null },
) {
  const topic = await findTopicById(id);
  if (!topic) throw errors.notFound("RESOURCE_NOT_FOUND", "Topic not found.");
  if (patch.chapter_id) {
    const chapter = await findActiveChapterInSubject(patch.chapter_id, topic.subjectId);
    if (!chapter) {
      throw errors.validation([
        {
          field: "chapter_id",
          code: "VALIDATION_UNKNOWN_CHAPTER",
          message: "Chapter does not exist in this topic's subject.",
        },
      ]);
    }
  }
  const updated = await updateTopic(id, {
    ...(patch.name !== undefined ? { name: patch.name } : {}),
    ...(patch.sort_order !== undefined ? { sortOrder: patch.sort_order } : {}),
    ...(patch.is_active !== undefined ? { isActive: patch.is_active } : {}),
    ...(patch.chapter_id !== undefined ? { chapterId: patch.chapter_id } : {}),
  });
  await writeAuditEntry({
    actorId,
    action: "topic.update",
    entityType: "topics",
    entityId: id,
    after: { name: updated.name },
  });
  return updated;
}

export async function deactivateTopicValidated(actorId: string, id: string): Promise<void> {
  const topic = await findTopicById(id);
  if (!topic) throw errors.notFound("RESOURCE_NOT_FOUND", "Topic not found.");
  await deactivateTopic(id);
  await writeAuditEntry({
    actorId,
    action: "topic.deactivate",
    entityType: "topics",
    entityId: id,
  });
}

// ─── Questions (mod/admin): create / edit / publish / reject / import ────────

export interface ValidationPolicy {
  allowKeylessDraft?: boolean;
}

const QUESTION_WRITE_KEYS = new Set([
  "type_code",
  "subject_id",
  "topic_id",
  "body",
  "explanation",
  "marks",
  "negative_marks",
  "difficulty",
  "gate_year",
  "source_id",
  "question_number",
  "options",
  "numeric_answers",
  "create_revision",
]);

export function parseNumericValueOrRange(raw: unknown): {
  value: number;
  toleranceAbs: number | null;
} {
  if (typeof raw === "number") {
    return { value: raw, toleranceAbs: null };
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    // GATE official keys often publish accepted ranges as "1.20 to 1.35" (or "1.20 - 1.35").
    const rangeMatch = trimmed.match(
      /^([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)\s+(?:to|[-–—])\s+([+-]?(?:\d+(?:\.\d*)?|\.\d+)(?:[eE][+-]?\d+)?)$/i,
    );
    if (rangeMatch) {
      const lo = Number(rangeMatch[1]);
      const hi = Number(rangeMatch[2]);
      if (Number.isFinite(lo) && Number.isFinite(hi) && hi >= lo) {
        return { value: (lo + hi) / 2, toleranceAbs: (hi - lo) / 2 };
      }
      return { value: Number.NaN, toleranceAbs: null };
    }
    return { value: Number(trimmed), toleranceAbs: null };
  }
  return { value: Number.NaN, toleranceAbs: null };
}

const ID_STRING_RE = /^\S{1,64}$/;

/**
 * Strict question payload validator.
 * - "create": returns a full QuestionWriteInput (defaults applied).
 * - "edit": returns ONLY the fields present in `raw` (true partial patch; never
 *   resets omitted marks/body/gate_year).
 * When `existing` is supplied on edit, cross-field rules (type vs options vs
 * negative_marks) are checked against the merged result.
 */
export function validateQuestionInput(
  raw: Record<string, unknown>,
  mode: "create",
  policy?: ValidationPolicy,
): Promise<QuestionWriteInput & { createRevision?: boolean }>;
export function validateQuestionInput(
  raw: Record<string, unknown>,
  mode: "edit",
  policy?: ValidationPolicy & { existing?: { typeCode: string } },
): Promise<Partial<QuestionWriteInput> & { createRevision?: boolean }>;
export async function validateQuestionInput(
  raw: Record<string, unknown>,
  mode: "create" | "edit",
  policy: ValidationPolicy & { existing?: { typeCode: string } } = {},
): Promise<Partial<QuestionWriteInput> & { createRevision?: boolean }> {
  const details: Array<{ field: string; code: string; message: string }> = [];

  for (const key of Object.keys(raw)) {
    if (!QUESTION_WRITE_KEYS.has(key)) {
      details.push({
        field: key,
        code: "VALIDATION_UNKNOWN_FIELD",
        message: `Unknown field "${key}".`,
      });
    }
  }
  if (details.length > 0) throw errors.validation(details);

  const has = (k: string) => Object.prototype.hasOwnProperty.call(raw, k);
  const required = (k: string) => mode === "create" && !has(k);

  // create_revision is only valid on edit
  let createRevision: boolean | undefined;
  if (has("create_revision")) {
    if (
      typeof raw["create_revision"] !== "boolean" ||
      (mode === "create" && raw["create_revision"] === true)
    ) {
      details.push({
        field: "create_revision",
        code: "VALIDATION_INVALID_VALUE",
        message: '"create_revision" must be a boolean on edit.',
      });
    } else {
      createRevision = raw["create_revision"] as boolean;
    }
  }

  let typeCode: string | undefined;
  if (has("type_code")) {
    if (typeof raw["type_code"] !== "string" || !["mcq", "msq", "nat"].includes(raw["type_code"])) {
      details.push({
        field: "type_code",
        code: "VALIDATION_INVALID_VALUE",
        message: '"type_code" must be mcq, msq or nat.',
      });
    } else {
      typeCode = raw["type_code"];
    }
  } else if (required("type_code")) {
    details.push({
      field: "type_code",
      code: "VALIDATION_REQUIRED",
      message: '"type_code" is required.',
    });
  }
  const effectiveType = (typeCode ?? policy.existing?.typeCode) as
    "mcq" | "msq" | "nat" | undefined;

  let subjectId: string | undefined;
  if (has("subject_id")) {
    if (typeof raw["subject_id"] !== "string" || !ID_STRING_RE.test(raw["subject_id"])) {
      details.push({
        field: "subject_id",
        code: "VALIDATION_INVALID_UUID",
        message: '"subject_id" must be a non-empty identifier.',
      });
    } else {
      subjectId = raw["subject_id"];
    }
  } else if (required("subject_id")) {
    details.push({
      field: "subject_id",
      code: "VALIDATION_REQUIRED",
      message: '"subject_id" is required.',
    });
  }

  let topicId: string | null | undefined;
  if (has("topic_id")) {
    if (raw["topic_id"] === null || raw["topic_id"] === "") {
      topicId = null;
    } else if (typeof raw["topic_id"] === "string" && ID_STRING_RE.test(raw["topic_id"])) {
      topicId = raw["topic_id"];
    } else {
      details.push({
        field: "topic_id",
        code: "VALIDATION_INVALID_UUID",
        message: '"topic_id" must be a non-empty identifier or null.',
      });
    }
  }

  let body: string | undefined;
  if (has("body")) {
    if (typeof raw["body"] !== "string") {
      details.push({
        field: "body",
        code: "VALIDATION_INVALID_STRING",
        message: '"body" must be a string.',
      });
    } else {
      body = raw["body"].trim();
      if (body.length < 5 || body.length > 10_000) {
        details.push({
          field: "body",
          code: "VALIDATION_LENGTH",
          message: '"body" must be between 5 and 10000 characters.',
        });
      }
    }
  } else if (required("body")) {
    details.push({ field: "body", code: "VALIDATION_REQUIRED", message: '"body" is required.' });
  }

  let explanation: string | null | undefined;
  if (has("explanation")) {
    if (raw["explanation"] === null) explanation = null;
    else if (typeof raw["explanation"] === "string") {
      if (raw["explanation"].length > 10_000) {
        details.push({
          field: "explanation",
          code: "VALIDATION_LENGTH",
          message: '"explanation" must be at most 10000 characters.',
        });
      } else {
        explanation = raw["explanation"].trim() || null;
      }
    } else {
      details.push({
        field: "explanation",
        code: "VALIDATION_INVALID_STRING",
        message: '"explanation" must be a string or null.',
      });
    }
  }

  let marks: number | undefined;
  if (has("marks")) {
    const num = Number(raw["marks"]);
    if (
      typeof raw["marks"] === "boolean" ||
      raw["marks"] === null ||
      !Number.isFinite(num) ||
      num <= 0 ||
      num > 100
    ) {
      details.push({
        field: "marks",
        code: "VALIDATION_OUT_OF_RANGE",
        message: '"marks" must be > 0 and <= 100.',
      });
    } else {
      marks = Math.round(num * 1000) / 1000;
    }
  } else if (mode === "create") {
    marks = 1;
  }

  let negativeMarks: number | null | undefined;
  if (has("negative_marks")) {
    if (raw["negative_marks"] === null || raw["negative_marks"] === "") {
      negativeMarks = effectiveType === "mcq" ? null : 0;
    } else {
      const num = Number(raw["negative_marks"]);
      if (
        typeof raw["negative_marks"] === "boolean" ||
        !Number.isFinite(num) ||
        num < 0 ||
        num > 100
      ) {
        details.push({
          field: "negative_marks",
          code: "VALIDATION_OUT_OF_RANGE",
          message: '"negative_marks" must be between 0 and 100.',
        });
      } else if ((effectiveType === "msq" || effectiveType === "nat") && num !== 0) {
        details.push({
          field: "negative_marks",
          code: "VALIDATION_NEGATIVE_MARKS_NOT_ALLOWED",
          message:
            '"negative_marks" must be 0 for MSQ and NAT questions (GATE: no negative marking).',
        });
      } else {
        negativeMarks = Math.round(num * 1000) / 1000;
      }
    }
  } else if (mode === "create") {
    negativeMarks = effectiveType === "mcq" ? null : 0;
  } else if ((typeCode === "msq" || typeCode === "nat") && policy.existing?.typeCode === "mcq") {
    // Switching MCQ -> MSQ/NAT on edit must clear any stored MCQ penalty.
    negativeMarks = 0;
  }

  let difficulty: string | undefined;
  if (has("difficulty")) {
    if (
      typeof raw["difficulty"] !== "string" ||
      !["easy", "medium", "hard"].includes(raw["difficulty"])
    ) {
      details.push({
        field: "difficulty",
        code: "VALIDATION_INVALID_VALUE",
        message: '"difficulty" must be easy, medium or hard.',
      });
    } else {
      difficulty = raw["difficulty"];
    }
  } else if (mode === "create") {
    difficulty = "medium";
  }

  let gateYear: number | undefined;
  if (has("gate_year")) {
    const year = Number(raw["gate_year"]);
    if (
      typeof raw["gate_year"] === "boolean" ||
      !Number.isInteger(year) ||
      year < 1991 ||
      year > currentYearPlusOne()
    ) {
      details.push({
        field: "gate_year",
        code: "VALIDATION_OUT_OF_RANGE",
        message: `"gate_year" must be between 1991 and ${currentYearPlusOne()}.`,
      });
    } else {
      gateYear = year;
    }
  } else if (required("gate_year")) {
    details.push({
      field: "gate_year",
      code: "VALIDATION_REQUIRED",
      message: '"gate_year" is required.',
    });
  }

  let sourceId: string | null | undefined;
  if (has("source_id")) {
    if (raw["source_id"] === null || raw["source_id"] === "") sourceId = null;
    else if (typeof raw["source_id"] === "string" && ID_STRING_RE.test(raw["source_id"]))
      sourceId = raw["source_id"];
    else
      details.push({
        field: "source_id",
        code: "VALIDATION_INVALID_UUID",
        message: '"source_id" must be a non-empty identifier or null.',
      });
  } else if (mode === "create") {
    sourceId = null;
  }

  let questionNumber: number | null | undefined;
  if (has("question_number")) {
    if (raw["question_number"] === null) questionNumber = null;
    else {
      const qn = Number(raw["question_number"]);
      if (!Number.isInteger(qn) || qn < 1 || qn > 100000) {
        details.push({
          field: "question_number",
          code: "VALIDATION_INVALID_QUESTION_NUMBER",
          message: '"question_number" must be a positive integer.',
        });
      } else {
        questionNumber = qn;
      }
    }
  }

  if (details.length > 0) throw errors.validation(details);

  let parsedOptions: OptionWrite[] | undefined;
  if (has("options")) {
    if (!Array.isArray(raw["options"])) {
      throw errors.validation([
        {
          field: "options",
          code: "VALIDATION_INVALID_OPTIONS",
          message: '"options" must be an array.',
        },
      ]);
    }
    const arr = raw["options"] as unknown[];
    if (arr.length === 0) {
      // Empty array clears orphan options when writing a NAT question.
      if (effectiveType !== "nat") {
        throw errors.validation([
          {
            field: "options",
            code: "VALIDATION_INVALID_OPTIONS",
            message: "MCQ/MSQ requires at least 2 options.",
          },
        ]);
      }
      parsedOptions = [];
    } else {
      if (arr.length < 2 || arr.length > 8) {
        throw errors.validation([
          {
            field: "options",
            code: "VALIDATION_INVALID_OPTIONS",
            message: "Provide between 2 and 8 options.",
          },
        ]);
      }
      parsedOptions = arr.map((rawOpt, index) => {
        const option = (rawOpt ?? {}) as Record<string, unknown>;
        const optBody = typeof option["body"] === "string" ? option["body"].trim() : "";
        if (optBody.length < 1 || optBody.length > 2000) {
          throw errors.validation([
            {
              field: `options.${index}.body`,
              code: "VALIDATION_LENGTH",
              message: "Each option needs 1–2000 characters.",
            },
          ]);
        }
        if (
          option["is_correct"] !== undefined &&
          option["is_correct"] !== null &&
          typeof option["is_correct"] !== "boolean"
        ) {
          throw errors.validation([
            {
              field: `options.${index}.is_correct`,
              code: "VALIDATION_INVALID_BOOLEAN",
              message: '"is_correct" must be a boolean.',
            },
          ]);
        }
        const sortOrder =
          option["sort_order"] === undefined ? index + 1 : Number(option["sort_order"]);
        if (!Number.isInteger(sortOrder) || sortOrder < 0 || sortOrder > 100) {
          throw errors.validation([
            {
              field: `options.${index}.sort_order`,
              code: "VALIDATION_OUT_OF_RANGE",
              message: '"sort_order" must be an integer 0–100.',
            },
          ]);
        }
        return { body: optBody, isCorrect: option["is_correct"] === true, sortOrder };
      });
    }
  }

  let parsedNumericAnswers: NumericAnswerWrite[] | undefined;
  if (has("numeric_answers")) {
    if (!Array.isArray(raw["numeric_answers"])) {
      throw errors.validation([
        {
          field: "numeric_answers",
          code: "VALIDATION_NAT_KEY_REQUIRED",
          message: '"numeric_answers" must be an array.',
        },
      ]);
    }
    const arr = raw["numeric_answers"] as unknown[];
    if (arr.length === 0) {
      // Empty array clears orphan numeric keys when writing an MCQ/MSQ question.
      if (effectiveType === "nat" && !policy.allowKeylessDraft) {
        throw errors.validation([
          {
            field: "numeric_answers",
            code: "VALIDATION_NAT_KEY_REQUIRED",
            message: "NAT requires at least one accepted numeric value.",
          },
        ]);
      }
      parsedNumericAnswers = [];
    } else {
      if (arr.length > 10) {
        throw errors.validation([
          {
            field: "numeric_answers",
            code: "VALIDATION_OUT_OF_RANGE",
            message: "At most 10 accepted numeric keys.",
          },
        ]);
      }
      parsedNumericAnswers = arr.map((rawKey, index) => {
        const key = (rawKey ?? {}) as Record<string, unknown>;
        const parsedVal = parseNumericValueOrRange(key["numeric_value"]);
        const tolAbs =
          key["tolerance_abs"] === undefined ||
          key["tolerance_abs"] === null ||
          key["tolerance_abs"] === ""
            ? (parsedVal.toleranceAbs ?? 0)
            : Number(key["tolerance_abs"]);
        const tolRel =
          key["tolerance_rel"] === undefined ||
          key["tolerance_rel"] === null ||
          key["tolerance_rel"] === ""
            ? 0
            : Number(key["tolerance_rel"]);
        const precision =
          key["precision"] === undefined || key["precision"] === null
            ? null
            : Number(key["precision"]);
        const unit =
          key["unit"] === undefined || key["unit"] === null
            ? null
            : typeof key["unit"] === "string"
              ? key["unit"].trim() || null
              : undefined;

        if (!Number.isFinite(parsedVal.value) || Math.abs(parsedVal.value) > 1e12) {
          throw errors.validation([
            {
              field: `numeric_answers.${index}.numeric_value`,
              code: "VALIDATION_NAT_VALUE",
              message: "Each NAT key needs a finite numeric_value (or 'X to Y' range).",
            },
          ]);
        }
        if (!Number.isFinite(tolAbs) || tolAbs < 0 || tolAbs > 1e9) {
          throw errors.validation([
            {
              field: `numeric_answers.${index}.tolerance_abs`,
              code: "VALIDATION_NAT_TOLERANCE",
              message: '"tolerance_abs" must be a finite number >= 0.',
            },
          ]);
        }
        if (!Number.isFinite(tolRel) || tolRel < 0 || tolRel > 1) {
          throw errors.validation([
            {
              field: `numeric_answers.${index}.tolerance_rel`,
              code: "VALIDATION_NAT_TOLERANCE",
              message: '"tolerance_rel" must be between 0 and 1.',
            },
          ]);
        }
        if (
          precision !== null &&
          (!Number.isInteger(precision) || precision < 0 || precision > 8)
        ) {
          throw errors.validation([
            {
              field: `numeric_answers.${index}.precision`,
              code: "VALIDATION_OUT_OF_RANGE",
              message: '"precision" must be an integer 0–8.',
            },
          ]);
        }
        if (unit === undefined || (unit !== null && unit.length > 32)) {
          throw errors.validation([
            {
              field: `numeric_answers.${index}.unit`,
              code: "VALIDATION_INVALID_STRING",
              message: '"unit" must be null or a string up to 32 chars.',
            },
          ]);
        }
        return {
          numericValue: parsedVal.value,
          toleranceAbs: tolAbs,
          toleranceRel: tolRel,
          unit,
          precision,
        };
      });
    }
  }

  if (
    (effectiveType === "mcq" || effectiveType === "msq") &&
    parsedOptions &&
    parsedOptions.length > 0
  ) {
    const correctCount = parsedOptions.filter((option) => option.isCorrect).length;
    if (effectiveType === "mcq" && correctCount !== 1 && !policy.allowKeylessDraft) {
      throw errors.validation([
        {
          field: "options",
          code: "VALIDATION_MCQ_ONE_CORRECT",
          message: "MCQ requires exactly one correct option.",
        },
      ]);
    }
    if (effectiveType === "msq" && correctCount < 1 && !policy.allowKeylessDraft) {
      throw errors.validation([
        {
          field: "options",
          code: "VALIDATION_MSQ_ONE_CORRECT",
          message: "MSQ requires at least one correct option.",
        },
      ]);
    }
  }
  if (mode === "create" && !policy.allowKeylessDraft) {
    if (
      (effectiveType === "mcq" || effectiveType === "msq") &&
      (!parsedOptions || parsedOptions.length < 2)
    ) {
      throw errors.validation([
        {
          field: "options",
          code: "VALIDATION_INVALID_OPTIONS",
          message: "Provide at least 2 options.",
        },
      ]);
    }
    if (effectiveType === "nat" && (!parsedNumericAnswers || parsedNumericAnswers.length < 1)) {
      throw errors.validation([
        {
          field: "numeric_answers",
          code: "VALIDATION_NAT_KEY_REQUIRED",
          message: "NAT requires at least one accepted numeric value.",
        },
      ]);
    }
  }
  if (effectiveType === "nat" && !policy.allowKeylessDraft && parsedNumericAnswers?.length === 0) {
    throw errors.validation([
      {
        field: "numeric_answers",
        code: "VALIDATION_NAT_KEY_REQUIRED",
        message: "NAT requires at least one accepted numeric value.",
      },
    ]);
  }

  const patch: Partial<QuestionWriteInput> & { createRevision?: boolean } = {};
  if (typeCode !== undefined) patch.typeCode = typeCode;
  if (subjectId !== undefined) patch.subjectId = subjectId;
  if (topicId !== undefined) patch.topicId = topicId;
  if (body !== undefined) patch.body = body;
  if (explanation !== undefined) patch.explanation = explanation;
  if (marks !== undefined) patch.marks = marks;
  if (negativeMarks !== undefined) patch.negativeMarks = negativeMarks;
  if (difficulty !== undefined) patch.difficulty = difficulty;
  if (gateYear !== undefined) patch.gateYear = gateYear;
  if (sourceId !== undefined) patch.sourceId = sourceId;
  if (questionNumber !== undefined) patch.questionNumber = questionNumber ?? undefined;
  if (parsedOptions !== undefined) patch.options = parsedOptions;
  if (parsedNumericAnswers !== undefined) patch.numericAnswers = parsedNumericAnswers;
  if (createRevision !== undefined) patch.createRevision = createRevision;
  return patch;
}

async function assertActiveTaxonomy(subjectId: string, topicId?: string | null): Promise<void> {
  const subject = await findSubjectById(subjectId);
  if (!subject) {
    throw errors.validation([
      {
        field: "subject_id",
        code: "VALIDATION_UNKNOWN_SUBJECT",
        message: "Subject does not exist or is inactive.",
      },
    ]);
  }
  if (topicId) {
    const topic = await findTopicById(topicId);
    if (!topic || !topic.isActive || topic.subjectId !== subjectId) {
      throw errors.validation([
        {
          field: "topic_id",
          code: "VALIDATION_UNKNOWN_TOPIC",
          message: "Topic does not exist for this subject.",
        },
      ]);
    }
  }
}

async function assertNoDuplicateSource(
  gateYear: number | undefined,
  sourceId: string | null | undefined,
  questionNumber: number | null | undefined,
  excludeQuestionId?: string,
): Promise<void> {
  if (!sourceId || !questionNumber || !gateYear) return;
  const source = await findQuestionSourceById(sourceId);
  if (!source) {
    throw errors.validation([
      {
        field: "source_id",
        code: "VALIDATION_UNKNOWN_SOURCE",
        message: "Question source does not exist.",
      },
    ]);
  }
  const existing = await questionsRepo.findQuestionBySourceIdentity(
    gateYear,
    source.paperNumber,
    source.shift,
    questionNumber,
  );
  if (existing && existing.id !== excludeQuestionId) {
    throw errors.conflict(
      "CONFLICT_DUPLICATE_QUESTION",
      "A question with this GATE source identity already exists.",
    );
  }
}

export async function createQuestionValidated(actorId: string, rawBody: Record<string, unknown>) {
  const input = await validateQuestionInput(rawBody, "create");
  await assertActiveTaxonomy(input.subjectId, input.topicId);
  await assertNoDuplicateSource(input.gateYear, input.sourceId, input.questionNumber);

  const type = await ensureQuestionType(input.typeCode);
  const created = await questionsRepo.createQuestion(input, type.id, actorId);
  await writeAuditEntry({
    actorId,
    action: "question.create",
    entityType: "questions",
    entityId: created.id,
  });
  return created;
}

export async function updateQuestionValidated(
  actorId: string,
  id: string,
  rawBody: Record<string, unknown>,
) {
  const existing = await questionsRepo.findQuestionById(id);
  if (!existing) throw errors.notFound("QUESTION_NOT_FOUND", "Question not found.");
  if (existing.status === "archived") {
    throw errors.conflict("CONFLICT_STATE_INVALID", "Archived questions cannot be edited.");
  }

  const createRevision = rawBody["create_revision"] === true;
  if (existing.status === "published" && !createRevision) {
    throw errors.conflict(
      "CONFLICT_STATE_INVALID",
      "Published questions are immutable; pass create_revision: true to open a new draft revision.",
    );
  }
  if (createRevision && existing.status !== "published") {
    throw errors.validation([
      {
        field: "create_revision",
        code: "VALIDATION_STATE_INVALID",
        message: '"create_revision" applies only to published questions.',
      },
    ]);
  }

  const patch = await validateQuestionInput(rawBody, "edit", {
    existing: { typeCode: existing.questionType.code },
  });
  const subjectId = patch.subjectId ?? existing.subject.id;
  const topicId = patch.topicId !== undefined ? patch.topicId : (existing.topic?.id ?? null);
  await assertActiveTaxonomy(subjectId, topicId);
  await assertNoDuplicateSource(
    patch.gateYear ?? existing.gateYear,
    patch.sourceId !== undefined ? patch.sourceId : (existing.sourceId ?? null),
    patch.questionNumber ?? null,
    id,
  );

  const effectiveType = (patch.typeCode ?? existing.questionType.code) as string;
  // On type switch without an explicit collection, clear the orphaned collection
  // and validate the resulting answer shape so a published revision can never be unkeyed.
  if (patch.typeCode && patch.typeCode !== existing.questionType.code) {
    if (effectiveType === "nat" && patch.options === undefined) patch.options = [];
    if ((effectiveType === "mcq" || effectiveType === "msq") && patch.numericAnswers === undefined)
      patch.numericAnswers = [];
  }
  if (effectiveType === "mcq" || effectiveType === "msq") {
    const opts =
      patch.options ??
      existing.options.map((o, i) => ({
        body: o.body,
        isCorrect: o.isCorrect,
        sortOrder: o.sortOrder ?? i + 1,
      }));
    const correctCount = opts.filter((o) => o.isCorrect).length;
    if (opts.length < 2 || (effectiveType === "mcq" ? correctCount !== 1 : correctCount < 1)) {
      throw errors.validation([
        {
          field: "options",
          code: "VALIDATION_INVALID_OPTIONS",
          message: `Resulting ${effectiveType.toUpperCase()} question must have >=2 options and ${effectiveType === "mcq" ? "exactly one" : "at least one"} correct option.`,
        },
      ]);
    }
  } else if (effectiveType === "nat") {
    const keys =
      patch.numericAnswers ??
      existing.numericAnswers.map((k) => ({
        numericValue: Number(k.numericValue),
        toleranceAbs: k.toleranceAbs === null ? 0 : Number(k.toleranceAbs),
        toleranceRel: k.toleranceRel === null ? 0 : Number(k.toleranceRel),
        unit: k.unit,
        precision: k.precision,
      }));
    if (keys.length < 1) {
      throw errors.validation([
        {
          field: "numeric_answers",
          code: "VALIDATION_NAT_KEY_REQUIRED",
          message: "NAT requires at least one accepted numeric value.",
        },
      ]);
    }
  }

  const typeId = patch.typeCode ? (await ensureQuestionType(patch.typeCode)).id : undefined;
  await questionsRepo.updateQuestion(
    id,
    patch,
    typeId,
    createRevision ? { setStatus: "draft" } : undefined,
  );
  await writeAuditEntry({
    actorId,
    action: createRevision ? "question.create_revision" : "question.update",
    entityType: "questions",
    entityId: id,
    after: {
      ...(createRevision ? { status: "draft", basePublishedVersion: existing.version } : {}),
      fields: Object.keys(patch).filter((k) => k !== "createRevision"),
    },
  });
}

export async function publishQuestionValidated(actorId: string, id: string) {
  const question = await questionsRepo.findQuestionById(id);
  if (!question) throw errors.notFound("QUESTION_NOT_FOUND", "Question not found.");
  if (question.createdById === actorId) throw errors.authorCannotPublish(); // OD-07
  if (question.status !== "in_review" && question.status !== "draft") {
    throw errors.conflict(
      "CONFLICT_STATE_INVALID",
      `Cannot publish from status "${question.status}".`,
    );
  }

  // PHASE 12F.2-S — publish-time answer-key guard (Phase 12F.2-R §4.2). Keyless
  // PYQ drafts are now importable, but they must never reach students: practice
  // pools select only `published` questions, so unkeyed release is blocked here.
  // `findQuestionById` above already includes type code, option flags and keys.
  const typeCode = question.questionType.code;
  const correctCount = question.options.filter((option) => option.isCorrect).length;
  const finiteKeys = question.numericAnswers.filter((key) =>
    Number.isFinite(Number(key.numericValue)),
  ).length;
  const unkeyed =
    (typeCode === "mcq" && correctCount !== 1) ||
    (typeCode === "msq" && correctCount < 1) ||
    (typeCode === "nat" && finiteKeys < 1);
  if (unkeyed) {
    throw errors.validation([
      {
        field: typeCode === "nat" ? "numeric_answers" : "options",
        code: "VALIDATION_KEY_REQUIRED_ON_PUBLISH",
        message:
          "Answer key required before publishing (MCQ: exactly one correct option, MSQ: at least one correct option, NAT: at least one finite numeric value).",
      },
    ]);
  }

  // OD-03 (decided 2026-11-25, Backlog Item 1): GATE awards no negative
  // marks for MSQ or NAT. Block publishing a question whose stored
  // negative_marks is nonzero — defence in depth alongside the
  // validateQuestionInput check (an edit that omitted type_code bypasses it)
  // and the grader, which forces 0 for MSQ/NAT regardless of the snapshot.
  // Existing published snapshots are NOT rewritten here; see PROGRESS.md.
  const storedNegativeMarks =
    question.negativeMarks === null ? null : Number(question.negativeMarks);
  if (
    (typeCode === "msq" || typeCode === "nat") &&
    storedNegativeMarks !== null &&
    storedNegativeMarks !== 0
  ) {
    throw errors.validation([
      {
        field: "negative_marks",
        code: "VALIDATION_NEGATIVE_MARKS_NOT_ALLOWED",
        message:
          '"negative_marks" must be 0 for MSQ and NAT questions (GATE: no negative marking). Clear it before publishing.',
      },
    ]);
  }

  const result = await questionsRepo.publishQuestion(id, actorId, undefined);
  await writeAuditEntry({
    actorId,
    action: "question.publish",
    entityType: "questions",
    entityId: id,
    after: { version: result.newVersion, status: "published" },
  });
  return { id, version: result.newVersion, status: "published" };
}

export async function rejectQuestionValidated(actorId: string, id: string, reason: string) {
  const question = await questionsRepo.findQuestionById(id);
  if (!question) throw errors.notFound("QUESTION_NOT_FOUND", "Question not found.");
  if (question.createdById === actorId) throw errors.authorCannotPublish(); // OD-07
  if (question.status !== "in_review" && question.status !== "draft") {
    throw errors.conflict(
      "CONFLICT_STATE_INVALID",
      `Cannot reject from status "${question.status}".`,
    );
  }
  await questionsRepo.rejectQuestion(id, actorId);
  await writeAuditEntry({
    actorId,
    action: "question.reject",
    entityType: "questions",
    entityId: id,
    after: { status: "rejected", reason },
  });
  return { id, status: "rejected" };
}

export interface ImportReport {
  imported: number;
  failed: number;
  errors: Array<{ index: number; code: string; message: string }>;
}

/** Bulk import (Should scope, Phase 4 §4 partial-success contract): always 200 + report. */
export async function importQuestions(
  actorId: string,
  items: Array<Record<string, unknown>>,
): Promise<ImportReport> {
  if (items.length > 500) {
    throw errors.validation([
      {
        field: "items",
        code: "VALIDATION_OUT_OF_RANGE",
        message: "At most 500 items per import batch.",
      },
    ]);
  }
  const report: ImportReport = { imported: 0, failed: 0, errors: [] };
  const valid: Array<{ input: QuestionWriteInput; typeId: string }> = [];
  const seenIdentities = new Set<string>();

  for (let index = 0; index < items.length; index += 1) {
    try {
      const input = await validateQuestionInput(items[index], "create", {
        allowKeylessDraft: true,
      });
      await assertActiveTaxonomy(input.subjectId, input.topicId);
      if (input.sourceId && input.questionNumber !== undefined && input.questionNumber !== null) {
        await assertNoDuplicateSource(input.gateYear, input.sourceId, input.questionNumber);
        const identityKey = `${input.gateYear}:${input.sourceId}:${input.questionNumber}`;
        if (seenIdentities.has(identityKey)) {
          throw errors.conflict(
            "CONFLICT_DUPLICATE_QUESTION",
            "Duplicate GATE source identity within the same import batch.",
          );
        }
        seenIdentities.add(identityKey);
      }
      valid.push({ input, typeId: (await ensureQuestionType(input.typeCode)).id });
    } catch (error) {
      report.failed += 1;
      report.errors.push({
        index,
        code: error instanceof AppError ? error.code : "VALIDATION_ERROR",
        message:
          error instanceof AppError && error.details.length > 0
            ? error.details.map((d) => `${d.field}: ${d.message}`).join("; ")
            : error instanceof Error
              ? error.message
              : "Invalid item.",
      });
    }
  }

  const created = await questionsRepo.bulkCreateQuestions(
    valid.map((item) => ({ ...item, createdById: actorId })),
  );
  report.imported = created.length;
  await writeAuditEntry({
    actorId,
    action: "question.import",
    entityType: "questions",
    entityId: `batch:${Date.now()}`,
    after: { imported: report.imported, failed: report.failed },
  });
  return report;
}
