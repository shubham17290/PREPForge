// T24.4 — Notes E2E: empty, create/edit/delete, NAV
import { test, expect } from "@playwright/test";
import { fillNewPassword } from "./helpers";

const RUN = Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 5);
const PREFIX = `[T24-NOTE-${RUN}]`;
const SUBJECT_CODE = `t24_note_${RUN}`.toLowerCase();
const SUBJECT_NAME = `T24 Note ${RUN}`;
const TOPIC_NAME = `T24 Topic ${RUN}`;
const QUESTION_BODY = `${PREFIX} MCQ notes test — what is 2+2?`;
const EXPLANATION = `${PREFIX} Notes explanation.`;

let testSubjectId = "";
let testTopicId = "";
let testQuestionId = "";
let testCreatorId = "";

test.beforeAll(async () => {
  const { createTestPrismaClient, getTestDatabaseUrl } =
    await import("../../backend/src/__tests__/helpers/test-db");
  getTestDatabaseUrl();
  const prisma = createTestPrismaClient();

  await prisma.practiceMode.upsert({
    where: { code: "topic" },
    update: {},
    create: { code: "topic", name: "Topic" },
  });
  const qtype = await prisma.questionType.upsert({
    where: { code: "mcq" },
    update: {},
    create: {
      code: "mcq",
      name: "Multiple Choice (Single Correct)",
      hasOptions: true,
      hasNumeric: false,
      supportsMultiple: false,
    },
  });

  const subject = await prisma.subject.create({
    data: { code: SUBJECT_CODE, name: SUBJECT_NAME, sortOrder: 999 },
  });
  testSubjectId = subject.id;
  const topic = await prisma.topic.create({
    data: { subjectId: testSubjectId, name: TOPIC_NAME, sortOrder: 999 },
  });
  testTopicId = topic.id;

  const { hashPassword } = await import("../../backend/src/core/utils/crypto");
  const role = await prisma.role.upsert({
    where: { code: "student" },
    update: {},
    create: { code: "student", name: "Student" },
  });
  const creator = await prisma.user.create({
    data: {
      email: `t24-note-creator-${RUN}@test.local`,
      passwordHash: await hashPassword("T24Creator123"),
      fullName: `T24 Creator ${RUN}`,
      roleId: role.id,
      status: "active",
    },
  });
  testCreatorId = creator.id;

  const q = await prisma.question.create({
    data: {
      questionTypeId: qtype.id,
      subjectId: testSubjectId,
      topicId: testTopicId,
      body: QUESTION_BODY,
      explanation: EXPLANATION,
      marks: 1,
      difficulty: "easy",
      status: "published",
      version: 1,
      gateYear: 2099,
      createdById: testCreatorId,
      reviewedById: testCreatorId,
    },
  });
  testQuestionId = q.id;

  const optCorrect = await prisma.questionOption.create({
    data: { questionId: testQuestionId, body: `${PREFIX} Correct`, isCorrect: true, sortOrder: 0 },
  });
  await prisma.questionOption.create({
    data: { questionId: testQuestionId, body: `${PREFIX} Wrong`, isCorrect: false, sortOrder: 1 },
  });

  const snapshot = {
    question_id: testQuestionId,
    type_code: "mcq",
    body: q.body,
    explanation: q.explanation,
    marks: 1,
    difficulty: "easy",
    gate_year: 2099,
    subject_id: testSubjectId,
    topic_id: testTopicId,
    options: [
      { id: optCorrect.id, body: `${PREFIX} Correct`, is_correct: true },
      {
        id: (
          await prisma.questionOption.findFirstOrThrow({
            where: { questionId: testQuestionId, sortOrder: 1 },
          })
        ).id,
        body: `${PREFIX} Wrong`,
        is_correct: false,
      },
    ],
    numeric_answers: [],
  };

  await prisma.questionVersion.create({
    data: {
      questionId: testQuestionId,
      version: 1,
      snapshot: snapshot as any,
      createdById: testCreatorId,
      reason: "T24.4 notes seed",
    },
  });

  await prisma.$disconnect();
});

