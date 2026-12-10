// T24.1 — Timed Feedback Gating E2E
// Verifies timed in_progress withholds verdict, untimed shows instantly, refresh rehydrates without verdict.
// @ts-nocheck
import { test, expect } from "@playwright/test";
import { fillNewPassword } from "./helpers";

const RUN = Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 5);
const PREFIX = `[T24.1-${RUN}]`;

let ids = {
  subject: "",
  topic: "",
  creator: "",
  qMcq: "",
};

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
      name: "Multiple Choice",
      hasOptions: true,
      hasNumeric: false,
      supportsMultiple: false,
    },
  });
  const { hashPassword } = await import("../../backend/src/core/utils/crypto");
  const role = await prisma.role.upsert({
    where: { code: "student" },
    update: {},
    create: { code: "student", name: "Student" },
  });
  const creator = await prisma.user.create({
    data: {
      email: `t24_1-creator-${RUN}@test.local`,
      passwordHash: await hashPassword("T24.1Creator123"),
      fullName: `T24.1 Creator ${RUN}`,
      roleId: role.id,
      status: "active",
    },
  });
  ids.creator = creator.id;
  const subj = await prisma.subject.create({
    data: { code: `t24_1_${RUN}`.toLowerCase(), name: `T24.1 ${RUN}`, sortOrder: 999 },
  });
  const top = await prisma.topic.create({
    data: { subjectId: subj.id, name: `Topic T24.1 ${RUN}`, sortOrder: 999 },
  });
  ids.subject = subj.id;
  ids.topic = top.id;
  const q = await prisma.question.create({
    data: {
      questionTypeId: qtype.id,
      subjectId: ids.subject,
      topicId: ids.topic,
      body: `${PREFIX} MCQ timed gating`,
      explanation: `${PREFIX} In-order`,
      marks: 2,
      negativeMarks: 0,
      difficulty: "easy",
      status: "published",
      version: 1,
      gateYear: 2099,
      createdById: ids.creator,
      reviewedById: ids.creator,
    },
  });
  ids.qMcq = q.id;
  const opt1 = await prisma.questionOption.create({
    data: { questionId: q.id, body: `${PREFIX} In-order`, isCorrect: true, sortOrder: 0 },
  });
  const opt2 = await prisma.questionOption.create({
    data: { questionId: q.id, body: `${PREFIX} Pre-order`, isCorrect: false, sortOrder: 1 },
  });
  await prisma.questionOption.create({
    data: { questionId: q.id, body: `${PREFIX} Post-order`, isCorrect: false, sortOrder: 2 },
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
        marks: 2,
        negative_marks: 0,
        difficulty: "easy",
        gate_year: 2099,
        subject_id: ids.subject,
        topic_id: ids.topic,
        options: [
          { id: opt1.id, body: `${PREFIX} In-order`, is_correct: true },
          {
            id: (
              await prisma.questionOption.findFirstOrThrow({
                where: { questionId: q.id, sortOrder: 1 },
              })
            ).id,
            body: `${PREFIX} Pre-order`,
            is_correct: false,
          },
          {
            id: (
              await prisma.questionOption.findFirstOrThrow({
                where: { questionId: q.id, sortOrder: 2 },
              })
            ).id,
            body: `${PREFIX} Post-order`,
            is_correct: false,
          },
        ],
        numeric_answers: [],
      } as any,
      createdById: ids.creator,
      reason: "T24.1",
    },
  });
  await prisma.$disconnect();
});

