// T24.4 — Notes API (D1-D5; bookmarks pattern).
import { Router } from "express";
import { requireAuth } from "../../core/middleware/auth";
import { errors } from "../../core/errors";
import * as noteService from "../../core/services/note.service";
import { asyncHandler, ok, pageParams, paginationMeta } from "../../core/utils/http";
import { Validator, isUuid } from "../../core/validation/schema";

export const notesRouter = Router();

// eslint-disable-next-line no-control-regex
const CONTROL_CHAR_RE = /[\x00-\x08\x0B\x0C\x0E-\x1F\x7F]/;

function rejectControlChars(body: string): void {
  if (CONTROL_CHAR_RE.test(body)) {
    throw errors.validation([
      {
        field: "body",
        code: "VALIDATION_INVALID_BODY",
        message: "Body contains invalid characters.",
      },
    ]);
  }
}

function toDto(note: {
  id: string;
  questionId: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  question?: unknown;
}) {
  return {
    id: note.id,
    question_id: note.questionId,
    body: note.body,
    created_at: note.createdAt.toISOString(),
    updated_at: note.updatedAt.toISOString(),
    ...(note.question ? { question: (note as unknown as { question: unknown }).question } : {}),
  };
}

function toListDto(note: {
  id: string;
  questionId: string;
  body: string;
  createdAt: Date;
  updatedAt: Date;
  question: {
    id: string;
    body: string;
    difficulty: string;
    gateYear: number;
    subject: { id: string; code: string; name: string };
    topic: { id: string; name: string } | null;
  };
}) {
  return {
    id: note.id,
    question_id: note.questionId,
    body: note.body,
    created_at: note.createdAt.toISOString(),
    updated_at: note.updatedAt.toISOString(),
    question: {
      id: note.question.id,
      body: note.question.body,
      difficulty: note.question.difficulty,
      gate_year: note.question.gateYear,
      subject: note.question.subject,
      topic: note.question.topic,
    },
  };
}

// POST / — create note
notesRouter.post(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const v = new Validator(req.body);
    v.strictKeys(["question_id", "body"]);
    const questionId = v.uuid("question_id", { required: true });
    const body = v.string("body", { required: true, min: 1, max: 1000 });
    v.finish();
    if (body !== undefined) rejectControlChars(body);

    const note = await noteService.createNote(req.principal?.id as string, {
      questionId: questionId as string,
      body: body as string,
    });
    ok(res, 201, {
      id: note.id,
      question_id: note.questionId,
      body: note.body,
      created_at: note.createdAt.toISOString(),
      updated_at: note.updatedAt.toISOString(),
    });
  }),
);

// GET / — list own notes paginated
notesRouter.get(
  "/",
  requireAuth,
  asyncHandler(async (req, res) => {
    const v = new Validator(req.query);
    v.strictKeys(["page", "page_size", "question_id", "question_ids"]);
    const questionId = v.uuid("question_id");
    const questionIds = v.uuidList("question_ids", { maxItems: 100 });
    if (questionId && questionIds) {
      throw errors.validation([
        {
          field: "question_ids",
          code: "VALIDATION_CONFLICTING_FILTERS",
          message: "Pass either question_id or question_ids, not both.",
        },
      ]);
    }
    v.finish();
    const query = pageParams(req.query["page"], req.query["page_size"]);

    const { items, total } = await noteService.listNotes(
      req.principal?.id as string,
      query.page,
      query.pageSize,
      questionIds ? { questionIds } : questionId ? { questionId } : {},
    );
    ok(res, 200, {
      items: items.map((n) => toListDto(n as unknown as Parameters<typeof toListDto>[0])),
      meta: paginationMeta(query, total),
    });
  }),
);

// GET /:id — read one (404 for missing or not-owned per D2)
notesRouter.get(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = req.params["id"];
    if (!id || !isUuid(id)) throw errors.notFound("RESOURCE_NOT_FOUND", "Note not found.");

    const note = await noteService.getNote(id, req.principal?.id as string);
    ok(res, 200, toDto(note as unknown as Parameters<typeof toDto>[0]));
  }),
);

// PATCH /:id — edit
notesRouter.patch(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = req.params["id"];
    if (!id || !isUuid(id)) throw errors.notFound("RESOURCE_NOT_FOUND", "Note not found.");

    const v = new Validator(req.body);
    v.strictKeys(["body"]);
    const body = v.string("body", { required: true, min: 1, max: 1000 });
    v.finish();
    if (body !== undefined) rejectControlChars(body);

    const updated = await noteService.updateNote(id, req.principal?.id as string, body as string);
    ok(res, 200, toDto(updated as unknown as Parameters<typeof toDto>[0]));
  }),
);

// DELETE /:id — delete (204)
notesRouter.delete(
  "/:id",
  requireAuth,
  asyncHandler(async (req, res) => {
    const id = req.params["id"];
    if (!id || !isUuid(id)) throw errors.notFound("RESOURCE_NOT_FOUND", "Note not found.");

    await noteService.deleteNote(id, req.principal?.id as string);
    res.status(204).send();
  }),
);
