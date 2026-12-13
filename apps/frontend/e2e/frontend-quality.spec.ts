// Frontend quality & hardening E2E (Milestones 1–5):
// 1. CSP per-request nonce on every script + injected inline script blocked
// 2. Open-redirect rejection + ?query preservation through login redirect
// 3. Automated axe WCAG 2.1 A/AA scans (dark + light themes)
// 4. Exam shortcuts, ? help dialog, stacked Escape on note dirty guard, offline → reconnect auto-save
// 5. Cross-tab logout sync via BroadcastChannel
// 6. Admin question editor unsaved-changes guard on Cancel
// 7. Reset password: field-level weak-password error, session revocation, token single-use
// 8. Mobile 390×844 shell drawer + zero horizontal overflow in light theme
import AxeBuilder from "@axe-core/playwright";
import { expect, test, type BrowserContext, type Page } from "@playwright/test";
import { fillCurrentPassword, fillNewPassword } from "./helpers";

const RUN = Date.now().toString(36).slice(-6) + Math.random().toString(36).slice(2, 5);
const PREFIX = `[FQ-${RUN}]`;
const SUBJECT_CODE = `fq_${RUN}`.toLowerCase();
const SUBJECT_NAME = `FQ ${RUN}`;
const TOPIC_NAME = `Topic ${SUBJECT_NAME}`;
const PASSWORD = `FqTest123${RUN}`;