test.afterAll(async () => {
  const { createTestPrismaClient } = await import("../../backend/src/__tests__/helpers/test-db");
  const prisma = createTestPrismaClient();
  try {
    const users = await prisma.user
      .findMany({ where: { email: { contains: `e2e-${RUN}` } }, select: { id: true } })
      .catch(() => []);
    const uids = (users as any[])
      .map((u) => u.id)
      .concat(ids.creator)
      .filter(Boolean);
    for (const uid of uids) {
      await prisma.attempt.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.practiceSession.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.bookmark.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.session.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.auditLog.deleteMany({ where: { actorId: uid } }).catch(() => {});
    }
    for (const qid of [ids.qMcq]) {
      if (!qid) continue;
      await prisma.questionVersion.deleteMany({ where: { questionId: qid } }).catch(() => {});
      await prisma.questionOption.deleteMany({ where: { questionId: qid } }).catch(() => {});
      await prisma.question.deleteMany({ where: { id: qid } }).catch(() => {});
    }
    if (ids.topic) await prisma.topic.deleteMany({ where: { id: ids.topic } }).catch(() => {});
    if (ids.subject)
      await prisma.subject.deleteMany({ where: { id: ids.subject } }).catch(() => {});
    await prisma.user.deleteMany({ where: { email: { contains: `e2e-${RUN}` } } }).catch(() => {});
    await prisma.user
      .deleteMany({ where: { email: `t24_1-creator-${RUN}@test.local` } })
      .catch(() => {});
    if (ids.creator) await prisma.user.deleteMany({ where: { id: ids.creator } }).catch(() => {});
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
});

async function registerAndLogin(page, run) {
  const email = `e2e-${run}@test.local`;
  await page.goto("/register");
  await expect(page.getByRole("heading", { name: "Create your free account" })).toBeVisible();
  await page.getByRole("textbox", { name: "Full name", exact: true }).fill(`T24.1 ${run}`);
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await fillNewPassword(page, `T24.1Test123${run}`);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
}

async function startSession(page, subjectId, topicName, timed) {
  await page.goto("/practice");
  await expect(page.getByRole("heading", { name: "Start a practice session" })).toBeVisible({
    timeout: 10000,
  });
  await page.getByRole("button", { name: /Topic focus/ }).click();
  await page.getByRole("combobox", { name: "Subject", exact: true }).selectOption(subjectId);
  await expect(page.getByRole("button", { name: topicName })).toBeVisible({ timeout: 10000 });
  await page.getByRole("button", { name: topicName }).click();
  await page.getByRole("button", { name: "5", exact: true }).click();
  if (timed) {
    const timedToggle = page.getByRole("switch", { name: /Timed session/ });
    // The toggle is a button with aria-checked, not a switch role? Use getByTestId or label
    const toggle = page.locator('button[role="switch"]');
    const isChecked = await toggle.getAttribute("aria-checked");
    if (isChecked !== "true") await toggle.click();
  }
  const createPromise = page.waitForResponse(
    (r) => r.url().includes("/practice-sessions") && r.request().method() === "POST",
    { timeout: 10000 },
  );
  await page.getByRole("button", { name: /Start practice/ }).click();
  await createPromise;
  await expect(page).toHaveURL(/\/practice\//, { timeout: 15000 });
  await expect(page.getByText(/Question 1 of 1/)).toBeVisible({ timeout: 15000 });
}

async function withSingleQuestionIntercept(page, fn) {
  await page.route("**/practice-sessions", async (route) => {
    const req = route.request();
    const url = req.url();
    const method = req.method();
    if (
      method === "POST" &&
      url.includes("/practice-sessions") &&
      !/\/practice-sessions\//.test(url)
    ) {
      try {
        const data = req.postDataJSON() as any;
        if (data && typeof data["question_count"] === "number") {
          data["question_count"] = 1;
          await route.continue({ postData: JSON.stringify(data) });
          return;
        }
      } catch {}
    }
    await route.continue();
  });
  try {
    await fn();
  } finally {
    await page.unroute("**/practice-sessions").catch(() => {});
  }
}

test("Timed session: answer → no Correct badge → complete → Correct visible on result", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await withSingleQuestionIntercept(page, async () => {
    await registerAndLogin(page, RUN + "timed1");
    await startSession(page, ids.subject, `Topic T24.1 ${RUN}`, true);
    const radio = page.getByRole("radio", { name: `${PREFIX} In-order` });
    await expect(radio).toBeVisible();
    await radio.click();
    const attemptPromise = page.waitForResponse(
      (r) => r.url().includes("/attempts") && r.request().method() === "POST",
      { timeout: 10000 },
    );
    await page.getByTestId("save-answer-button").click();
    const resp = await attemptPromise;
    const json = await resp.json();
    expect(json.data.is_correct).toBeNull();
    expect(json.data.marks).toBeNull();
    // No badge during timed in_progress
    await expect(page.getByText(/Correct/).first()).not.toBeVisible();
    await expect(page.getByText(/Incorrect/).first()).not.toBeVisible();
    // Palette should be answered, not correct
    await expect(page.getByTestId("palette-cell-1")).not.toHaveAttribute("aria-label", /correct/);
    await expect(page.getByTestId("palette-cell-1")).not.toHaveAttribute("aria-label", /incorrect/);
    await expect(page.getByTestId("palette-cell-1")).toHaveAttribute("aria-label", /answered/);
    // Complete
    await page.getByRole("button", { name: /Finish/ }).click();
    await expect(page.getByRole("heading", { name: "Submit session?" })).toBeVisible();
    const completePromise = page.waitForResponse(
      (r) => r.url().includes("/complete") && r.request().method() === "POST",
      { timeout: 10000 },
    );
    await page.getByRole("button", { name: /Submit & view result/ }).click();
    await completePromise;
    await expect(page).toHaveURL(/\/results\//, { timeout: 15000 });
    await page.waitForTimeout(200);
    await expect(page.getByText(/correct/i).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByText(/of 2 max/)).toBeVisible();
  });
});

test("Untimed session: answer → Correct badge appears immediately", async ({ page }) => {
  test.setTimeout(90_000);
  await withSingleQuestionIntercept(page, async () => {
    await registerAndLogin(page, RUN + "untimed");
    await startSession(page, ids.subject, `Topic T24.1 ${RUN}`, false);
    const radio = page.getByRole("radio", { name: `${PREFIX} In-order` });
    await expect(radio).toBeVisible();
    await radio.click();
    const attemptPromise = page.waitForResponse(
      (r) => r.url().includes("/attempts") && r.request().method() === "POST",
      { timeout: 10000 },
    );
    await page.getByTestId("save-answer-button").click();
    const resp = await attemptPromise;
    const json = await resp.json();
    expect(json.data.is_correct).toBe(true);
    await expect(page.getByText(/Correct/).first()).toBeVisible({ timeout: 10000 });
    await expect(page.getByTestId("palette-cell-1")).toHaveAttribute("aria-label", /correct/);
  });
});

test("Timed refresh: answer → reload → palette answered (not verdict), no badge → complete → verdict", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await withSingleQuestionIntercept(page, async () => {
    await registerAndLogin(page, RUN + "timedRef");
    await startSession(page, ids.subject, `Topic T24.1 ${RUN}`, true);
    const radio = page.getByRole("radio", { name: `${PREFIX} In-order` });
    await expect(radio).toBeVisible();
    await radio.click();
    const attemptPromise = page.waitForResponse(
      (r) => r.url().includes("/attempts") && r.request().method() === "POST",
      { timeout: 10000 },
    );
    await page.getByTestId("save-answer-button").click();
    await attemptPromise;
    // No badge for timed in_progress
    await expect(page.getByText(/Correct/).first()).not.toBeVisible();
    await expect(page.getByTestId("palette-cell-1")).toHaveAttribute("aria-label", /answered/);
    // Reload
    const reloadAttempts = page
      .waitForResponse((r) => r.url().includes("/attempts") && r.request().method() === "GET", {
        timeout: 10000,
      })
      .catch(() => null);
    await page.reload();
    await expect(page.getByText(/Question 1 of 1/)).toBeVisible({ timeout: 15000 });
    await reloadAttempts;
    await page.waitForTimeout(100);
    // Still no badge, but palette still answered and radio still checked (rehydrated)
    await expect(page.getByRole("radio", { name: `${PREFIX} In-order` })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await expect(page.getByText(/Correct/).first()).not.toBeVisible();
    await expect(page.getByTestId("palette-cell-1")).toHaveAttribute("aria-label", /answered/);
    // Complete → verdict appears on result
    await page.getByRole("button", { name: /Finish/ }).click();
    await expect(page.getByRole("heading", { name: "Submit session?" })).toBeVisible();
    const completePromise = page.waitForResponse(
      (r) => r.url().includes("/complete") && r.request().method() === "POST",
      { timeout: 10000 },
    );
    await page.getByRole("button", { name: /Submit & view result/ }).click();
    await completePromise;
    await expect(page).toHaveURL(/\/results\//, { timeout: 15000 });
    await expect(page.getByText(/correct/i).first()).toBeVisible({ timeout: 10000 });
  });
});

// ─── Item 5 — Timed auto-submit ──────────────────────────────────────────────
test("Timed auto-submit: countdown reaching 0 submits without clicking Finish", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await withSingleQuestionIntercept(page, async () => {
    await registerAndLogin(page, RUN + "autoSub");
    // Rewrite the START response so the client sees a ~5s deadline instead
    // of the real 120s one. The client must submit itself at 0.
    await page.route("**/practice-sessions/*/start", async (route) => {
      const response = await route.fetch();
      const json = await response.json().catch(() => null);
      if (json?.data) {
        json.data.expires_at = new Date(Date.now() + 5000).toISOString();
      }
      await route.fulfill({ response, body: JSON.stringify(json) });
    });
    try {
      await startSession(page, ids.subject, `Topic T24.1 ${RUN}`, true);
      // No Finish click anywhere: the timer hitting 0 must auto-submit and
      // navigate to the result page on its own.
      await expect(page).toHaveURL(/\/results\//, { timeout: 20000 });
      await expect(page.getByText(/of 2 max/)).toBeVisible({ timeout: 10000 });
    } finally {
      await page.unroute("**/practice-sessions/*/start").catch(() => {});
    }
  });
});

test("Expired on load: opening an expired timed session shows the completed screen with View result", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await withSingleQuestionIntercept(page, async () => {
    await registerAndLogin(page, RUN + "expired");
    await startSession(page, ids.subject, `Topic T24.1 ${RUN}`, true);
    const sessionId = page.url().split("/practice/")[1]?.split("?")[0].split("/")[0];
    expect(sessionId).toBeTruthy();
    // Force the deadline into the past (test-only DB edit, same as the
    // backend integration test) — the session is now expired server-side.
    const { createTestPrismaClient } = await import("../../backend/src/__tests__/helpers/test-db");
    const prisma = createTestPrismaClient();
    try {
      const row = await prisma.practiceSession.findUniqueOrThrow({ where: { id: sessionId } });
      const config = row.config as Record<string, unknown>;
      await prisma.practiceSession.update({
        where: { id: sessionId },
        data: { config: { ...config, deadline: new Date(Date.now() - 60_000).toISOString() } },
      });
    } finally {
      await prisma.$disconnect().catch(() => {});
    }
    // Reload: start 409s (session already finalised), state reads back
    // completed, and the completed screen is shown instead of the practice UI.
    await page.reload();
    await expect(
      page.getByRole("heading", { name: "This session is already completed" }),
    ).toBeVisible({ timeout: 15000 });
    await page.getByRole("link", { name: "View result" }).click();
    await expect(page).toHaveURL(new RegExp(`/results/${sessionId}`), { timeout: 15000 });
  });
});
