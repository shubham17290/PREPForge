// T24.3 — Analytics E2E: difficulty, types, trend + NAV + empty state
// @ts-nocheck
import { test, expect } from "@playwright/test";
import { fillNewPassword } from "./helpers";

const RUN = Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 5);
const PREFIX = `[T24-ANA-${RUN}]`;
const SUBJECT_CODE = `t24_ana_${RUN}`.toLowerCase();
const SUBJECT_NAME = `T24 Ana ${RUN}`;
const TOPIC_NAME = `T24 Topic ${RUN}`;
const QUESTION_BODY = `${PREFIX} Analytics MCQ — which is correct?`;
const EXPLANATION = `${PREFIX} Analytics explanation.`;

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
      name: "MCQ",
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
      email: `t24-ana-creator-${RUN}@test.local`,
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
      reason: "T24.3 analytics seed",
    },
  });

  await prisma.$disconnect();
});

test.afterAll(async () => {
  const { createTestPrismaClient } = await import("../../backend/src/__tests__/helpers/test-db");
  const prisma = createTestPrismaClient();
  try {
    const e2eEmails = `ana-${RUN}`;
    const creatorEmail = `t24-ana-creator-${RUN}`;
    const e2eUsers = await prisma.user
      .findMany({ where: { email: { contains: e2eEmails } }, select: { id: true } })
      .catch(() => []);
    const e2eUserIds = (e2eUsers as Array<{ id: string }>).map((u) => u.id);
    const allUserIds = [...e2eUserIds, testCreatorId].filter(Boolean);
    for (const uid of allUserIds) {
      await prisma.attempt.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.practiceSession.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.session.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.auditLog.deleteMany({ where: { actorId: uid } }).catch(() => {});
    }
    await prisma.user.deleteMany({ where: { email: { contains: e2eEmails } } }).catch(() => {});
    await prisma.user.deleteMany({ where: { email: creatorEmail } }).catch(() => {});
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

test("18. Analytics: login → complete 1 session → /analytics all sections render", async ({
  page,
}) => {
  test.setTimeout(120_000);
  const email = `ana-${RUN}-18@test.local`;
  const password = `T24test123${RUN}`;
  const fullName = `T24 Ana 18 ${RUN}`;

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

  // Create and complete one session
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
  await page.getByRole("radio", { name: `${PREFIX} Correct` }).click();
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

  // Visit analytics
  await page.goto("/analytics");
  await expect(page.getByRole("heading", { name: "Performance" })).toBeVisible({ timeout: 10000 });
  // 4 stat cards
  await expect(page.getByText("Overall accuracy").first()).toBeVisible();
  await expect(page.getByText("Total attempts")).toBeVisible();
  await expect(page.getByText("Avg time / Q")).toBeVisible();
  await expect(page.getByText("Streak")).toBeVisible();
  // Subject and topic
  await expect(page.getByText("Subject-wise accuracy")).toBeVisible();
  await expect(page.getByText(/Topic-wise accuracy/)).toBeVisible();
  // New T24.3 sections
  await expect(page.getByText("Accuracy by difficulty")).toBeVisible({ timeout: 10000 });
  await expect(page.getByText("Accuracy by question type")).toBeVisible();
  await expect(page.getByText("Accuracy trend (last 12 weeks)")).toBeVisible();
  // Weak topics
  await expect(page.getByText("Weak topics & recommendations")).toBeVisible();
});

test("19. Analytics empty state: fresh user shows placeholders, no crash", async ({ page }) => {
  test.setTimeout(60_000);
  const email = `ana-${RUN}-19@test.local`;
  const password = `T24test123${RUN}`;
  await registerUser(page, email, password, `T24 Ana 19 ${RUN}`);
  await page.goto("/analytics");
  await expect(page.getByRole("heading", { name: "Performance" })).toBeVisible({ timeout: 10000 });
  // Should show "No data yet." at least twice (subjects/topics)
  await expect(page.getByText("No data yet.").first()).toBeVisible({ timeout: 10000 });
  // Trend empty
  await expect(page.getByText("No trend data yet.")).toBeVisible();
  // No crash — page still has stat cards
  await expect(page.getByText("Overall accuracy").first()).toBeVisible();
});

test("20. NAV: Analytics link visible, click navigates to /analytics", async ({ page }) => {
  test.setTimeout(60_000);
  const email = `ana-${RUN}-20@test.local`;
  const password = `T24test123${RUN}`;
  await registerUser(page, email, password, `T24 Ana 20 ${RUN}`);
  await page.goto("/dashboard");
  const navLink = page.getByRole("link", { name: "Analytics" }).first();
  await expect(navLink).toBeVisible({ timeout: 10000 });
  await navLink.click();
  await expect(page).toHaveURL(/\/analytics/, { timeout: 10000 });
  await expect(page.getByRole("heading", { name: "Performance" })).toBeVisible();
});
