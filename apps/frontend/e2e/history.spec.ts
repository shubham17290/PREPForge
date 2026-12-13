// T24.2 — History E2E: owner-scoped paginated list, filters, Resume/View result links
// @ts-nocheck
import { test, expect } from "@playwright/test";
import { fillNewPassword } from "./helpers";

const RUN = Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 5);
const PREFIX = `[T24-HIST-${RUN}]`;
const SUBJECT_CODE = `t24_hist_${RUN}`.toLowerCase();
const SUBJECT_NAME = `T24 Hist ${RUN}`;
const TOPIC_NAME = `T24 Topic ${RUN}`;
const QUESTION_BODY = `${PREFIX} MCQ history test — which is correct?`;
const EXPLANATION = `${PREFIX} History explanation.`;

let testSubjectId = "";
let testTopicId = "";
let testQuestionId = "";
let testCreatorId = "";

// Seed isolated subject/topic/question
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
      email: `t24-creator-${RUN}@test.local`,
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
      marks: 2,
      negativeMarks: null,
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
    data: { questionId: testQuestionId, body: `${PREFIX} Wrong1`, isCorrect: false, sortOrder: 1 },
  });
  await prisma.questionOption.create({
    data: { questionId: testQuestionId, body: `${PREFIX} Wrong2`, isCorrect: false, sortOrder: 2 },
  });

  const snapshot = {
    question_id: testQuestionId,
    type_code: "mcq",
    body: q.body,
    explanation: q.explanation,
    marks: 2,
    negative_marks: null,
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
        body: `${PREFIX} Wrong1`,
        is_correct: false,
      },
      {
        id: (
          await prisma.questionOption.findFirstOrThrow({
            where: { questionId: testQuestionId, sortOrder: 2 },
          })
        ).id,
        body: `${PREFIX} Wrong2`,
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
      reason: "T24.2 history seed",
    },
  });

  await prisma.$disconnect();
});

test.afterAll(async () => {
  const { createTestPrismaClient } = await import("../../backend/src/__tests__/helpers/test-db");
  const prisma = createTestPrismaClient();
  try {
    const e2eEmails = `hist-${RUN}`;
    const creatorEmail = `t24-creator-${RUN}@test.local`;
    const e2eUsers = await prisma.user
      .findMany({ where: { email: { contains: e2eEmails } }, select: { id: true } })
      .catch(() => []);
    const e2eUserIds = (e2eUsers as Array<{ id: string }>).map((u) => u.id);
    const allUserIds = [...e2eUserIds, testCreatorId].filter(Boolean);
    for (const uid of allUserIds) {
      await prisma.attempt.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.practiceSession.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.bookmark.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.session.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.auditLog.deleteMany({ where: { actorId: uid } }).catch(() => {});
    }
    await prisma.user.deleteMany({ where: { email: { contains: e2eEmails } } }).catch(() => {});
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
    // Creator last: question/version createdBy FKs are onDelete: Restrict.
    await prisma.user.deleteMany({ where: { email: creatorEmail } }).catch(() => {});
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
});

async function registerUser(page, email, password, fullName) {
  await page.goto("/register");
  await expect(page.getByRole("heading", { name: "Create your free account" })).toBeVisible();
  await page.getByRole("textbox", { name: "Full name", exact: true }).fill(fullName);
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await fillNewPassword(page, password);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
}

async function createSessionViaUI(page, topicName) {
  await page.goto("/practice");
  await expect(page.getByRole("heading", { name: "Start a practice session" })).toBeVisible({
    timeout: 10000,
  });
  await page.getByRole("button", { name: /Topic focus/ }).click();
  await expect(page.getByRole("combobox", { name: "Subject", exact: true })).toBeVisible({
    timeout: 10000,
  });
  await page.getByRole("combobox", { name: "Subject", exact: true }).selectOption(testSubjectId);
  await expect(page.getByRole("button", { name: topicName })).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: topicName }).click();
  await page.getByRole("button", { name: "5", exact: true }).click();
  const createPromise = page.waitForResponse(
    (resp) => resp.url().includes("/practice-sessions") && resp.request().method() === "POST",
    { timeout: 10000 },
  );
  await page.getByRole("button", { name: /Start practice/ }).click();
  const resp = await createPromise;
  const body = await resp.json();
  return body.data.id as string;
}

