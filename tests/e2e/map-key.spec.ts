import { levelColor, type LevelId } from "../../src/lib/levels";
import { MAP_COLORS, mixColor } from "../../src/lib/map-colors";
import {
  expect,
  keepMapPicture,
  listRow,
  loseContext,
  mapName,
  mapNames,
  mapReady,
  openMap,
  paintedAt,
  regionPanel,
  restoreContext,
  sidewaysScroll,
  test,
  textProblems,
  type Page,
} from "./helpers";

const key = (page: Page) => page.getByRole("group", { name: "Show regions by level" });
const level = (page: Page, name: string) =>
  key(page).getByRole("button", { name: new RegExp(`^${name} \\d`) });
const pressed = (page: Page) => key(page).getByRole("button", { pressed: true });

/** The colour of a region at a level when it shows in full, or faded to a quarter of that. */
function colour(id: LevelId, strength = 1) {
  const { ground } = MAP_COLORS.light;
  return mixColor(ground, levelColor(id, "light"), 0.6 * strength);
}
/** Waits until a region has a colour. The graphics chip may round it differently. */
async function painted(page: Page, regionId: string, wanted: string) {
  const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
  await expect
    .poll(
      async () => {
        const now = parts(await paintedAt(page, regionId));
        return Math.max(...parts(wanted).map((part, i) => Math.abs(part - now[i])));
      },
      { message: `${regionId} in ${wanted}` },
    )
    .toBeLessThanOrEqual(3);
}
// In the latest demo hour Perak is at 133, Johor at 49, Kedah at 61 and only Putrajaya is Hazardous.
const all = async (page: Page) => {
  await painted(page, "perak", colour("unhealthy"));
  await painted(page, "johor", colour("good"));
};

test.beforeEach(({ page }) => keepMapPicture(page));

for (const [width, height] of [
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1440, 900],
]) {
  test(`holding a level fades the others, and a second press brings them back at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await openMap(page, "/map", { theme: "light" });
    await all(page);
    await expect(mapNames(page)).toHaveCount(16);

    await level(page, "Unhealthy").click();
    await expect(pressed(page)).toHaveText(/^Unhealthy 5/);
    await painted(page, "perak", colour("unhealthy"));
    await painted(page, "johor", colour("good", 0.25));
    await expect(mapNames(page)).toHaveCount(5);
    await expect(mapName(page, "Perak")).toBeVisible();

    await level(page, "Good").click();
    await expect(pressed(page)).toHaveText(/^Good 3/);
    await painted(page, "johor", colour("good"));
    await painted(page, "perak", colour("unhealthy", 0.25));

    await level(page, "Good").click();
    await expect(pressed(page)).toHaveCount(0);
    await all(page);
    await expect(mapNames(page)).toHaveCount(16);
  });

  for (const language of ["en", "bm"] as const)
    test(`the key is one row of targets of 44px in ${language} at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await openMap(page, "/map", { language });
      const row = page.getByTestId("map-key");
      const buttons = row.getByRole("button");
      await expect(buttons).toHaveCount(6);
      const boxes = await buttons.evaluateAll((items) =>
        items.map((item) => {
          const { top, left, right, width, height } = item.getBoundingClientRect();
          return { top, left, right, width, height };
        }),
      );
      expect(new Set(boxes.map(({ top }) => Math.round(top))).size).toBe(1);
      for (const box of boxes) {
        expect(box.width).toBeGreaterThanOrEqual(44);
        expect(box.height).toBeGreaterThanOrEqual(44);
      }
      const edge = await row.evaluate((element) => element.getBoundingClientRect().right);
      // When there are more, the last one that shows is cut off, so that this can be seen.
      if (boxes.at(-1)!.right > edge + 1) {
        const cut = boxes.find(({ left, right }) => left < edge && right > edge);
        expect(cut, "a button that is cut off").toBeDefined();
        expect(edge - cut!.left).toBeGreaterThan(12);
      }
      expect(await sidewaysScroll(page)).toBe(0);
      expect(await textProblems(page)).toEqual([]);
      const last = buttons.last();
      await last.focus();
      // WebKit counts a fifth of a pixel at the edge of the row.
      await expect(last).toBeInViewport({ ratio: 0.99 });
      await last.press("Enter");
      await expect(last).toHaveAttribute("aria-pressed", "true");
      expect(await sidewaysScroll(page)).toBe(0);
    });
}

