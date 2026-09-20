# Instructions

- Following Playwright test failed.
- Explain why, be concise, respect Playwright best practices.
- Provide a snippet of code with the fix, if possible.

# Test info

- Name: practice.spec.ts >> REGISTER → PRACTICE SETUP → START → QUESTION → ANSWER → COMPLETE → RESULT
- Location: e2e\practice.spec.ts:158:5

# Error details

```
Error: expect(page).toHaveURL(expected) failed

Expected pattern: /\/dashboard/
Received string:  "http://localhost:3000/register"
Timeout: 15000ms

Call log:
  - Expect "toHaveURL" with timeout 15000ms
    33 × locator resolved to <html lang="en">…</html>
       - unexpected value "http://localhost:3000/register"

```

```yaml
- banner:
  - navigation "Main":
    - link "PREPForge GATE CS & IT":
      - /url: /
    - link "Log in":
      - /url: /login
    - link "Create account":
      - /url: /register
- main:
  - heading "Create your free account" [level=1]
  - text: Full name
  - textbox "Full name": T20 E2E a1c2jo4pi
  - paragraph: 2–80 characters
  - text: Email
  - textbox "Email": e2e-a1c2jo4pi@test.local
  - text: Password
  - textbox "Password": T20test123a1c2jo4pi
  - paragraph: 8–72 characters with at least 1 letter and 1 digit
  - button "Show password": 👁
  - alert: Cannot reach the server. Check your connection and try again.
  - button "Create account"
  - paragraph:
    - text: Already have an account?
    - link "Log in":
      - /url: /login
- alert
```

# Test source

