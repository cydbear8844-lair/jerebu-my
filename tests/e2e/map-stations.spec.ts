import type { Theme } from "../../src/lib/levels";
import { MAP_COLORS, MAP_INK } from "../../src/lib/map-colors";
import { REGIONS } from "../../src/lib/regions";
import type { Snapshot } from "../../src/lib/types";
import {
  colourAt,
  expect,
  keepMapPicture,
  LATEST,
  loseContext,
  mapReady,
  middleOf,
  openMap,
  paintedAt,
  regionPanel,
  restoreContext,
  test,
  type Page,
} from "./helpers";

/** Writes down, from the first frame on, how much ink is around the middle of a region. */
async function recordRing(page: Page, regionId: string, ink: string) {
  await page.addInitScript(
    ([id, color]) => {
      const seen: [number, number, string][] = [];
      Object.assign(window, { ringSeen: seen });
      const copy = document.createElement("canvas");
      copy.width = copy.height = 36;
      const context = copy.getContext("2d", { willReadFrequently: true })!;
      const wanted = [1, 3, 5].map((at) => parseInt(color.slice(at, at + 2), 16));
      let before = 0;
      requestAnimationFrame(function look(now) {
        requestAnimationFrame(look);
        const line = document.querySelector(`[data-testid="map-leader"][data-leader-id="${id}"]`);
        const canvas = document.querySelector<HTMLCanvasElement>(".maplibregl-canvas");
        if (now - before < 40 || !canvas || !line?.getAttribute("x1")) return;
        before = now;
        const scale = canvas.width / canvas.clientWidth;
        const [x, y] = ["x1", "y1"].map((name) => Number(line.getAttribute(name)) * scale - 18);
        context.clearRect(0, 0, 36, 36);
        context.drawImage(canvas, -x, -y);
        const { data } = context.getImageData(0, 0, 36, 36);
        let sum = 0;
        for (let i = 0; i < data.length; i += 4) {
          // The dot itself is there all the time.
          if (Math.hypot(((i / 4) % 36) - 18, Math.floor(i / 144) - 18) < 6) continue;
          if (wanted.every((part, at) => Math.abs(part - data[i + at]) < 90)) sum++;
        }
        seen.push([now, sum, data.slice(0, 3).join()]);
      });
    },
    [regionId, ink],
  );
}
/** When there was more ink than at rest, and for how long the looks went on, in milliseconds. */
const ringSeen = (page: Page) =>
  page.evaluate(() => {
    const all = (window as unknown as { ringSeen: [number, number, string][] }).ringSeen;
    const [, rest, corner] = all.at(-1) ?? [0, 0, ""];
    // The first looks are at a map without its regions.
    const drawn = all.slice(all.findIndex((look) => look[2] === corner));
    const start = drawn[0]?.[0] ?? 0;
    return {
      at: drawn.filter(([, ink]) => ink > rest + 3).map(([time]) => time - start),
      for: (drawn.at(-1)?.[0] ?? 0) - start,
    };
  });

for (const [theme, width, height] of [
  ["light", 1440, 900],
  ["dark", 1024, 768],
  ["light", 390, 844],
] as [Theme, number, number][])
  test(`a region's station is a filled dot with a current reading and a hollow one without, ${theme} at ${width}`, async ({
    page,
  }) => {
    await keepMapPicture(page);
    await page.setViewportSize({ width, height });
    const response = await page.request.get(`/api/overview?at=${encodeURIComponent(LATEST)}`);
    const snapshot = (await response.json()) as Snapshot;
    await openMap(page, "/map", { theme });
    const distance = async (regionId: string, colour: string) => {
      const found = await paintedAt(page, regionId, 0);
      const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));
      return Math.max(...parts(found).map((part, i) => Math.abs(part - parts(colour)[i])));
    };
    let hollow = 0;
    for (const { id } of REGIONS) {
      const current = snapshot.summaries.find(({ regionId }) => regionId === id)!.value !== null;
      if (!current) hollow++;
      // The two stations of a region in the demo share one place, where the current one is on top.
      const [ink, ground] = [MAP_INK[theme], MAP_COLORS[theme].ground];
      await expect
        .poll(async () => (await distance(id, ink)) < (await distance(id, ground)), { message: id })
        .toBe(current);
    }
    expect(hollow).toBe(2);
  });