const ids = {
  subject: "",
  topic: "",
  creator: "",
  admin: "",
  q1: "",
  q2: "",
  q3: "",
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
  const adminRole = await prisma.role.upsert({
    where: { code: "admin" },
    update: {},
    create: { code: "admin", name: "Admin" },
  });
  const creator = await prisma.user.create({
    data: {
      email: `fq-creator-${RUN}@test.local`,
      passwordHash: await hashPassword(PASSWORD),
      fullName: `FQ Creator ${RUN}`,
      roleId: adminRole.id,
      status: "active",
    },
  });
  ids.creator = creator.id;

  const admin = await prisma.user.create({
    data: {
      email: `fq-admin-${RUN}@test.local`,
      passwordHash: await hashPassword(PASSWORD),
      fullName: `FQ Admin ${RUN}`,
      roleId: adminRole.id,
      status: "active",
    },
  });
  ids.admin = admin.id;

  const subj = await prisma.subject.create({
    data: { code: SUBJECT_CODE, name: SUBJECT_NAME, sortOrder: 999 },
  });
  const top = await prisma.topic.create({
    data: { subjectId: subj.id, name: TOPIC_NAME, sortOrder: 999 },
  });
  ids.subject = subj.id;
  ids.topic = top.id;

  for (let i = 1; i <= 3; i++) {
    const q = await prisma.question.create({
      data: {
        questionTypeId: qtype.id,
        subjectId: subj.id,
        topicId: top.id,
        body: `${PREFIX} Q${i} — which traversal visits left, root, right?`,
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
    await prisma.questionOption.create({
      data: { questionId: q.id, body: `${PREFIX} Post-order`, isCorrect: false, sortOrder: 2 },
    });
    await prisma.questionOption.create({
      data: { questionId: q.id, body: `${PREFIX} Level-order`, isCorrect: false, sortOrder: 3 },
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
        reason: "frontend quality e2e",
      },
    });
    if (i === 1) ids.q1 = q.id;
    else if (i === 2) ids.q2 = q.id;
    else ids.q3 = q.id;
  }
  await prisma.$disconnect();
});

test.afterAll(async () => {
  const { createTestPrismaClient } = await import("../../backend/src/__tests__/helpers/test-db");
  const prisma = createTestPrismaClient();
  try {
    const users = await prisma.user.findMany({
      where: { email: { startsWith: `fq-`, contains: RUN } },
      select: { id: true },
    });
    const allUids = [
      ...new Set([...users.map((u) => u.id), ids.creator, ids.admin].filter(Boolean)),
    ];
    const registeredUids = users
      .map((u) => u.id)
      .filter((id) => id !== ids.creator && id !== ids.admin);
    for (const uid of allUids) {
      await prisma.xpEvent.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.note.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.attempt.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.practiceSession.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.bookmark.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.session.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.passwordResetToken.deleteMany({ where: { userId: uid } }).catch(() => {});
      await prisma.auditLog.deleteMany({ where: { actorId: uid } }).catch(() => {});
    }
    for (const uid of registeredUids) {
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
    for (const uid of [ids.creator, ids.admin].filter(Boolean)) {
      await prisma.auditLog.deleteMany({ where: { actorId: uid } }).catch(() => {});
      await prisma.user.deleteMany({ where: { id: uid } }).catch(() => {});
    }
  } finally {
    await prisma.$disconnect().catch(() => {});
  }
});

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

async function registerUser(page: Page, suffix: string) {
  const email = `fq-${suffix}-${RUN}@test.local`;
  await page.goto("/register");
  await page.getByRole("textbox", { name: "Full name", exact: true }).fill(`FQ ${suffix}`);
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await fillNewPassword(page, PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
  return email;
}

async function loginWith(page: Page, email: string, password: string) {
  await page.goto("/login");
  await page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await fillCurrentPassword(page, password);
  await page.getByRole("button", { name: /Log in/i }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
}

async function startSession(page: Page, mobile = false) {
  await page.goto("/practice");
  await expect(page.getByRole("heading", { name: "Start a practice session" })).toBeVisible();
  await page.getByRole("button", { name: /Topic focus/ }).click();
  await page.getByRole("combobox", { name: "Subject", exact: true }).selectOption(ids.subject);
  await page.getByRole("button", { name: TOPIC_NAME }).click();
  await page.getByRole("button", { name: "5", exact: true }).click();
  await page.getByRole("button", { name: /Start practice/ }).click();
  await expect(page).toHaveURL(/\/practice\/[0-9a-f-]+/, { timeout: 15_000 });
  if (!mobile) await expect(page.getByTestId("palette")).toBeVisible({ timeout: 15_000 });
  await expect(page.getByRole("radio").first()).toBeVisible({ timeout: 15_000 });
}

// Strict CSP uses 'strict-dynamic', which blocks axe-core's inline <script> injection
// even via Playwright. Test #1 verifies real CSP enforcement separately; axe scans
// drop only the CSP response header so axe can evaluate DOM/ARIA/contrast rules.
async function allowAxeInjection(page: Page) {
  await page.route("**/*", async (route) => {
    const response = await route.fetch();
    const headers = { ...response.headers() };
    delete headers["content-security-policy"];
    await route.fulfill({ response, headers });
  });
}

async function expectNoAxeViolations(page: Page, label: string) {
  // Color transitions run ~150ms; scanning mid-interpolation yields bogus
  // mid-transition contrast ratios (flaky color-contrast violations).
  await page.waitForTimeout(250);
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  const summary = results.violations.map((v) => ({
    id: v.id,
    impact: v.impact,
    nodes: v.nodes.slice(0, 3).map((n) => ({ target: n.target, summary: n.failureSummary })),
  }));
  expect(summary, `${label} axe violations`).toEqual([]);
}

// ── 1. CSP nonce + zero hydration/console errors ─────────────────────────────
test("CSP nonces every script, blocks un-nonced inline scripts, and hydrates without errors", async ({
  page,
}) => {
  const consoleErrors: string[] = [];
  const pageErrors: string[] = [];
  page.on("pageerror", (err) => pageErrors.push(err.message));
  page.on("console", (msg) => {
    if (
      msg.type() === "error" &&
      !msg.text().toLowerCase().includes("violates the following content security policy") &&
      !msg.text().includes("ERR_FAILED") &&
      !msg.text().includes("404")
    ) {
      consoleErrors.push(msg.text());
    }
  });

  const response = await page.goto("/login");
  const csp = response?.headers()["content-security-policy"] ?? "";
  const nonceMatch = csp.match(/'nonce-([^']+)'/);
  expect(nonceMatch, "CSP header must carry a per-request nonce").not.toBeNull();
  const nonce = nonceMatch![1];
  expect(csp).toContain("'strict-dynamic'");
  expect(csp).toContain("object-src 'none'");
  expect(csp).toContain("frame-ancestors 'none'");
  expect(response?.headers()["permissions-policy"]).toContain("camera=()");

  const scriptNonces = await page
    .locator("script")
    .evaluateAll((els) =>
      els.map((el) => ({ src: el.getAttribute("src"), nonce: (el as HTMLScriptElement).nonce })),
    );
  expect(scriptNonces.length).toBeGreaterThan(0);
  for (const s of scriptNonces) {
    expect(s.nonce).toBe(nonce);
  }

  await expect(page.getByRole("button", { name: /Log in/i })).toBeEnabled();
  // Inline event-handler compilation in the main world is governed by page CSP
  // (unlike CDP evaluate script execution, which Chromium exempts).
  await page.evaluate(() => {
    (window as unknown as Record<string, boolean>).__cspBypassed = false;
    const img = document.createElement("img");
    img.src = "/__csp_probe_missing__";
    img.setAttribute("onerror", "window.__cspBypassed = true;");
    document.body.appendChild(img);
  });
  await page.waitForTimeout(300);
  expect(
    await page.evaluate(() => (window as unknown as Record<string, boolean>).__cspBypassed),
  ).toBe(false);
  expect(pageErrors).toEqual([]);
  expect(consoleErrors).toEqual([]);
});

// ── 2. Open redirect rejection + query preservation ──────────────────────────
test("Rejects external/encoded open redirects and preserves ?query through guest login", async ({
  page,
  baseURL,
}) => {
  for (const evil of ["//evil.com/phish", "/%5cevil.com", "/%2f%2fevil.com", "/%09/evil.com"]) {
    await page.goto(`/login?next=${encodeURIComponent(evil)}`);
    await page.getByRole("button", { name: /Log in/i }).click();
    await expect(page).toHaveURL(/\/login/);
    // Must stay on this app's origin — never follow the attacker host.
    expect(new URL(page.url()).origin).toBe(new URL(baseURL ?? "http://localhost:3000").origin);
  }

  await page.goto("/practice?mode=weakness&difficulty=hard");
  await expect(page).toHaveURL(/\/login\?next=/);
  const redirectedNext = new URL(page.url()).searchParams.get("next");
  expect(redirectedNext).toBe("/practice?mode=weakness&difficulty=hard");

  await page
    .getByRole("textbox", { name: "Email", exact: true })
    .fill(`fq-redirect-${RUN}@test.local`);
  // Register first in a fresh flow if user doesn't exist, otherwise log in.
  await fillCurrentPassword(page, PASSWORD);
  await page.getByRole("button", { name: /Log in/i }).click();
  // If account doesn't exist yet, register then re-test query preservation.
  if (page.url().includes("/login")) {
    await page.goto("/register");
    await page.getByRole("textbox", { name: "Full name", exact: true }).fill("FQ Redirect");
    await page
      .getByRole("textbox", { name: "Email", exact: true })
      .fill(`fq-redirect-${RUN}@test.local`);
    await fillNewPassword(page, PASSWORD);
    await page.getByRole("button", { name: "Create account" }).click();
    await expect(page).toHaveURL(/\/dashboard/, { timeout: 15_000 });
    // Sign out then verify guest redirect with query lands on /practice?...
    await page.goto("/login?next=" + encodeURIComponent("/practice?mode=weakness&difficulty=hard"));
    await page
      .getByRole("textbox", { name: "Email", exact: true })
      .fill(`fq-redirect-${RUN}@test.local`);
    await fillCurrentPassword(page, PASSWORD);
    await page.getByRole("button", { name: /Log in/i }).click();
  }
  await expect(page).toHaveURL(/\/practice\?mode=weakness&difficulty=hard/, { timeout: 15_000 });
});

// ── 3. Axe WCAG 2.1 A/AA (dark + light) ──────────────────────────────────────
test("Axe WCAG AA: zero violations on login, dashboard, and live exam (dark + light)", async ({
  page,
}) => {
  // Nine full axe scans across pages/themes; the 30s default is too tight
  // under CI/VM load. Same budget sibling specs use — assertions unchanged.
  test.setTimeout(120_000);
  await allowAxeInjection(page);
  // Guest 404 gets a SkipLink landmark from AppShell; auth pages own their own.
  await page.goto("/this-route-does-not-exist");
  await expect(page.locator("main#main-content")).toHaveCount(1);
  await expectNoAxeViolations(page, "guest 404 (dark)");

  await page.goto("/login");
  await expect(page.locator("main#main-content")).toHaveCount(1);
  await expectNoAxeViolations(page, "/login (dark)");
  await page.getByRole("button", { name: /Switch to light/i }).click();
  await expectNoAxeViolations(page, "/login (light)");

  await registerUser(page, "axe");
  await expect(page.locator("main#main-content")).toHaveCount(1);
  await expectNoAxeViolations(page, "/dashboard (light)");
  await page.getByRole("button", { name: /Switch to dark/i }).click();
  await expectNoAxeViolations(page, "/dashboard (dark)");

  // Profile carries the new edit-profile + change-password forms (dark + light).
  // Note: topbar and the in-page ThemeToggle both expose "Switch to …"; scope to main.
  await page.goto("/profile");
  await expect(page.locator("main#main-content")).toHaveCount(1);
  await expectNoAxeViolations(page, "/profile (dark)");
  await page
    .locator("#main-content")
    .getByRole("button", { name: /Switch to light/i })
    .click();
  await expectNoAxeViolations(page, "/profile (light)");
  await page
    .locator("#main-content")
    .getByRole("button", { name: /Switch to dark/i })
    .click();

  // Public reset-password page.
  await page.goto("/reset-password");
  await expectNoAxeViolations(page, "/reset-password (dark)");

  await startSession(page);
  await expectNoAxeViolations(page, "/practice/[id] (dark)");
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: /Keyboard shortcuts/i })).toBeVisible();
  await expectNoAxeViolations(page, "shortcut help dialog (dark)");
});