test("the mouse on a level lights it up, and leaves the map as it was", async ({ page }) => {
  await openMap(page, "/map", { theme: "light" });
  await level(page, "Good").hover();
  await painted(page, "perak", colour("unhealthy", 0.25));
  await painted(page, "johor", colour("good"));
  await page.getByRole("heading", { level: 1 }).hover();
  await all(page);
  await expect(pressed(page)).toHaveCount(0);
});

test("a finger holds a level, and lets it go with a second tap", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await keepMapPicture(page);
  await openMap(page, "/map", { theme: "light" });
  await level(page, "Unhealthy").tap();
  await painted(page, "johor", colour("good", 0.25));
  await level(page, "Unhealthy").tap();
  await all(page);
  await context.close();
});

test("a faded region can still be pressed", async ({ page }) => {
  await openMap(page, "/map", { theme: "light" });
  await level(page, "Unhealthy").click();
  await painted(page, "johor", colour("good", 0.25));
  await expect(mapName(page, "Johor")).toHaveCount(0);
  const [x, y] = await page
    .locator('[data-testid="map-leader"][data-leader-id="johor"]')
    .evaluate((line) => ["x1", "y1"].map((name) => Number(line.getAttribute(name))));
  const map = (await page.getByTestId("map-shell").boundingBox())!;
  await page.mouse.click(map.x + x, map.y + y);
  await expect(regionPanel(page)).toContainText("Johor");
  await mapReady(page);
  // The open region has its name, although its level is not the one that is held.
  await expect(mapName(page, "Johor")).toBeVisible();
  await expect(pressed(page)).toHaveText(/^Unhealthy/);
});

test("Escape closes the list, then the region, then lets the level go", async ({ page }) => {
  await openMap(page, "/map#region=sabah", { theme: "light" });
  await level(page, "Good").click();
  await listRow(page, "Kedah");
  await page.keyboard.press("Escape");
  await expect(page.getByTestId("list-panel")).toHaveCount(0);
  await expect(regionPanel(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(regionPanel(page)).toHaveCount(0);
  await expect(pressed(page)).toHaveText(/^Good/);
  await page.keyboard.press("Escape");
  await expect(pressed(page)).toHaveCount(0);
  await mapReady(page);
  await all(page);
});

test("a level that no region has any more lets go", async ({ page }) => {
  await openMap(page, "/map", { theme: "light" });
  await level(page, "Hazardous").click();
  await painted(page, "perak", colour("unhealthy", 0.25));
  // An hour earlier no region is at that level.
  const time = page.getByRole("slider", { name: "Observation time" });
  await time.press("ArrowLeft");
  await expect(level(page, "Hazardous")).toHaveCount(0);
  await expect(pressed(page)).toHaveCount(0);
  await painted(page, "perak", colour("unhealthy"));
  await time.press("ArrowRight");
  await expect(level(page, "Hazardous")).toBeVisible();
  await expect(pressed(page)).toHaveCount(0);
});

test("after the map lost and regained WebGL the same regions are faded", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openMap(page, "/map", { theme: "light" });
  await level(page, "Good").click();
  await painted(page, "perak", colour("unhealthy", 0.25));
  await loseContext(page);
  await restoreContext(page);
  await painted(page, "perak", colour("unhealthy", 0.25));
  await painted(page, "johor", colour("good"));
  // A choice made while there is no picture shows once it is back.
  await loseContext(page);
  await level(page, "Unhealthy").click();
  await restoreContext(page);
  await painted(page, "johor", colour("good", 0.25));
  await painted(page, "perak", colour("unhealthy"));
  expect(errors).toEqual([]);
});

test("with wind alone there is no key", async ({ page }) => {
  await openMap(page);
  const layers = page.getByRole("combobox", { name: "Map layers" });
  await level(page, "Good").click();
  await layers.selectOption("wind");
  await expect(key(page)).toHaveCount(0);
  await expect(mapNames(page)).toHaveCount(16);
  await layers.selectOption("combined");
  await expect(key(page)).toBeVisible();
  await expect(pressed(page)).toHaveCount(0);
});
