import { levelColor, type LevelId } from "../../src/lib/levels";
import { MAP_COLORS, mixColor } from "../../src/lib/map-colors";
import { REGIONS } from "../../src/lib/regions";
import {
  expect,
  keepMapPicture,
  listRow,
  mapName,
  mapNames,
  mapReady,
  openMap,
  paintedAt,
  regionPanel,
  test,
  type Page,
} from "./helpers";

const card = (page: Page) => page.getByTestId("peek-card");
/** The point of a region that the line to its name starts from, on the page. */
async function pointOf(page: Page, regionId: string) {
  const [x, y] = await page
    .locator(`[data-testid="map-leader"][data-leader-id="${regionId}"]`)
    .evaluate((line) => ["x1", "y1"].map((name) => Number(line.getAttribute(name))));
  const map = (await page.getByTestId("map-shell").boundingBox())!;
  return { x: map.x + x, y: map.y + y };
}
/** Where all names are. The box of a button leaves out the card, which is laid out on its own. */
const places = (page: Page) =>
  mapNames(page).evaluateAll((names) =>
    names.map((name) => {
      const { x, y, width, height } = name.getBoundingClientRect();
      return [name.getAttribute("data-label-id"), x, y, width, height].join(" ");
    }),
  );
const away = (page: Page) => page.getByRole("heading", { level: 1 }).hover();

for (const [width, height] of [
  [1024, 768],
  [1440, 900],
])
  test(`pointing at each region shows its card inside the map, and no name moves at ${width}`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    await page.setViewportSize({ width, height });
    await openMap(page);
    const before = await places(page);
    expect(before).toHaveLength(16);
    for (const { id, name } of REGIONS) {
      await away(page);
      await expect(card(page)).toHaveCount(0);
      const { x, y } = await pointOf(page, id);
      await page.mouse.move(x, y);
      await expect(card(page), id).toContainText(name);
      await expect(card(page), id).toHaveCSS("opacity", "1");
      const faults = await card(page).evaluate((element) => {
        const box = element.getBoundingClientRect();
        const stage = document.querySelector(".map-stage")!;
        const map = stage.querySelector(".map-shell")!.getBoundingClientRect();
        const found: string[] = [];
        // The plate and its rim are under it.
        const plate = element.parentElement!.getBoundingClientRect();
        if (
          box.left > plate.left - 4 ||
          box.top > plate.top - 4 ||
          box.right < plate.right + 4 ||
          box.bottom < plate.bottom + 4
        )
          found.push("leaves a part of the plate in sight");
        if (
          box.left < map.left ||
          box.top < map.top ||
          box.right > map.right ||
          box.bottom > map.bottom
        )
          found.push("reaches beyond the map");
        for (const tool of stage.querySelectorAll(".map-controls, .map-views, .map-tools > *")) {
          const other = tool.getBoundingClientRect();
          if (
            other.width &&
            box.left < other.right &&
            box.right > other.left &&
            box.top < other.bottom &&
            box.bottom > other.top
          )
            found.push(`lies under ${tool.className}`);
        }
        if (element.scrollWidth > element.clientWidth) found.push("is too narrow for its words");
        return found;
      });
      expect(faults, id).toEqual([]);
      expect(await places(page), id).toEqual(before);
    }
  });

test("a region that is pointed at rises, and the others step back", async ({ page }) => {
  await keepMapPicture(page);
  await openMap(page, "/map", { theme: "light" });
  const colour = (level: LevelId, strength: number) =>
    mixColor(MAP_COLORS.light.ground, levelColor(level, "light"), 0.6 * strength);
  const near = (found: string, wanted: string) =>
    Math.max(
      ...[1, 3, 5].map((at) =>
        Math.abs(parseInt(found.slice(at, at + 2), 16) - parseInt(wanted.slice(at, at + 2), 16)),
      ),
    ) <= 3;
  const { x, y } = await pointOf(page, "sarawak");
  await page.mouse.move(x, y);
  await expect
    .poll(async () => near(await paintedAt(page, "pahang"), colour("unhealthy", 0.6)))
    .toBe(true);
  expect(near(await paintedAt(page, "sarawak"), colour("moderate", 1))).toBe(true);
  await away(page);
  await expect
    .poll(async () => near(await paintedAt(page, "pahang"), colour("unhealthy", 1)))
    .toBe(true);
});

