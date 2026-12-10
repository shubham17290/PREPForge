// Smoothness & logic regression E2E:
// - SSR auth bootstrap (no browser /auth/me waterfall on cold load)
// - Shared dashboard summary request across Topbar + Dashboard + cached back-nav
// - Live exam DOM stability across timer ticks + focus retention on save
// - Mid-flight answer edit race (latest selection must never be lost)
import { test, expect, type Page } from "@playwright/test";
import { fillNewPassword } from "./helpers";

const RUN = Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 5);
const PREFIX = `[SMOOTH-${RUN}]`;
const SUBJECT_CODE = `smooth_${RUN}`.toLowerCase();
const SUBJECT_NAME = `Smooth ${RUN}`;
const TOPIC_NAME = `Topic ${SUBJECT_NAME}`;

const ids = {
  subject: "",
  topic: "",
  creator: "",
  q1: "",
  q2: "",
  q3: "",
  correctOption: "",
  wrongOption: "",
};

test.beforeAll(async () => {
  const { createTestPrismaClient, getTestDatabaseUrl } =
    await import("../../backend/src/__tests__/helpers/test-db");
  getTestDatabaseUrl();
  const prisma = createTestPrismaClient();
  const { hashPassword } = await import("../../backend/src/core/utils/crypto");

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
  const role = await prisma.role.upsert({
    where: { code: "student" },
    update: {},
    create: { code: "student", name: "Student" },
  });
  const creator = await prisma.user.create({
    data: {
      email: `smooth-creator-${RUN}@test.local`,
      passwordHash: await hashPassword("SmoothCreator123"),
      fullName: `Smooth Creator ${RUN}`,
      roleId: role.id,
      status: "active",
    },
  });
  ids.creator = creator.id;

  const subj = await prisma.subject.create({
    data: { code: SUBJECT_CODE, name: SUBJECT_NAME, sortOrder: 999 },
  });
  const top = await prisma.topic.create({
    data: { subjectId: subj.id, name: TOPIC_NAME, sortOrder: 999 },
  });
  ids.subject = subj.id;
  ids.topic = top.id;

  // 3 distinct questions so a 2-question set has enough pool rows.
  for (let i = 1; i <= 3; i++) {
    const q = await prisma.question.create({
      data: {
        questionTypeId: qtype.id,
        subjectId: subj.id,
        topicId: top.id,
        body: `${PREFIX} Q${i} — sorted BST traversal?`,
        explanation: `${PREFIX} In-order`,
        marks: 1,
        negativeMarks: 0,
        difficulty: "easy",
        status: "published",
        version: 1,
        gateYear: 2099,
        createdById: creator.id,
        reviewedById: creator.id,
      },
    });
    const optA = await prisma.questionOption.create({
      data: { questionId: q.id, body: `${PREFIX} In-order`, isCorrect: true, sortOrder: 0 },
    });
    const optB = await prisma.questionOption.create({
      data: { questionId: q.id, body: `${PREFIX} Pre-order`, isCorrect: false, sortOrder: 1 },
    });
    await prisma.questionVersion.create({
      data: {
        questionId: q.id,
        version: 1,
        snapshot: {
          question_id: q.id,
          type_code: "mcq",
          body: q.body,
          explanation: q.explanation,
          marks: 1,
          negative_marks: 0,
          difficulty: "easy",
          gate_year: 2099,
          subject_id: subj.id,
          topic_id: top.id,
          options: [
            { id: optA.id, body: `${PREFIX} In-order`, is_correct: true },
            { id: optB.id, body: `${PREFIX} Pre-order`, is_correct: false },
          ],
          numeric_answers: [],
        },
        createdById: creator.id,
        reason: "smoothness e2e",
      },
    });
    if (i === 1) {
      ids.q1 = q.id;
      ids.correctOption = optA.id;
      ids.wrongOption = optB.id;
    } else if (i === 2) ids.q2 = q.id;
    else ids.q3 = q.id;
  }
  await prisma.$disconnect();
});

