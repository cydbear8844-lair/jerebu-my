import { expect, open, ready, test, type Page } from "./helpers";

const list = (page: Page, name: string) => page.getByRole("region", { name, exact: true });
const save = (page: Page, name: string, inside = "All regions") =>
  list(page, inside).getByRole("button", { name: `Save ${name}`, exact: true });
const row = (page: Page, name: RegExp, inside = "All regions") =>
  list(page, inside).getByRole("button", { name });
const place = (page: Page) => page.getByRole("heading", { level: 1 });
const search = (page: Page) => page.getByRole("searchbox", { name: "Search places" });

test("choosing a region shows it on Home, also after a reload", async ({ page }) => {
  await open(page, "/places", { region: "14" });
  await expect(list(page, "All regions").getByRole("listitem")).toHaveCount(16);
  await expect(row(page, /^Perlis/)).toContainText("No data");
  await expect(row(page, /^Putrajaya/)).toContainText("314");
  await row(page, /^Sabah/).click();
  await expect(page).toHaveURL("/");
  await expect(place(page)).toHaveText("Sabah");
  await page.reload();
  await ready(page);
  await expect(place(page)).toHaveText("Sabah");
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Places" })
    .click();
  await expect(row(page, /^Sabah/)).toContainText("Shown on Home");
  await expect(page.getByText("Shown on Home")).toHaveCount(1);
});

test("saved places keep their order, open Home and are gone when removed", async ({ page }) => {
  await open(page, "/places");
  await expect(list(page, "Saved")).toContainText("No saved places yet.");
  await save(page, "Sabah").click();
  await save(page, "Johor").click();
  await expect(save(page, "Johor")).toHaveAttribute("aria-pressed", "true");
  await page.goto("/station/demo-perak-a");
  await ready(page);
  await page.getByRole("button", { name: "Save location" }).click();
  await page.goto("/places");
  await ready(page);
  const saved = list(page, "Saved").getByRole("listitem");
  await expect(saved).toHaveCount(3);
  await expect(saved.nth(0)).toContainText("Sabah");
  await expect(saved.nth(1)).toContainText("Johor");
  await expect(saved.nth(2)).toContainText("Demo station / Perak A");
  await saved.nth(2).getByRole("button").first().click();
  await expect(page).toHaveURL("/");
  await expect(place(page)).toHaveText("Demo station / Perak A");
  await page.goto("/places");
  await ready(page);
  await save(page, "Sabah", "Saved").click();
  await expect(saved).toHaveCount(2);
  await page.reload();
  await ready(page);
  await expect(saved).toHaveCount(2);
  await expect(save(page, "Sabah")).toHaveAttribute("aria-pressed", "false");
});

test("removing saved places from the keyboard hands the focus on", async ({ page }) => {
  await open(page, "/places", { saved: ["sabah", "johor", "perak"] });
  await save(page, "Johor", "Saved").focus();
  await page.keyboard.press("Enter");
  await expect(save(page, "Perak", "Saved")).toBeFocused();
  await expect(
    page.getByRole("status").filter({ hasText: "Johor removed from saved" }),
  ).toHaveCount(1);
  await page.keyboard.press("Space");
  await expect(save(page, "Sabah", "Saved")).toBeFocused();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("heading", { level: 2, name: "Saved" })).toBeFocused();
  await expect(list(page, "Saved")).toContainText("No saved places yet.");
});

test("search from the keyboard finds, clears and says when nothing matches", async ({ page }) => {
  await open(page, "/places", { saved: ["demo-sabah-a"] });
  await search(page).focus();
  await page.keyboard.type("sabah");
  await expect(page.getByRole("status").filter({ hasText: "2 places match" })).toBeVisible();
  await expect(list(page, "All regions").getByRole("listitem")).toHaveCount(1);
  await search(page).fill("penang");
  await expect(list(page, "All regions").getByRole("listitem")).toHaveCount(1);
  await search(page).fill("atlantis");
  await expect(page.getByText("No place matches your search.")).toBeVisible();
  await page.getByRole("button", { name: "Clear search" }).focus();
  await page.keyboard.press("Enter");
  await expect(search(page)).toBeFocused();
  await expect(search(page)).toHaveValue("");
  await expect(list(page, "All regions").getByRole("listitem")).toHaveCount(16);
});

test("a saved station that has left the list can be removed but not chosen", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  await open(page, "/places", { saved: ["waqi-unavailable-regression", "sabah"] });
  const missing = list(page, "Saved").getByRole("listitem").filter({
    hasText: "waqi-unavailable-regression",
  });
  await expect(missing).toContainText("Not in the current station list");
  await expect(missing.getByRole("button")).toHaveCount(1);
  await expect(missing.getByRole("link")).toHaveCount(0);
  await missing.getByRole("button", { name: "Save waqi-unavailable-regression" }).click();
  await expect(missing).toHaveCount(0);
  await page.reload();
  await ready(page);
  await expect(list(page, "Saved").getByRole("listitem")).toHaveCount(1);
  expect(problems).toEqual([]);
});

test("the old address of the saved places leads to Places for good", async ({ page, request }) => {
  const answer = await request.get("/saved", { maxRedirects: 0 });
  expect(answer.status()).toBe(308);
  expect(new URL(answer.headers().location, "http://127.0.0.1").pathname).toBe("/places");
  await page.goto("/saved");
  await expect(page).toHaveURL("/places");
  await expect(place(page)).toHaveText("Places");
});
