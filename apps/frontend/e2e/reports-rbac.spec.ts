// FR-QREP-01/02 + Moderator RBAC E2E: student flags from result review → moderator triages queue.
import { test, expect, type Page } from "@playwright/test";

const RUN = Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 5);
const PREFIX = `[QREP-E2E-${RUN}]`;
const SUBJECT_NAME = `QREP Subject ${RUN}`;
const TOPIC_NAME = `QREP Topic ${RUN}`;
const PASSWORD = `QrepE2E123${RUN}`;
const MOD_EMAIL = `qrep-mod-${RUN}@test.local`;
const ADMIN_EMAIL = `qrep-admin-${RUN}@test.local`;
const REPORT_DETAIL = `${PREFIX} option B key looks off`;

let subjectId = "";
let topicId = "";
let questionId = "";
let modId = "";
let adminId = "";
let creatorId = "";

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
  const studentRole = await prisma.role.upsert({
    where: { code: "student" },
    update: {},
    create: { code: "student", name: "Student" },
  });
  const modRole = await prisma.role.upsert({
    where: { code: "moderator" },
    update: {},
    create: { code: "moderator", name: "Moderator" },
  });
  const adminRole = await prisma.role.upsert({
    where: { code: "admin" },
    update: {},
    create: { code: "admin", name: "Admin" },
  });

  const creator = await prisma.user.create({
    data: {
      email: `qrep-creator-${RUN}@test.local`,
      passwordHash: await hashPassword(PASSWORD),
      fullName: `${PREFIX} Creator`,
      roleId: studentRole.id,
    },
  });
  creatorId = creator.id;
  const mod = await prisma.user.create({
    data: {
      email: MOD_EMAIL,
      passwordHash: await hashPassword(PASSWORD),
      fullName: `${PREFIX} Mod`,
      roleId: modRole.id,
    },
  });
  modId = mod.id;
  const admin = await prisma.user.create({
    data: {
      email: ADMIN_EMAIL,
      passwordHash: await hashPassword(PASSWORD),
      fullName: `${PREFIX} Admin`,
      roleId: adminRole.id,
    },
  });
  adminId = admin.id;

  const subj = await prisma.subject.create({
    data: { code: `qrep_${RUN}`.toLowerCase(), name: SUBJECT_NAME, sortOrder: 990 },
  });
  subjectId = subj.id;
  const top = await prisma.topic.create({ data: { subjectId, name: TOPIC_NAME, sortOrder: 990 } });
  topicId = top.id;

  const q = await prisma.question.create({
    data: {
      questionTypeId: qtype.id,
      subjectId,
      topicId,
      body: `${PREFIX} Which traversal of a BST yields sorted order?`,
      explanation: "In-order traversal visits left, node, right.",
      marks: 1,
      negativeMarks: 0.333,
      difficulty: "easy",
      status: "published",
      version: 1,
      gateYear: 2099,
      createdById: creatorId,
      reviewedById: creatorId,
    },
  });
  questionId = q.id;
  const optA = await prisma.questionOption.create({
    data: { questionId, body: "In-order", isCorrect: true, sortOrder: 1 },
  });
  const optB = await prisma.questionOption.create({
    data: { questionId, body: "Pre-order", isCorrect: false, sortOrder: 2 },
  });
  await prisma.questionVersion.create({
    data: {
      questionId,
      version: 1,
      snapshot: {
        question_id: questionId,
        type_code: "mcq",
        body: q.body,
        explanation: q.explanation,
        marks: 1,
        negative_marks: 0.333,
        difficulty: "easy",
        gate_year: 2099,
        subject_id: subjectId,
        topic_id: topicId,
        options: [
          { id: optA.id, body: "In-order", is_correct: true, sort_order: 1 },
          { id: optB.id, body: "Pre-order", is_correct: false, sort_order: 2 },
        ],
        numeric_answers: [],
      } as never,
      createdById: creatorId,
      reason: "QREP E2E",
    },
  });
  await prisma.$disconnect();
});

test.afterAll(async () => {
  const { createTestPrismaClient } = await import("../../backend/src/__tests__/helpers/test-db");
  const prisma = createTestPrismaClient();
  try {
    const students = await prisma.user.findMany({
      where: { fullName: { startsWith: `[QREP-STU-${RUN}]` } },
      select: { id: true },
    });
    const allUsers = [creatorId, modId, adminId, ...students.map((s) => s.id)].filter(Boolean);
    if (questionId)
      await prisma.questionReport.deleteMany({ where: { questionId } }).catch(() => {});
    await prisma.auditLog.deleteMany({ where: { actorId: { in: allUsers } } }).catch(() => {});
    await prisma.attempt.deleteMany({ where: { userId: { in: allUsers } } }).catch(() => {});
    await prisma.practiceSession
      .deleteMany({ where: { userId: { in: allUsers } } })
      .catch(() => {});
    await prisma.xpEvent.deleteMany({ where: { userId: { in: allUsers } } }).catch(() => {});
    await prisma.session.deleteMany({ where: { userId: { in: allUsers } } }).catch(() => {});
    if (questionId) {
      await prisma.questionVersion.deleteMany({ where: { questionId } }).catch(() => {});
      await prisma.questionOption.deleteMany({ where: { questionId } }).catch(() => {});
      await prisma.question.deleteMany({ where: { id: questionId } }).catch(() => {});
    }
    if (topicId) await prisma.topic.deleteMany({ where: { id: topicId } }).catch(() => {});
    if (subjectId) await prisma.subject.deleteMany({ where: { id: subjectId } }).catch(() => {});
    if (allUsers.length > 0)
      await prisma.user.deleteMany({ where: { id: { in: allUsers } } }).catch(() => {});
  } finally {
    await prisma.$disconnect();
  }
});