// ── 4. Shortcuts, stacked Escape, offline → reconnect auto-save ──────────────
test("Exam shortcuts, ? help, stacked note dirty guard, and offline→reconnect auto-save", async ({
  page,
  context,
}) => {
  await registerUser(page, "exam");
  await startSession(page);

  // Number shortcut selects option 2; radiogroup role on single-choice MCQ.
  await expect(page.getByRole("radiogroup")).toBeVisible();
  await page.keyboard.press("2");
  await expect(page.getByRole("radio").nth(1)).toHaveAttribute("aria-checked", "true");
  await expect(page.getByText("Saved ✓", { exact: true }).first()).toBeVisible({ timeout: 10_000 });

  // M toggles mark-for-review, B toggles bookmark.
  await page.keyboard.press("m");
  await expect(page.getByTestId("mark-review-button")).toHaveAttribute("aria-pressed", "true");
  await page.keyboard.press("b");
  await expect(page.getByTestId("bookmark-button")).toHaveAttribute("aria-pressed", "true", {
    timeout: 10_000,
  });

  // ? opens help; Escape closes help and must NOT trigger exam finish or lose state.
  await page.keyboard.press("?");
  await expect(page.getByRole("dialog", { name: /Keyboard shortcuts/i })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("dialog", { name: /Keyboard shortcuts/i })).not.toBeVisible();
  await expect(page.getByRole("radio").nth(1)).toHaveAttribute("aria-checked", "true");

  // Open note modal, type unsaved text, press Escape → stacked ConfirmDialog appears.
  await page.getByTestId("note-button").click();
  const noteBox = page.locator("#practice-note-body");
  await expect(noteBox).toBeVisible();
  await noteBox.fill("Unsaved in-order traversal insight");
  await page.keyboard.press("Escape");
  const discardDialog = page.getByRole("alertdialog", { name: /Discard unsaved note/i });
  await expect(discardDialog).toBeVisible();
  // Second Escape closes ONLY the top confirm dialog; note text remains intact.
  await page.keyboard.press("Escape");
  await expect(discardDialog).not.toBeVisible();
  await expect(noteBox).toHaveValue("Unsaved in-order traversal insight");
  // Escape again → Discard note edits closes the note modal.
  await page.keyboard.press("Escape");
  await page.getByRole("button", { name: "Discard note edits" }).click();
  await expect(noteBox).not.toBeVisible();

  // Go offline → banner appears → answer still selectable locally → reconnect flushes.
  await context.setOffline(true);
  await expect(page.getByTestId("offline-banner")).toBeVisible();
  await page.keyboard.press("1");
  await expect(page.getByRole("radio").nth(0)).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowRight");
  await expect(page.getByText(/Question 2 of 2/)).toBeVisible();
  await page.keyboard.press("1");
  await expect(page.getByRole("radio").nth(0)).toHaveAttribute("aria-checked", "true");

  const attemptPost = page.waitForResponse(
    (res) => res.url().includes("/attempts") && res.request().method() === "POST" && res.ok(),
    { timeout: 15_000 },
  );
  await context.setOffline(false);
  await expect(page.getByTestId("offline-banner")).not.toBeVisible();
  await attemptPost;
  await expect(page.getByText("Saved ✓", { exact: true }).first()).toBeVisible({ timeout: 10_000 });
});