test("the ring plays twice when the map opens, and does not come back", async ({ page }) => {
  await keepMapPicture(page);
  await recordRing(page, "sabah", MAP_INK.light);
  await openMap(page, "/map", { theme: "light", opening: true });
  await expect
    .poll(async () => (await ringSeen(page)).for, { timeout: 15_000 })
    .toBeGreaterThan(7500);
  const { at } = await ringSeen(page);
  expect(at.length).toBeGreaterThan(5);
  expect(at.at(-1)! - at[0]).toBeLessThan(1700);
  // Two rings: it was gone in between.
  expect(at.some((time, i) => i > 0 && time - at[i - 1] > 150)).toBe(true);
});

test("a station without a current reading does not ring", async ({ page }) => {
  await keepMapPicture(page);
  await recordRing(page, "kelantan", MAP_INK.light);
  await openMap(page, "/map", { theme: "light", opening: true });
  await expect.poll(async () => (await ringSeen(page)).for).toBeGreaterThan(2500);
  expect((await ringSeen(page)).at).toEqual([]);
});

test("nothing rings while movement is paused", async ({ page }) => {
  await keepMapPicture(page);
  await recordRing(page, "sabah", MAP_INK.light);
  await openMap(page, "/map", { theme: "light", motion: "paused", opening: true });
  await expect.poll(async () => (await ringSeen(page)).for).toBeGreaterThan(2500);
  expect((await ringSeen(page)).at).toEqual([]);
});

test("a replay of the demo does not ring", async ({ page }) => {
  await keepMapPicture(page);
  await recordRing(page, "sabah", MAP_INK.light);
  await openMap(page, "/map", { theme: "light" });
  await expect.poll(async () => (await ringSeen(page)).for).toBeGreaterThan(2500);
  // Counted from here on, because each hour can give a region another colour.
  const spread = () =>
    page.evaluate(() => {
      const { ringSeen: seen } = window as unknown as { ringSeen: [number, number][] };
      const ink = seen.map(([, sum]) => sum);
      return { looks: ink.length, change: Math.max(...ink) - Math.min(...ink) };
    });
  await page.evaluate(() => {
    (window as unknown as { ringSeen: unknown[] }).ringSeen.length = 0;
  });
  await page.getByRole("button", { name: "Play hourly observations" }).click();
  await expect(page.getByRole("main")).not.toHaveAttribute("data-snapshot-at", LATEST);
  await expect.poll(async () => (await spread()).looks).toBeGreaterThan(80);
  expect((await spread()).change).toBeLessThanOrEqual(3);
});

test("a press on a dot opens its region, which has marks to press and no dots", async ({
  page,
}) => {
  await keepMapPicture(page);
  await openMap(page, "/map", { theme: "light" });
  const [x, y] = await middleOf(page, "sarawak");
  const map = (await page.getByTestId("map-shell").boundingBox())!;
  await page.mouse.click(map.x + x, map.y + y);
  await expect(regionPanel(page)).toContainText("Sarawak");
  await mapReady(page);
  const marks = page.locator("button.station-marker");
  await expect(marks).toHaveCount(2);
  for (const mark of await marks.all()) {
    const box = (await mark.boundingBox())!;
    expect([Math.round(box.width), Math.round(box.height)]).toEqual([44, 44]);
  }
  // Below the marks the map has only the colour of the region.
  const box = (await marks.first().boundingBox())!;
  const [left, top] = [box.x + 22 - map.x, box.y + 22 - map.y];
  expect(await colourAt(page, left, top)).toBe(await colourAt(page, left + 30, top + 30));
});

test("the dots come back with the map after its context was lost", async ({ page }) => {
  await keepMapPicture(page);
  await openMap(page, "/map", { theme: "light" });
  await expect.poll(() => paintedAt(page, "johor", 0)).not.toBe("#000000");
  const before = await paintedAt(page, "johor", 0);
  await loseContext(page);
  await restoreContext(page);
  await expect.poll(() => paintedAt(page, "johor", 0)).toBe(before);
  expect(before).not.toBe(await paintedAt(page, "johor"));
});