// Helper to complete a session (answer + finish)
async function completeCurrentSession(page, correctBody) {
  await expect(page).toHaveURL(/\/practice\//, { timeout: 15000 });
  await expect(page.getByText("Question 1 of 1")).toBeVisible({ timeout: 15000 });
  await page.getByRole("radio", { name: correctBody }).click();
  const attemptPromise = page.waitForResponse(
    (resp) => resp.url().includes("/attempts") && resp.request().method() === "POST",
    { timeout: 10000 },
  );
  await page.getByRole("button", { name: /Save answer/ }).click();
  await attemptPromise;
  await page.getByRole("button", { name: /Finish/ }).click();
  await expect(page.getByRole("dialog")).toBeVisible({ timeout: 5000 });
  await page.getByRole("button", { name: /Submit & view result/ }).click();
  await expect(page).toHaveURL(/\/results\//, { timeout: 15000 });
}

test("History: login → create 2 sessions → both visible with correct labels", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `hist-${RUN}-a@test.local`;
  const password = `T24test123${RUN}`;
  const fullName = `T24 Hist A ${RUN}`;

  // intercept to rewrite count 5->1 for single-question fixture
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

  await registerUser(page, email, password, fullName);

  // Create and complete first session
  const sess1 = await createSessionViaUI(page, TOPIC_NAME);
  await completeCurrentSession(page, `${PREFIX} Correct`);

  // Create second session (leave in_progress)
  await page.goto("/practice");
  const sess2 = await createSessionViaUI(page, TOPIC_NAME);
  await expect(page).toHaveURL(/\/practice\//, { timeout: 15000 });
  // do not complete, just go to history
  await page.goto("/history");
  await expect(page.getByRole("heading", { name: "Practice history" })).toBeVisible({
    timeout: 10000,
  });
  const items = page.getByTestId("history-item");
  await expect(items).toHaveCount(2, { timeout: 10000 });
  await expect(page.getByText("Completed").first()).toBeVisible();
  await expect(page.getByText("In Progress").first()).toBeVisible();
  // verify both session ids appear via resume/view links
  await expect(page.locator(`[data-testid="view-result-${sess1}"]`)).toBeVisible();
  await expect(page.locator(`[data-testid="resume-${sess2}"]`)).toBeVisible();
});

test("History: filter by status Completed → only completed shown", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `hist-${RUN}-b@test.local`;
  const password = `T24test123${RUN}`;
  const fullName = `T24 Hist B ${RUN}`;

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

  await registerUser(page, email, password, fullName);
  const sessCompleted = await createSessionViaUI(page, TOPIC_NAME);
  await completeCurrentSession(page, `${PREFIX} Correct`);
  await page.goto("/practice");
  await createSessionViaUI(page, TOPIC_NAME);
  await expect(page).toHaveURL(/\/practice\//, { timeout: 10000 });

  await page.goto("/history");
  await expect(page.getByTestId("history-item")).toHaveCount(2, { timeout: 10000 });
  await page.getByTestId("filter-status-completed").click();
  await expect(page.getByTestId("history-item")).toHaveCount(1, { timeout: 10000 });
  await expect(page.getByTestId("history-item").getByText("Completed")).toBeVisible();
  await expect(page.getByTestId("history-item").getByText("In Progress")).not.toBeVisible();
});

test("History: in_progress card → Resume navigates to /practice/{id}", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `hist-${RUN}-c@test.local`;
  const password = `T24test123${RUN}`;
  const fullName = `T24 Hist C ${RUN}`;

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

  await registerUser(page, email, password, fullName);
  await page.goto("/practice");
  const inProgId = await createSessionViaUI(page, TOPIC_NAME);
  await expect(page).toHaveURL(/\/practice\//, { timeout: 10000 });
  await page.goto("/history");
  await expect(page.getByTestId("history-item")).toHaveCount(1, { timeout: 10000 });
  await page.locator(`[data-testid="resume-${inProgId}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/practice/${inProgId}`), { timeout: 10000 });
});

test("History: completed card → View result navigates to /results/{id}", async ({ page }) => {
  test.setTimeout(120_000);
  const email = `hist-${RUN}-d@test.local`;
  const password = `T24test123${RUN}`;
  const fullName = `T24 Hist D ${RUN}`;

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

  await registerUser(page, email, password, fullName);
  const compId = await createSessionViaUI(page, TOPIC_NAME);
  await completeCurrentSession(page, `${PREFIX} Correct`);
  await page.goto("/history");
  await expect(page.getByTestId("history-item")).toHaveCount(1, { timeout: 10000 });
  await page.locator(`[data-testid="view-result-${compId}"]`).click();
  await expect(page).toHaveURL(new RegExp(`/results/${compId}`), { timeout: 10000 });
});