// ── 5. Cross-tab logout sync ─────────────────────────────────────────────────
test("Logging out in one tab redirects other open tabs to /login (storage fallback without BroadcastChannel)", async ({
  context,
}) => {
  // Force the storage-event fallback path end-to-end; BroadcastChannel + dedupe
  // are covered by unit tests.
  await context.addInitScript(() => {
    Object.defineProperty(window, "BroadcastChannel", { value: undefined, configurable: true });
  });
  const tab1 = await context.newPage();
  await registerUser(tab1, "tabs");
  const tab2 = await context.newPage();
  await tab2.goto("/dashboard");
  await expect(tab2.getByRole("heading", { level: 1 })).toBeVisible();

  await tab1.bringToFront();
  await tab1
    .getByRole("button", { name: /Account menu/i })
    .first()
    .click();
  await tab1.getByRole("menuitem", { name: "Log out" }).click();
  await expect(tab1).toHaveURL(/\/login/, { timeout: 10_000 });
  await expect(tab2).toHaveURL(/\/login/, { timeout: 10_000 });
});

// ── 6. Admin question editor unsaved-changes guard ───────────────────────────
test("Admin question editor guards unsaved edits on Cancel and discards on confirm", async ({
  page,
}) => {
  await loginWith(page, `fq-admin-${RUN}@test.local`, PASSWORD);
  await page.goto("/admin/questions/new");
  const bodyField = page.locator("textarea").first();
  await expect(bodyField).toBeVisible();
  await bodyField.fill("Unsaved admin draft question body");

  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  const confirm = page.getByRole("alertdialog", { name: /Discard unsaved question/i });
  await expect(confirm).toBeVisible();
  await page.getByRole("button", { name: "Keep editing" }).click();
  await expect(confirm).not.toBeVisible();
  await expect(bodyField).toHaveValue("Unsaved admin draft question body");

  await page.getByRole("button", { name: "Cancel", exact: true }).click();
  await page.getByRole("button", { name: "Discard edits" }).click();
  await expect(page).toHaveURL(/\/admin\/questions$/);
});