test("the pointer can move onto the card, and a press on it opens the region", async ({ page }) => {
  await openMap(page);
  const { x, y } = await pointOf(page, "sabah");
  await page.mouse.move(x, y);
  await expect(card(page)).toContainText("Sabah");
  await expect(card(page)).toHaveCSS("opacity", "1");
  const box = (await card(page).boundingBox())!;
  for (const [across, down] of [
    [0.5, 0.5],
    [0.9, 0.9],
    [0.1, 0.1],
  ]) {
    await page.mouse.move(box.x + box.width * across, box.y + box.height * down, { steps: 5 });
    await expect(card(page)).toContainText("Sabah");
  }
  await page.mouse.down();
  await page.mouse.up();
  await expect(page).toHaveURL("/map#region=sabah");
  await expect(regionPanel(page)).toBeVisible();
  await expect(card(page)).toHaveCount(0);
});

test("the card goes on Escape and comes back with the pointer", async ({ page }) => {
  await openMap(page);
  const { x, y } = await pointOf(page, "sarawak");
  await page.mouse.move(x, y);
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
  await away(page);
  await page.mouse.move(x, y);
  await expect(card(page)).toBeVisible();
});

test("focus in the list shows the same card, and Escape puts it away", async ({ page }) => {
  await openMap(page);
  const row = await listRow(page, "Sarawak");
  await mapReady(page);
  await row.focus();
  await expect(card(page)).toHaveText(
    /^Sarawak\s*80 IPU\s*Moderate\s*\d of \d stations reporting\s*Highest reading: 12:00\s*Press to open$/,
  );
  await expect(card(page)).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(card(page)).toHaveCount(0);
});

test("the card shows the number where the plates hide it", async ({ page }) => {
  await page.setViewportSize({ width: 1366, height: 768 });
  await openMap(page);
  await listRow(page, "Pahang");
  await mapReady(page);
  await expect(page.locator(".map-label-layer")).toHaveAttribute("data-compact", "true");
  await expect(mapName(page, "Pahang").locator("small")).toBeHidden();
  const { x, y } = await pointOf(page, "pahang");
  await page.mouse.move(x, y);
  await expect(card(page)).toContainText(/114 IPU\s*Unhealthy/);
  await expect(card(page)).toBeVisible();
});

test("on a phone one tap opens the region, and there is no card", async ({ browser, baseURL }) => {
  const context = await browser.newContext({
    baseURL,
    isMobile: true,
    hasTouch: true,
    viewport: { width: 390, height: 844 },
  });
  const page = await context.newPage();
  await openMap(page);
  // Counts every card that shows, however short.
  await page.evaluate(() => {
    const seen = ((window as unknown as { cards: number[] }).cards = []) as number[];
    new MutationObserver(() => {
      const shown = document.querySelector<HTMLElement>(".peek-card");
      if (shown?.offsetWidth) seen.push(shown.offsetWidth);
    }).observe(document.body, { childList: true, subtree: true });
  });
  const { x, y } = await pointOf(page, "sarawak");
  await page.touchscreen.tap(x, y);
  await expect(regionPanel(page)).toContainText("Sarawak");
  expect(await page.evaluate(() => (window as unknown as { cards: number[] }).cards)).toEqual([]);
  await context.close();
});

test("with wind alone there is no card and no number", async ({ page }) => {
  await openMap(page);
  await page.getByRole("combobox", { name: "Map layers" }).selectOption("wind");
  const { x, y } = await pointOf(page, "sarawak");
  await page.mouse.move(x, y);
  await expect(mapName(page, "Sarawak")).toHaveClass(/label-selected/);
  await expect(card(page)).toHaveCount(0);
  await expect(mapName(page, "Sarawak")).toHaveText("Sarawak");
});
