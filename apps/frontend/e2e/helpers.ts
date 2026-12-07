// Shared field helpers for Playwright specs. The interactive Suspense trees on
// auth pages render both the prerendered and hydrated copies briefly, so the
// password inputs must be matched with :visible and queries must go through
// the accessibility tree where possible.
import type { Page } from "@playwright/test";

/** Visible New-password input (registration / reset / change forms). */
export function fillNewPassword(page: Page, password: string) {
  return page.locator('input[autocomplete="new-password"]:visible').fill(password);
}

/** Visible Current-password input (login / change-password forms). */
export function fillCurrentPassword(page: Page, password: string) {
  return page.locator('input[autocomplete="current-password"]:visible').fill(password);
}

/** Visible Email textbox (accessibility-tree query: unique Role + name). */
export function fillEmail(page: Page, email: string) {
  return page.getByRole("textbox", { name: "Email", exact: true }).fill(email);
}