async function loginAs(page: Page, email: string) {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await page.locator('input[autocomplete="current-password"]:visible').fill(PASSWORD);
  await page.getByRole("button", { name: /Sign in|Log in/i }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
}

test("student reports question on result → moderator gated UI → resolve in report queue", async ({
  page,
}) => {
  test.setTimeout(150_000);
  // Track any 403 responses while browsing as moderator.
  const forbiddenUrls: string[] = [];
  page.on("response", (res) => {
    if (res.status() === 403) forbiddenUrls.push(res.url());
  });

  // 1. Student registers and completes a 1-question session.
  await page.goto("/register");
  await page
    .getByRole("textbox", { name: "Full name", exact: true })
    .fill(`[QREP-STU-${RUN}] Student`);
  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill(`qrep-stu-${RUN}@test.local`);
  await page.locator('input[autocomplete="new-password"]:visible').fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });

  await page.goto("/practice");
  await page.getByRole("button", { name: /Topic focus/ }).click();
  await page.getByRole("combobox", { name: "Subject", exact: true }).selectOption(subjectId);
  await page.getByRole("button", { name: new RegExp(TOPIC_NAME) }).click();
  await page.getByRole("button", { name: /Start practice/ }).click();
  await expect(page).toHaveURL(/\/practice\//, { timeout: 15000 });
  await page.getByRole("radio", { name: "In-order" }).click();
  await page.getByRole("button", { name: /Save answer/ }).click();
  await page.getByRole("button", { name: /Finish/ }).click();
  await page.getByRole("button", { name: /Submit & view result/ }).click();
  await expect(page).toHaveURL(/\/results\//, { timeout: 15000 });

  // 2. Report issue from result review card.
  await page.getByTestId(`report-question-${questionId}`).click();
  await expect(page.getByRole("dialog")).toBeVisible();
  await page.getByTestId("report-detail").fill(REPORT_DETAIL);
  await page.getByTestId("report-submit").click();
  await expect(page.getByRole("dialog")).not.toBeVisible({ timeout: 10000 });
  await expect(page.getByTestId(`report-question-${questionId}`)).toContainText("Reported");

  // 3. Log out (clear cookies) and sign in as moderator.
  await page.context().clearCookies();
  await loginAs(page, MOD_EMAIL);

  // Moderator dashboard must NOT call admin-only audit endpoint.
  await page.goto("/admin");
  await expect(page.getByRole("heading", { name: "Admin console" })).toBeVisible();
  await expect(page.getByText("Latest audit activity")).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Audit log/ })).toHaveCount(0);
  await expect(page.getByRole("link", { name: /Users/ })).toHaveCount(0);

  // Admin-only routes render access-denied for moderators.
  await page.goto("/admin/questions/new");
  await expect(page.getByRole("heading", { name: "You don't have access" })).toBeVisible();

  // Question list: no New question CTA, Review action instead of Edit.
  await page.goto("/admin/questions");
  await expect(page.getByRole("link", { name: "New question" })).toHaveCount(0);
  await page.getByPlaceholder("Filter this page…").fill(RUN);
  const reviewLink = page.getByRole("link", { name: "Review", exact: true }).first();
  await expect(reviewLink).toBeVisible();
  await reviewLink.click();
  await expect(page.getByRole("heading", { name: "Review question" })).toBeVisible();
  await expect(page.getByText("Read-only review.")).toBeVisible();
  await expect(page.getByRole("button", { name: /Save/ })).toHaveCount(0);

  // 4. Triage report queue.
  await page.goto("/admin/reports");
  await expect(page.getByText(REPORT_DETAIL)).toBeVisible();
  await page.getByRole("button", { name: "Resolve", exact: true }).click();
  await page
    .getByPlaceholder(/Describe the fix/)
    .fill("Verified key against official GATE paper; in-order is correct.");
  await page.getByRole("button", { name: "Confirm" }).click();
  await expect(page.getByText("No open reports")).toBeVisible({ timeout: 10000 });

  expect(
    forbiddenUrls,
    `Unexpected 403s during moderator flow: ${forbiddenUrls.join(", ")}`,
  ).toEqual([]);
});
