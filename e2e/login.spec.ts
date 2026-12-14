import { expect, test } from "./fixtures";
import { ADMIN_EMAIL, ADMIN_PASSWORD, resetAndSeed } from "./helpers";

test.describe.configure({ mode: "serial" });

test.beforeAll(() => resetAndSeed({ adminReady: true }));

test("signed-out visitors are sent to login, which shows Forgot password, names no family and pre-fills nothing", async ({ page }) => {
  await page.goto("/today");
  await expect(page).toHaveURL(/\/login$/);
  await expect(page.getByRole("link", { name: "Forgot password?" })).toBeVisible();
  await expect(page.getByText("A private wardrobe for one family")).toBeVisible(); // security item 2
  await expect(page.getByLabel("Email")).toHaveValue(""); // security item 3: no address is pre-filled, DEV mode is gone
  await expect(page.getByRole("status").filter({ hasText: /dev mode/i })).toHaveCount(0);
});

test("a wrong password and an unknown address get the same line; the right password signs in; sign out returns to login", async ({ page }) => {
  await page.goto("/login");
  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill("not-the-password-1");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();
  await expect(page).toHaveURL(/\/login$/);

  await page.getByLabel("Email").fill("nobody@example.com");
  await page.getByLabel("Password").fill("whatever-123");
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page.getByRole("alert").filter({ hasText: "don't match" })).toBeVisible();

  await page.getByLabel("Email").fill(ADMIN_EMAIL);
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/today$/);
  await expect(page.getByTestId("greeting")).toBeVisible();

  await page.goto("/profile");
  await page.getByRole("button", { name: "Log out" }).click();
  await expect(page).toHaveURL(/\/login$/);
});

test("an address typed before the page's script arrived is kept once the form comes alive, and the sign-in lands", async ({ page }) => {
  // A quick thumb on a slow phone: the form is on screen before React runs it. Hold the page's scripts to get there every time.
  let hold = true;
  const held: Array<() => Promise<void>> = [];
  await page.route(/\/_next\/static\/chunks\/.*\.js(\?.*)?$/, (route) => {
    if (hold) held.push(() => route.continue());
    else void route.continue();
  });
  await page.goto("/login", { waitUntil: "commit" });
  await page.getByLabel("Email").fill(ADMIN_EMAIL);

  // Let the scripts through, then wait until the form is alive: the Show pill answers only once React has taken the form over.
  hold = false;
  await Promise.all(held.map((go) => go()));
  const show = page.getByTestId("password-show");
  await expect.poll(async () => { await show.click(); return show.getAttribute("aria-pressed"); }, { timeout: 30_000 }).toBe("true");

  // Typing the password re-renders the form. Before the fix that wrote the empty state back over the address typed early.
  await page.getByLabel("Password").fill(ADMIN_PASSWORD);
  await expect(page.getByLabel("Email")).toHaveValue(ADMIN_EMAIL);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(/\/today$/);
});