test.afterAll(async () => {
  const { createTestPrismaClient } = await import("../../backend/src/__tests__/helpers/test-db");
  const prisma = createTestPrismaClient();
  try {
    const users = await prisma.user.findMany({
      where: { email: { contains: `smooth-${RUN}` } },
      select: { id: true },
    });
    for (const uid of [...users.map((u) => u.id), ids.creator].filter(Boolean)) {
      await prisma.xpEvent.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.note.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.attempt.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.practiceSession.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.bookmark.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.session.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.auditLog.deleteMany({ where: { actorId: uid } }).catch(() => {});
    }
    for (const uid of users.map((u) => u.id)) {
      await prisma.user.deleteMany({ where: { id: uid } }).catch(() => {});
    }
    for (const qid of [ids.q1, ids.q2, ids.q3].filter(Boolean)) {
      await prisma.questionVersion.deleteMany({ where: { questionId: qid } }).catch(() => {});
      await prisma.questionOption.deleteMany({ where: { questionId: qid } }).catch(() => {});
      await prisma.question.deleteMany({ where: { id: qid } }).catch(() => {});
    }
    if (ids.topic) await prisma.topic.deleteMany({ where: { id: ids.topic } }).catch(() => {});
    if (ids.subject)
      await prisma.subject.deleteMany({ where: { id: ids.subject } }).catch(() => {});
    if (ids.creator) await prisma.user.deleteMany({ where: { id: ids.creator } }).catch(() => {});
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
});

async function registerAndLogin(page: Page, suffix: string) {
  await page.goto("/register");
  await page.getByRole("textbox", { name: "Full name", exact: true }).fill(`Smooth ${suffix}`);
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill(`smooth-${RUN}-${suffix}@test.local`);
  await fillNewPassword(page, `SmoothTest123${RUN}`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
}

async function startTwoQuestionSession(page: Page) {
  await page.goto("/practice");
  await expect(page.getByRole("heading", { name: "Start a practice session" })).toBeVisible();
  await page.getByRole("button", { name: /Topic focus/ }).click();
  await page.getByRole("combobox", { name: "Subject", exact: true }).selectOption(ids.subject);
  await page.getByRole("button", { name: TOPIC_NAME }).click();
  await page.getByRole("button", { name: "5", exact: true }).click();
  await page.getByRole("button", { name: /Start practice/ }).click();
  await expect(page).toHaveURL(/\/practice\/[0-9a-f-]+/, { timeout: 15_000 });
  await expect(page.getByTestId("palette")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/Question 1 of 2/)).toBeVisible();
}

test.beforeEach(async ({ page }) => {
  await page.route("**/api/v1/practice-sessions", async (route) => {
    if (route.request().method() === "POST") {
      const body = route.request().postDataJSON() as Record<string, unknown> | null;
      if (body && typeof body.question_count === "number") {
        await route.continue({ postData: JSON.stringify({ ...body, question_count: 2 }) });
        return;
      }
    }
    await route.continue();
  });
});

test("Cold load skips browser /auth/me, shares one summary request, and back-nav paints from cache", async ({
  page,
}) => {
  await registerAndLogin(page, "cache");

  const meCalls: string[] = [];
  const summaryCalls: string[] = [];
  page.on("request", (req) => {
    const url = req.url();
    if (url.includes("/api/v1/auth/me")) meCalls.push(url);
    if (url.includes("/api/v1/dashboard/summary")) summaryCalls.push(url);
  });

  await page.goto("/dashboard");
  const greeting = page.getByRole("heading", { name: /Good (morning|afternoon|evening)/ });
  await expect(greeting).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText("Welcome aboard")).toBeVisible({ timeout: 10_000 });

  expect(meCalls).toHaveLength(0);
  expect(summaryCalls).toHaveLength(1);

  await page.getByRole("link", { name: "Subjects", exact: true }).first().click();
  await expect(page).toHaveURL(/\/subjects/);
  await expect(page.getByText(SUBJECT_NAME).first()).toBeVisible({ timeout: 10_000 });
  expect(summaryCalls).toHaveLength(1);

  await page.getByRole("link", { name: "Dashboard", exact: true }).first().click();
  // Cached data paints immediately on the first committed frame.
  await expect(greeting).toBeVisible({ timeout: 1_000 });
  await expect(page.getByText("Welcome aboard")).toBeVisible();
  await page.waitForTimeout(300);
  expect(summaryCalls).toHaveLength(1);
});

test("Live exam: options keep DOM identity across timer ticks and save retains focus", async ({
  page,
}) => {
  await registerAndLogin(page, "focus");
  await startTwoQuestionSession(page);

  const firstOption = page.getByRole("radio").first();
  await firstOption.evaluate((el) => ((el as HTMLElement).dataset.domProbe = "stable"));
  const timer = page.getByTestId("timer");
  await expect(timer).not.toHaveText("00:00", { timeout: 3_000 });
  await page.waitForTimeout(1_100);
  await expect(firstOption).toHaveAttribute("data-dom-probe", "stable");

  await firstOption.click();
  const saveButton = page.getByTestId("save-answer-button");
  await saveButton.click();
  await expect(page.getByText(/Correct — \+1 marks/)).toBeVisible({ timeout: 10_000 });
  // Previously the attempt_id key remounted inputs on save, dropping focus to body.
  const focusedTestId = await page.evaluate(() =>
    document.activeElement instanceof HTMLElement
      ? (document.activeElement.dataset.testid ?? document.activeElement.tagName)
      : "NONE",
  );
  expect(focusedTestId).toBe("save-answer-button");
});

test("Mid-flight answer edit race: latest selection wins and submit paints primed result", async ({
  page,
}) => {
  await registerAndLogin(page, "race");
  let delayedPosts = 0;
  await page.route(/\/api\/v1\/practice-sessions\/[^/]+\/attempts$/, async (route) => {
    if (route.request().method() === "POST" && delayedPosts < 1) {
      delayedPosts += 1;
      await new Promise((resolve) => setTimeout(resolve, 450));
    }
    await route.continue();
  });

  await startTwoQuestionSession(page);

  // Q1: wrong option → leave (starts delayed POST #1) → return mid-flight → correct option.
  await page.getByRole("radio", { name: `${PREFIX} Pre-order` }).click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText(/Question 2 of 2/)).toBeVisible();
  await page.keyboard.press("ArrowLeft");
  await expect(page.getByText(/Question 1 of 2/)).toBeVisible();
  await page.getByRole("radio", { name: `${PREFIX} In-order` }).click();
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText(/Question 2 of 2/)).toBeVisible();

  // Q2: answer correctly as well.
  await page.getByRole("radio", { name: `${PREFIX} In-order` }).click();

  await page.getByRole("button", { name: "Submit session", exact: true }).first().click();
  await page.getByRole("button", { name: /Submit & view result/ }).click();
  await expect(page).toHaveURL(/\/results\//, { timeout: 15_000 });
  await expect(page.getByRole("heading", { name: "Result & answer review" })).toBeVisible();
  await expect(page.getByText("100%").first()).toBeVisible({ timeout: 10_000 });
  await expect(page.getByText("2 correct of 2 attempted")).toBeVisible();
});