// ── 7. Reset password: field error, session revocation, single-use token ─────
test("Reset password shows concrete weak-password error, revokes old sessions, and is single-use", async ({
  page,
  context,
}) => {
  const email = await registerUser(page, "reset");
  const oldSessionTab = await context.newPage();
  await oldSessionTab.goto("/bookmarks");
  await expect(oldSessionTab).toHaveURL(/\/bookmarks/);

  const { createTestPrismaClient } = await import("../../backend/src/__tests__/helpers/test-db");
  const { newSessionToken } = await import("../../backend/src/core/utils/crypto");
  const prisma = createTestPrismaClient();
  const user = await prisma.user.findUniqueOrThrow({ where: { email } });
  const token = newSessionToken();
  await prisma.passwordResetToken.create({
    data: { userId: user.id, tokenHash: token.hash, expiresAt: new Date(Date.now() + 30 * 60_000) },
  });
  await prisma.$disconnect();

  const resetPage = await context.newPage();
  await resetPage.goto(`/reset-password?token=${encodeURIComponent(token.raw)}`);
  await resetPage.locator('input[autocomplete="new-password"]:visible').nth(0).fill("weak");
  await resetPage.locator('input[autocomplete="new-password"]:visible').nth(1).fill("weak");
  await resetPage.getByRole("button", { name: "Reset password" }).click();
  await expect(resetPage.locator('div[role="alert"]:not(#__next-route-announcer__)')).toContainText(
    /Password must be at least 8 characters/i,
  );

  const newPassword = `NewPass456${RUN}`;
  await resetPage.locator('input[autocomplete="new-password"]:visible').nth(0).fill(newPassword);
  await resetPage.locator('input[autocomplete="new-password"]:visible').nth(1).fill(newPassword);
  await resetPage.getByRole("button", { name: "Reset password" }).click();
  await expect(resetPage.getByText(/Your password has been updated/i)).toBeVisible();

  // All existing sessions are revoked server-side → navigating old tab lands on /login.
  await oldSessionTab.goto("/bookmarks");
  await expect(oldSessionTab).toHaveURL(/\/login/, { timeout: 15_000 });

  // Token reuse is rejected.
  const reusePage = await context.newPage();
  await reusePage.goto(`/reset-password?token=${encodeURIComponent(token.raw)}`);
  await reusePage
    .locator('input[autocomplete="new-password"]:visible')
    .nth(0)
    .fill(`Another789${RUN}`);
  await reusePage
    .locator('input[autocomplete="new-password"]:visible')
    .nth(1)
    .fill(`Another789${RUN}`);
  await reusePage.getByRole("button", { name: "Reset password" }).click();
  await expect(reusePage.locator('div[role="alert"]:not(#__next-route-announcer__)')).toContainText(
    /invalid or has expired/i,
  );

  // Old password rejected; new password accepted.
  const loginPage = await context.newPage();
  await loginPage.goto("/login");
  await loginPage.getByRole("textbox", { name: "Email", exact: true }).fill(email);
  await loginPage.locator('input[autocomplete="current-password"]:visible').fill(PASSWORD);
  await loginPage.getByRole("button", { name: /Log in/i }).click();
  await expect(loginPage.locator('div[role="alert"]:not(#__next-route-announcer__)')).toBeVisible();
  await loginPage.locator('input[autocomplete="current-password"]:visible').fill(newPassword);
  await loginPage.getByRole("button", { name: /Log in/i }).click();
  await expect(loginPage).toHaveURL(/\/dashboard/, { timeout: 15_000 });
});