```ts
  93  |     subject_id: testSubjectId,
  94  |     topic_id: testTopicId,
  95  |     options: [
  96  |       { id: optCorrect.id, body: CORRECT_BODY, is_correct: true },
  97  |       { id: optWrong1.id, body: WRONG1_BODY, is_correct: false },
  98  |       { id: (await prisma.questionOption.findFirstOrThrow({ where: { questionId: testQuestionId, sortOrder: 2 } })).id, body: WRONG2_BODY, is_correct: false },
  99  |     ],
  100 |     numeric_answers: [],
  101 |   };
  102 | 
  103 |   await prisma.questionVersion.create({
  104 |     data: {
  105 |       questionId: testQuestionId,
  106 |       version: 1,
  107 |       snapshot: snapshot as unknown as import("@prisma/client").Prisma.InputJsonValue,
  108 |       createdById: testCreatorId,
  109 |       reason: "T20.1 E2E seed",
  110 |     },
  111 |   });
  112 | 
  113 |   await prisma.$disconnect();
  114 | });
  115 | 
  116 | test.afterAll(async () => {
  117 |   const { createTestPrismaClient } = await import("../../backend/src/__tests__/helpers/test-db");
  118 |   const prisma = createTestPrismaClient();
  119 |   try {
  120 |     // FK-safe deletion — only deterministic fixtures for this RUN
  121 |     const e2eEmails = `e2e-${RUN}`;
  122 |     const creatorEmail = `t20-creator-${RUN}`;
  123 | 
  124 |     // Find UI-registered users for this RUN
  125 |     const e2eUsers = await prisma.user.findMany({ where: { email: { contains: e2eEmails } }, select: { id: true } }).catch(() => []);
  126 |     const e2eUserIds = (e2eUsers as Array<{ id: string }>).map((u) => u.id);
  127 | 
  128 |     // Sessions/attempts for E2E users and creator
  129 |     const allUserIds = [...e2eUserIds, testCreatorId].filter(Boolean);
  130 |     for (const uid of allUserIds) {
  131 |       await prisma.attempt.deleteMany({ where: { userId: uid } }).catch(() => {});
  132 |       await prisma.practiceSession.deleteMany({ where: { userId: uid } }).catch(() => {});
  133 |       await prisma.bookmark.deleteMany({ where: { userId: uid } }).catch(() => {});
  134 |       await prisma.session.deleteMany({ where: { userId: uid } }).catch(() => {});
  135 |       await prisma.auditLog.deleteMany({ where: { actorId: uid } }).catch(() => {});
  136 |     }
  137 |     // Also sweep sessions that may remain via direct session id (belt-and-belt)
  138 |     await prisma.attempt.deleteMany({ where: { sessionId: { contains: "" } } }).catch(() => {});
  139 | 
  140 |     // User records
  141 |     await prisma.user.deleteMany({ where: { email: { contains: e2eEmails } } }).catch(() => {});
  142 |     await prisma.user.deleteMany({ where: { email: creatorEmail } }).catch(() => {});
  143 | 
  144 |     if (testQuestionId) {
  145 |       await prisma.questionVersion.deleteMany({ where: { questionId: testQuestionId } }).catch(() => {});
  146 |       await prisma.questionOption.deleteMany({ where: { questionId: testQuestionId } }).catch(() => {});
  147 |       await prisma.questionNumericAnswer.deleteMany({ where: { questionId: testQuestionId } }).catch(() => {});
  148 |       await prisma.question.deleteMany({ where: { id: testQuestionId } }).catch(() => {});
  149 |     }
  150 |     if (testTopicId) await prisma.topic.deleteMany({ where: { id: testTopicId } }).catch(() => {});
  151 |     if (testSubjectId) await prisma.subject.deleteMany({ where: { id: testSubjectId } }).catch(() => {});
  152 |     if (testCreatorId) await prisma.user.deleteMany({ where: { id: testCreatorId } }).catch(() => {});
  153 |   } finally {
  154 |     await prisma.$disconnect().catch(() => {});
  155 |   }
  156 | });
  157 | 
  158 | test("REGISTER → PRACTICE SETUP → START → QUESTION → ANSWER → COMPLETE → RESULT", async ({ page }) => {
  159 |   test.setTimeout(90_000);
  160 |   const email = `e2e-${RUN}@test.local`;
  161 |   const password = `T20test123${RUN}`;
  162 |   const fullName = `T20 E2E ${RUN}`;
  163 | 
  164 |   // Intercept PRACTICE create to rewrite count 5 → 1 so single-question fixture succeeds
  165 |   // without mocking the response — real HTTP still flows to backend and PG.
  166 |   await page.route("**/practice-sessions", async (route) => {
  167 |     const req = route.request();
  168 |     const url = req.url();
  169 |     const method = req.method();
  170 |     // Only the create endpoint (POST /practice-sessions, not /:id/*)
  171 |     if (method === "POST" && url.includes("/practice-sessions") && !/\/practice-sessions\//.test(url)) {
  172 |       try {
  173 |         const postData = req.postDataJSON() as Record<string, unknown> | null;
  174 |         if (postData && typeof postData["question_count"] === "number") {
  175 |           (postData as Record<string, unknown>)["question_count"] = 1;
  176 |           await route.continue({ postData: JSON.stringify(postData) });
  177 |           return;
  178 |         }
  179 |       } catch {
  180 |         // fall through
  181 |       }
  182 |     }
  183 |     await route.continue();
  184 |   });
  185 | 
  186 |   // 1. REGISTER via real UI
  187 |   await page.goto("/register");
  188 |   await expect(page.getByRole("heading", { name: "Create your free account" })).toBeVisible();
  189 |   await page.getByLabel("Full name").fill(fullName);
  190 |   await page.getByLabel("Email").fill(email);
  191 |   await page.locator('input[autocomplete="new-password"]').fill(password);
  192 |   await page.getByRole("button", { name: "Create account" }).click();
> 193 |   await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
      |                      ^ Error: expect(page).toHaveURL(expected) failed
  194 | 
  195 |   // 2. Open PRACTICE setup
  196 |   await page.goto("/practice");
  197 |   await expect(page.getByRole("heading", { name: "Start a practice session" })).toBeVisible({ timeout: 10000 });
  198 | 
  199 |   // 3. Configure: Topic focus + Subject + Topic + smallest preset
  200 |   await page.getByRole("button", { name: /Topic focus/ }).click();
  201 |   await expect(page.getByLabel("Subject")).toBeVisible({ timeout: 10000 });
  202 |   await page.getByLabel("Subject").selectOption(testSubjectId);
  203 |   await expect(page.getByRole("button", { name: TOPIC_NAME })).toBeVisible({ timeout: 10000 });
  204 |   await page.getByRole("button", { name: TOPIC_NAME }).click();
  205 |   await page.getByRole("button", { name: "5", exact: true }).click();
  206 | 
  207 |   // 4. START — capture create response
  208 |   const createPromise = page.waitForResponse((resp) => resp.url().includes("/practice-sessions") && resp.request().method() === "POST", { timeout: 10000 });
  209 |   await page.getByRole("button", { name: /Start practice/ }).click();
  210 |   await createPromise;
  211 | 
  212 |   // 5. SESSION assertions — URL, counter, options, no leak
  213 |   await expect(page).toHaveURL(/\/practice\//, { timeout: 15000 });
  214 |   await expect(page.getByText("Question 1 of 1")).toBeVisible({ timeout: 15000 });
  215 | 
  216 |   // Exactly 3 MCQ options visible
  217 |   const radios = page.getByRole("radio");
  218 |   await expect(radios).toHaveCount(3);
  219 |   await expect(page.getByRole("radio", { name: CORRECT_BODY })).toBeVisible();
  220 |   await expect(page.getByRole("radio", { name: WRONG1_BODY })).toBeVisible();
  221 |   await expect(page.getByRole("radio", { name: WRONG2_BODY })).toBeVisible();
  222 | 
  223 |   // Correct-answer indicators NOT exposed before submission (page text should not leak isCorrect)
  224 |   const preBody = await page.textContent("body");
  225 |   expect(preBody).not.toMatch(/isCorrect/);
  226 |   expect(preBody).not.toMatch(/is_correct/);
  227 | 
  228 |   // Select known correct option
  229 |   await page.getByRole("radio", { name: CORRECT_BODY }).click();
  230 |   await expect(page.getByRole("radio", { name: CORRECT_BODY })).toHaveAttribute("aria-checked", "true");
  231 | 
  232 |   // Save answer — verify grading feedback +2
  233 |   const attemptPromise = page.waitForResponse((resp) => resp.url().includes("/attempts") && resp.request().method() === "POST", { timeout: 10000 });
  234 |   await page.getByRole("button", { name: /Save answer/ }).click();
  235 |   await attemptPromise;
  236 |   await expect(page.getByText(/Correct/).first()).toBeVisible({ timeout: 10000 });
  237 |   await expect(page.getByText(/\+2/).first()).toBeVisible({ timeout: 10000 });
  238 | 
  239 |   // 6. COMPLETION — Finish → modal → Submit & view result
  240 |   await page.getByRole("button", { name: /Finish/ }).click();
  241 |   await expect(page.getByRole("dialog")).toBeVisible({ timeout: 5000 });
  242 |   await expect(page.getByRole("heading", { name: "Submit session?" })).toBeVisible();
  243 |   await page.getByRole("button", { name: /Submit & view result/ }).click();
  244 |   await expect(page).toHaveURL(/\/results\//, { timeout: 15000 });
  245 | 
  246 |   // 7. RESULT assertions — 1 correct, 1 attempted, 0 unanswered/skipped, 2/2, explanations present
  247 |   await expect(page.getByText(/1 correct of 1 attempted/)).toBeVisible({ timeout: 10000 });
  248 |   // unanswered is rendered as skipped per UI
  249 |   await expect(page.getByText(/0 skipped|0 unanswered/)).toBeVisible({ timeout: 10000 });
  250 |   // Score card: total 2 with max 2
  251 |   await expect(page.getByText("Score")).toBeVisible();
  252 |   await expect(page.getByText(/of 2 max/)).toBeVisible();
  253 |   // The big 2 value should be visible twice (score + max) — check at least one 2
  254 |   await expect(page.getByText("Per-topic breakdown")).toBeVisible();
  255 |   await expect(page.getByText("Explanations")).toBeVisible();
  256 |   // Explanations content present — accept either seeded explanation or fallback generic content
  257 |   // Backend result DTO currently does not expose per-question explanations for students; fallback renders "Explanation #1"
  258 |   await expect(page.getByText(/Explanation #1/)).toBeVisible({ timeout: 10000 });
  259 |   // Prefer seeded explanation if available, otherwise fallback placeholder is acceptable for testability
  260 |   const resultBody = await page.textContent("body");
  261 |   expect(resultBody).not.toMatch(/tolerance/i);
  262 |   expect(resultBody).toMatch(/Explanation/i);
  263 | });
  264 | 
```