test.afterAll(async () => {
  const { createTestPrismaClient } = await import("../../backend/src/__tests__/helpers/test-db");
  const prisma = createTestPrismaClient();
  try {
    const e2eEmails = `note-${RUN}`;
    const creatorEmail = `t24-note-creator-${RUN}`;
    const e2eUsers = await prisma.user
      .findMany({ where: { email: { contains: e2eEmails } }, select: { id: true } })
      .catch(() => []);
    const e2eUserIds = (e2eUsers as Array<{ id: string }>).map((u) => u.id);
    const allUserIds = [...e2eUserIds, testCreatorId].filter(Boolean);
    for (const uid of allUserIds) {
      await prisma.note.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.attempt.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.practiceSession.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.bookmark.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.session.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.auditLog.deleteMany({ where: { actorId: uid } }).catch(() => {});
    }
    // Delete authored questions BEFORE users (questions.created_by is ON DELETE RESTRICT).
    if (testQuestionId) {
      await prisma.questionVersion
        .deleteMany({ where: { questionId: testQuestionId } })
        .catch(() => {});
      await prisma.questionOption
        .deleteMany({ where: { questionId: testQuestionId } })
        .catch(() => {});
      await prisma.question.deleteMany({ where: { id: testQuestionId } }).catch(() => {});
    }
    if (testTopicId) await prisma.topic.deleteMany({ where: { id: testTopicId } }).catch(() => {});
    if (testSubjectId)
      await prisma.subject.deleteMany({ where: { id: testSubjectId } }).catch(() => {});
    await prisma.user.deleteMany({ where: { email: { contains: e2eEmails } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { email: creatorEmail } }).catch(() => {});
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
});

async function registerUser(
  page: import("@playwright/test").Page,
  email: string,
  password: string,
  fullName: string,
) {
  await page.goto("/register");
  await expect(page.getByRole("heading", { name: "Create your free account" })).toBeVisible();
  await page.getByRole("textbox", { name: "Full name", exact: true }).fill(fullName);
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await fillNewPassword(page, password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
}

test("26. Notes: fresh user → /notes empty state", async ({ page }) => {
  test.setTimeout(60_000);
  const email = `note-${RUN}-26@test.local`;
  const password = `T24test123${RUN}`;
  await registerUser(page, email, password, `T24 Note 26 ${RUN}`);
  await page.goto("/notes");
  await expect(page.getByRole("heading", { name: "Notes" })).toBeVisible({ timeout: 10000 });
  await expect(page.getByText("No notes yet — add one while practicing.")).toBeVisible({
    timeout: 10000,
  });
  await expect(page.getByRole("button", { name: "Start practice" })).toBeVisible();
});

test("27-29. Notes: create via question detail → list → edit → delete", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `note-${RUN}-27@test.local`;
  const password = `T24test123${RUN}`;
  await registerUser(page, email, password, `T24 Note 27 ${RUN}`);

  const noteBody1 = `${PREFIX} first note body`;
  const noteBody2 = `${PREFIX} edited note body`;

  // Create via question-detail page
  await page.goto(`/questions/${testQuestionId}`);
  await expect(page.getByRole("heading", { name: "Question preview" })).toBeVisible({
    timeout: 10000,
  });
  // Wait for note section
  await expect(page.getByText("Your note")).toBeVisible({ timeout: 10000 });
  const editor = page.getByTestId("note-editor");
  await expect(editor).toBeVisible({ timeout: 10000 });
  await editor.fill(noteBody1);
  const savePromise = page.waitForResponse(
    (resp) => resp.url().includes("/notes") && resp.request().method() === "POST",
    { timeout: 10000 },
  );
  await page.getByTestId("note-save-button").click();
  await savePromise;
  await expect(page.getByTestId("note-body")).toContainText(noteBody1, { timeout: 10000 });

  // Verify list shows it
  await page.goto("/notes");
  await expect(page.getByRole("heading", { name: "Notes" })).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(noteBody1)).toBeVisible({ timeout: 10000 });

  // Edit via /notes page modal
  await page.getByRole("button", { name: "Edit" }).first().click();
  await expect(page.getByTestId("note-editor")).toBeVisible({ timeout: 10000 });
  const editField = page.getByTestId("note-editor");
  await editField.fill(noteBody2);
  const patchPromise = page.waitForResponse(
    (resp) => resp.url().includes("/notes/") && resp.request().method() === "PATCH",
    { timeout: 10000 },
  );
  await page.getByTestId("note-save-button").click();
  await patchPromise;
  await expect(page.getByText(noteBody2)).toBeVisible({ timeout: 10000 });
  await expect(page.getByText(noteBody1)).not.toBeVisible();

  // Delete
  await page.getByRole("button", { name: "Edit" }).first().click();
  await expect(page.getByTestId("note-editor")).toBeVisible({ timeout: 10000 });
  const deletePromise = page.waitForResponse(
    (resp) => resp.url().includes("/notes/") && resp.request().method() === "DELETE",
    { timeout: 10000 },
  );
  await page.getByRole("button", { name: "Delete" }).click();
  await deletePromise;
  await expect(page.getByText(noteBody2)).not.toBeVisible({ timeout: 10000 });
  await expect(page.getByText("No notes yet — add one while practicing.")).toBeVisible({
    timeout: 10000,
  });
});

test("30. NAV: Notes link visible, click navigates to /notes", async ({ page }) => {
  test.setTimeout(60_000);
  const email = `note-${RUN}-30@test.local`;
  const password = `T24test123${RUN}`;
  await registerUser(page, email, password, `T24 Note 30 ${RUN}`);
  await page.goto("/dashboard");
  const navLink = page.getByRole("link", { name: "Notes" }).first();
  await expect(navLink).toBeVisible({ timeout: 10000 });
  await navLink.click();
  await expect(page).toHaveURL(/\/notes/, { timeout: 10000 });
  await expect(page.getByRole("heading", { name: "Notes" })).toBeVisible();
});

test("Practice inline note affordance: add note during session", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `note-${RUN}-inline@test.local`;
  const password = `T24test123${RUN}`;
  await registerUser(page, email, password, `T24 Note Inline ${RUN}`);

  await page.route("**/practice-sessions", async (route) => {
    const req = route.request();
    if (
      req.method() === "POST" &&
      req.url().includes("/practice-sessions") &&
      !/\/practice-sessions\//.test(req.url())
    ) {
      try {
        const postData = req.postDataJSON() as Record<string, unknown> | null;
        if (postData && typeof postData["question_count"] === "number") {
          (postData as Record<string, unknown>)["question_count"] = 1;
          await route.continue({ postData: JSON.stringify(postData) });
          return;
        }
      } catch {}
    }
    await route.continue();
  });

  const inlineBody = `${PREFIX} inline note`;
  await page.goto("/practice");
  await expect(page.getByRole("heading", { name: "Start a practice session" })).toBeVisible({
    timeout: 10000,
  });
  await page.getByRole("button", { name: /Topic focus/ }).click();
  await expect(page.getByRole("combobox", { name: "Subject", exact: true })).toBeVisible({
    timeout: 10000,
  });
  await page.getByRole("combobox", { name: "Subject", exact: true }).selectOption(testSubjectId);
  await expect(page.getByRole("button", { name: TOPIC_NAME })).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: TOPIC_NAME }).click();
  await page.getByRole("button", { name: "5", exact: true }).click();
  const createPromise = page.waitForResponse(
    (resp) => resp.url().includes("/practice-sessions") && resp.request().method() === "POST",
    { timeout: 10000 },
  );
  await page.getByRole("button", { name: /Start practice/ }).click();
  await createPromise;
  await expect(page).toHaveURL(/\/practice\//, { timeout: 15000 });
  await expect(page.getByText("Question 1 of 1")).toBeVisible({ timeout: 15000 });

  // Click note button (📄 when empty → 📝 when exists)
  const noteBtn = page.getByTestId("note-button");
  await expect(noteBtn).toBeVisible({ timeout: 10000 });
  await noteBtn.click();
  await expect(page.getByTestId("note-editor")).toBeVisible({ timeout: 10000 });
  await page.getByTestId("note-editor").fill(inlineBody);
  const savePromise = page.waitForResponse(
    (resp) => resp.url().includes("/notes") && resp.request().method() === "POST",
    { timeout: 10000 },
  );
  await page.getByTestId("note-save-button").click();
  await savePromise;
  // modal should close, note button switches to filled/edit state
  await expect(page.getByTestId("note-editor")).not.toBeVisible({ timeout: 10000 });
  await expect(noteBtn).toHaveAttribute("aria-pressed", "true");
  await expect(noteBtn).toHaveAttribute("aria-label", "Edit note");

  // Verify via /notes page
  await page.goto("/notes");
  await expect(page.getByText(inlineBody)).toBeVisible({ timeout: 10000 });
});
