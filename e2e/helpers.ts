import { execSync } from "node:child_process";
import type { Locator, Page } from "@playwright/test";
import { FIXTURE_ADMIN_EMAIL, FIXTURE_ADMIN_PASSWORD } from "../tests/fixtures/people-data";

export const E2E_DB = "postgresql://postgres@localhost:5433/fenscloset_e2e";
export const ADMIN_EMAIL = FIXTURE_ADMIN_EMAIL;
export const ADMIN_PASSWORD = FIXTURE_ADMIN_PASSWORD;

/** Fresh seeded database plus the synthetic household. With adminReady, the fixture admin already has a real password (skips the first-login flow). */
export function resetAndSeed(opts: { adminReady?: boolean } = {}) {
  const env = { ...process.env, DATABASE_URL: E2E_DB, SEED_FORCE: "true" };
  execSync(`psql -h localhost -p 5433 -U postgres -d fenscloset_e2e -c 'DROP SCHEMA public CASCADE; CREATE SCHEMA public;'`, { stdio: "ignore" });
  execSync("npx prisma migrate deploy", { stdio: "ignore", env });
  execSync("npx tsx prisma/seed.ts", { stdio: "ignore", env });
  execSync("npx tsx e2e/seed-people.ts", { stdio: "ignore", env });
  if (opts.adminReady) execSync(`npx tsx e2e/set-password.ts ${ADMIN_EMAIL} ${ADMIN_PASSWORD}`, { stdio: "ignore", env });
}

export async function loginAs(page: Page, email: string, password: string) {
  await page.goto("/login");
  await fillSure(page.getByLabel("Email"), email);
  await fillSure(page.getByLabel("Password"), password);
  await page.getByRole("button", { name: "Sign in" }).click();
  await page.waitForURL(/\/(today|change-password)$/);
  await settle(page);
}

/**
 * Fill a field and make sure the value took. WebKit now and then drops a fill into a controlled input (the sign-in page's
 * Email field came up empty once on 30 Nov 2026 and the form was submitted blank), so the harness reads the field back and
 * fills again, three times at most. The error never carries the value: a password may be in it.
 */
export async function fillSure(field: Locator, value: string) {
  for (let attempt = 1; attempt <= 3; attempt++) {
    await field.fill(value);
    if ((await field.inputValue()) === value) return;
    await field.page().waitForTimeout(150);
  }
  throw new Error("a field did not take its value after three fills");
}

/**
 * Wait for the router's follow-up work after a navigation. A server action that set a cookie and redirected makes Next.js
 * refresh the new page's data right after the URL changes; a hard page.goto() inside that window aborts the fetch, and the
 * router falls back to a full navigation to the current URL, which WebKit reports as "interrupted by another navigation".
 * No person navigates that fast after a sign-in, so this is the harness waiting its turn.
 */
export async function settle(page: Page) {
  await page.waitForLoadState("networkidle", { timeout: 5_000 }).catch(() => undefined);
}