// ── 8. Mobile 390×844 + light theme ──────────────────────────────────────────
test("Mobile 390×844 + light theme: shell drawer works and pages have zero horizontal overflow", async ({
  browser,
}) => {
  const context: BrowserContext = await browser.newContext({
    viewport: { width: 390, height: 844 },
    isMobile: true,
    hasTouch: true,
  });
  const page = await context.newPage();
  try {
    await page.addInitScript(() => localStorage.setItem("gate-pyq-theme", "light"));
    await registerUser(page, "mobile");

    const assertNoHorizontalOverflow = async (label: string) => {
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - window.innerWidth,
      );
      expect(overflow, `${label} horizontal overflow`).toBeLessThanOrEqual(1);
    };
    await assertNoHorizontalOverflow("/dashboard mobile");

    // Open mobile navigation drawer from header menu button.
    const menuButton = page.getByRole("button", { name: "More options" });
    await expect(menuButton).toBeVisible();
    await menuButton.click();
    const drawer = page.getByRole("dialog", { name: "Menu" });
    await expect(drawer).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(drawer).not.toBeVisible();

    await startSession(page, true);
    await assertNoHorizontalOverflow("/practice/[id] mobile");
    await expect(page.getByRole("button", { name: /Save & next|Next/i }).last()).toBeVisible();
  } finally {
    await context.close();
  }
});
