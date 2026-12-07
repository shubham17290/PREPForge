// F6 — Profile self-service: edit name, change password (keeps this session), sign in with it.
import { test, expect, type Page } from "@playwright/test";
import { fillEmail } from "./helpers";

const RUN = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 6)}`;
const EMAIL = `e2e-profile-${RUN}@test.local`;
const PASSWORD = `Profile123${RUN}`;
const NEW_PASSWORD = `Changed456${RUN}`;

async function registerUser(page: Page) {
  await page.goto("/register");
  await expect(page.getByRole("heading", { name: "Create your free account" })).toBeVisible();
  await page.getByLabel("Full name").fill("Profile Tester");
  await page.getByLabel("Email").fill(EMAIL);
  await page.locator('input[autocomplete="new-password"]').fill(PASSWORD);
  await page.getByRole("button", { name: "Create account" }).click();
  await expect(page).toHaveURL(/\/dashboard/, { timeout: 15000 });
}

test("edit profile name and change password", async ({ page }) => {
  test.setTimeout(90_000);
  await registerUser(page);

  await page.goto("/profile");
  await expect(page.getByRole("heading", { name: "Your profile" })).toBeVisible();

  // Edit the display name.
  await page.getByRole("button", { name: "Edit profile" }).click();
  const nameInput = page.getByLabel("Full name");
  await nameInput.fill("Renamed Tester");
  const patch = page.waitForResponse(
    (r) => r.url().includes("/auth/me") && r.request().method() === "PATCH",
  );
  await page.getByRole("button", { name: "Save changes" }).click();
  expect((await patch).status()).toBe(200);
  await expect(page.getByRole("heading", { name: "Renamed Tester" })).toBeVisible();

  // Wrong current password is reported on the field.
  await page.getByLabel(/^Current password/).fill("Wrong12345");
  await page.getByLabel(/^New password/).fill(NEW_PASSWORD);
  await page.getByLabel(/^Confirm new password/).fill(NEW_PASSWORD);
  await page.getByRole("button", { name: "Update password" }).click();
  await expect(page.getByText("Current password is incorrect.")).toBeVisible();

  // Correct change keeps this session signed in.
  await page.getByLabel(/^Current password/).fill(PASSWORD);
  const change = page.waitForResponse((r) => r.url().includes("/auth/change-password"));
  await page.getByRole("button", { name: "Update password" }).click();
  expect((await change).status()).toBe(200);
  await page.reload();
  await expect(page.getByRole("heading", { name: "Renamed Tester" })).toBeVisible();

  // Sign out, then sign in with the new password.
  await page.getByRole("main").getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login/, { timeout: 15000 });
  await fillEmail(page, EMAIL);
  await page.locator('input[autocomplete="current-password"]').fill(NEW_PASSWORD);
  await page.getByRole("button", { name: /Sign in|Log in/i }).click();
  // The guard preserved ?next=/profile, so a successful sign-in returns here.
  await expect(page).toHaveURL(/\/profile/, { timeout: 15000 });
  await expect(page.getByRole("heading", { name: "Renamed Tester" })).toBeVisible();
});
