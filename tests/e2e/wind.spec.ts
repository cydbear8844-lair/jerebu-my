import { writeFile } from "node:fs/promises";
import { MAP_INK } from "../../src/lib/map-colors";
import { WIND_COLOR_STOPS } from "../../src/lib/wind";
import {
  expect,
  LATEST as latest,
  mapCanvas,
  mapNames,
  mapPage,
  mapReady,
  nearMeCard,
  openMap,
  openRegion,
  regionPanel,
  sidewaysScroll,
  test,
  type Page,
} from "./helpers";

const canvas = (page: Page) => page.getByTestId("wind-canvas");
const layers = (page: Page) => page.getByRole("combobox", { name: "Map layers", exact: true });
const settings = (page: Page) => page.getByTitle("Wind settings");
const windLegend = (page: Page) => page.getByRole("group", { name: "Wind speed · km/h" });
const LINES = "The lines show where the wind blows. Choose Wind to see its speed.";
const withValue = /(\d+|No data)$/;
test.beforeEach(({ browserName }) => {
  // Alone, the slowest of these takes 43 of the usual 45 seconds there.
  if (browserName === "webkit") test.setTimeout(90_000);
});
test.afterEach(async ({ page }) => {
  await page.goto("about:blank");
});
async function ready(page: Page, mode = "wind") {
  await openMap(page);
  await layers(page).selectOption(mode);
  await expect(canvas(page)).toHaveAttribute("data-valid-at", latest);
  await mapReady(page);
}
async function setting(page: Page, label: string, value: string) {
  await settings(page).click();
  await page.getByRole("combobox", { name: label, exact: true }).selectOption(value);
  await settings(page).click();
  if (label === "Demo field")
    await expect(canvas(page)).toHaveAttribute("data-field-id", new RegExp(`demo-wind-${value}-`));
}
async function flow(page: Page) {
  await page.bringToFront();
  await mapCanvas(page).scrollIntoViewIfNeeded();
  const start = await canvas(page).evaluate((e) => Number(e.dataset.frames ?? 0));
  try {
    await expect
      .poll(() => canvas(page).evaluate((e) => Number(e.dataset.frames ?? 0)))
      .toBeGreaterThan(start + 2);
  } catch (cause) {
    throw new Error(JSON.stringify(await canvas(page).evaluate((e) => ({ ...e.dataset }))), {
      cause,
    });
  }
  return canvas(page).evaluate((e) => ({ ...e.dataset }));
}
async function pixels(page: Page) {
  return canvas(page).evaluate((e: HTMLCanvasElement) => {
    const data = e.getContext("2d")!.getImageData(0, 0, e.width, e.height).data;
    let nonempty = 0,
      checksum = 0;
    for (let i = 3; i < data.length; i += 4) {
      if (data[i] > 0) nonempty++;
      checksum = (checksum + data[i] * i) % 1000000007;
    }
    return { nonempty, checksum, width: e.width, height: e.height };
  });
}
for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
]) {
  test(`combined mode retains air-quality labels and legends at ${viewport.width}px`, async ({
    page,
  }) => {
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openMap(page);
    const map = await mapCanvas(page).elementHandle();
    const names = mapNames(page);
    const legend = page.getByTestId("map-legend");
    await expect(names).toHaveCount(16);
    const airValues = await names.allTextContents();
    expect(airValues.filter((text) => withValue.test(text))).toHaveLength(16);
    const airNote = (await legend.innerText()).trim();
    expect(airNote).toContain("Each region has the colour of its highest current station reading.");

    await layers(page).selectOption("combined");
    await expect(canvas(page)).toHaveAttribute("data-valid-at", latest);
    await flow(page);
    expect((await pixels(page)).nonempty).toBeGreaterThan(100);
    await expect(names).toHaveCount(16);
    expect(await names.allTextContents()).toEqual(airValues);
    await expect(legend).toBeVisible();
    await expect(page.getByText(LINES)).toBeVisible();
    await expect(windLegend(page)).toHaveCount(0);
    expect(await legend.innerText()).toContain(airNote);

    await layers(page).selectOption("wind");
    await expect(names).toHaveCount(16);
    await expect(names.filter({ hasText: withValue })).toHaveCount(0);
    await expect(legend).toHaveCount(0);
    await expect(windLegend(page)).toBeVisible();
    await flow(page);

    await layers(page).selectOption("air");
    await expect(canvas(page)).toHaveCount(0);
    await expect(names.filter({ hasText: withValue })).toHaveCount(16);
    expect(await names.allTextContents()).toEqual(airValues);
    expect(await mapCanvas(page).evaluate((element, original) => element === original, map)).toBe(
      true,
    );
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    expect(errors).toEqual([]);
  });
}
test("a first visit shows the wind over the colours, and a stored choice of air stays", async ({
  page,
}) => {
  await openMap(page, "/map", { fresh: true });
  await expect(layers(page)).toHaveValue("combined");
  await expect(canvas(page)).toHaveAttribute("data-valid-at", latest);
  await flow(page);
  await expect(mapNames(page).filter({ hasText: withValue })).toHaveCount(16);
  await expect(page.getByTestId("map-legend")).toBeVisible();
  expect(await page.evaluate(() => localStorage.getItem("jerebu-wind"))).toBeNull();
  await layers(page).selectOption("air");
  await page.reload();
  await mapReady(page);
  await expect(layers(page)).toHaveValue("air");
  await expect(canvas(page)).toHaveCount(0);
});

for (const theme of ["light", "dark"] as const)
  test(`over the colours the wind is one ink, and Wind keeps its five colours, ${theme}`, async ({
    page,
  }) => {
    /** Which of these colours the lines have, and how many percent of their pixels another one. */
    const found = (colors: string[]) =>
      canvas(page).evaluate((element: HTMLCanvasElement, wanted) => {
        const { width, height } = element;
        const { data } = element.getContext("2d")!.getImageData(0, 0, width, height);
        const near = new Set<string>();
        let all = 0;
        let others = 0;
        for (let i = 0; i < data.length; i += 4) {
          // The edge of a thin line is too faint to keep its colour exactly.
          if (data[i + 3] < 110) continue;
          all++;
          const match = wanted.find((color) =>
            [1, 3, 5].every(
              (at, part) => Math.abs(parseInt(color.slice(at, at + 2), 16) - data[i + part]) <= 16,
            ),
          );
          if (match) near.add(match);
          else others++;
        }
        // Firefox rounds a few pixels in a thousand further off, still as dark as the ink.
        return { near: [...near], others: Math.round((100 * others) / all) };
      }, colors);
    await openMap(page, "/map", { theme });
    await layers(page).selectOption("wind");
    await setting(page, "Demo field", "gradient");
    await flow(page);
    const stops = WIND_COLOR_STOPS[theme].map(([, color]) => color);
    await expect.poll(async () => (await found(stops)).near.length).toBeGreaterThanOrEqual(4);
    await layers(page).selectOption("combined");
    await flow(page);
    await expect.poll(() => found([MAP_INK[theme]])).toEqual({ near: [MAP_INK[theme]], others: 0 });
  });

test("wind that nobody asked for fails quietly: only the line below the map says so", async ({
  page,
}) => {
  await page.route("**/api/wind?*", (route) =>
    route.fulfill({ status: 503, json: { error: "Provider unavailable (test)" } }),
  );
  await openMap(page, "/map", { fresh: true });
  await expect(page.getByTestId("wind-status")).toContainText("Wind unavailable for this time");
  await expect(page.locator(".map-note")).toHaveCount(0);
  await layers(page).selectOption("wind");
  await expect(page.locator(".map-note")).toHaveText("Wind isn't available right now");
});

test("one open page asks for the wind once", async ({ page }) => {
  const asked: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/wind?")) asked.push(request.url());
  });
  await openMap(page, "/map", { fresh: true });
  await flow(page);
  await openRegion(page, "Sabah");
  await page.getByRole("button", { name: "Close", exact: true }).click();
  await mapReady(page);
  for (const mode of ["wind", "combined"]) await layers(page).selectOption(mode);
  await flow(page);
  expect(asked).toHaveLength(1);
});

test("cardinal flow, fixed speed colours, calm and masked fields", async ({ page }, info) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ready(page);
  await setting(page, "Demo field", "north");
  const north = await flow(page);
  expect(Number(north.motionY)).toBeGreaterThan(0);
  expect(Math.abs(Number(north.motionX))).toBeLessThan(0.001);
  const a = await pixels(page);
  expect(a.nonempty).toBeGreaterThan(500);
  await setting(page, "Demo field", "east");
  const east = await flow(page);
  expect(Number(east.motionX)).toBeLessThan(0);
  expect(Math.abs(Number(east.motionY))).toBeLessThan(0.001);
  await setting(page, "Demo field", "gradient");
  const gradient = await flow(page);
  expect(Number(gradient.fastStep)).toBeGreaterThan(Number(gradient.slowStep) * 1.4);
  await expect(windLegend(page)).toContainText("60+");
  await setting(page, "Demo field", "calm");
  await flow(page);
  expect(Number(await canvas(page).getAttribute("data-segments"))).toBe(0);
  expect((await pixels(page)).nonempty).toBe(0);
  await settings(page).click();
  await page.getByRole("button", { name: "Inspect wind", exact: true }).click();
  await mapCanvas(page).click({ position: { x: 500, y: 250 } });
  await expect(page.getByTestId("wind-sample")).toContainText("0.0 km/h · Calm");
  // Only the wind there: the press opens no region.
  await expect(regionPanel(page)).toHaveCount(0);
  await setting(page, "Demo field", "holes");
  await flow(page);
  expect((await pixels(page)).nonempty).toBeGreaterThan(100);
  await writeFile(
    info.outputPath("motion-metrics.json"),
    JSON.stringify({ north, east, gradient, a, errors }, null, 2),
  );
  expect(errors).toEqual([]);
});

test("timeline commits one matching wind hour and preserves independent animation pause", async ({
  page,
}) => {
  await ready(page, "combined");
  await flow(page);
  await expect(page.getByTestId("map-legend")).toBeVisible();
  await expect(page.getByText(LINES)).toBeVisible();
  await page.getByRole("button", { name: "Pause movement" }).click();
  await expect(canvas(page)).toHaveAttribute("data-running", "false");
  const staticPixels = await pixels(page);
  expect(staticPixels.nonempty).toBeGreaterThan(100);
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", latest);
  await page.getByRole("slider", { name: "Observation time" }).press("ArrowLeft");
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", "2026-09-21T03:00:00.000Z");
  await expect(canvas(page)).toHaveAttribute("data-valid-at", "2026-09-21T03:00:00.000Z");
  await expect(canvas(page)).toHaveAttribute("data-running", "false");
  await page.getByRole("button", { name: "Start movement" }).click();
  await flow(page);
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", "2026-09-21T03:00:00.000Z");
  await page.getByRole("button", { name: "Latest available", exact: true }).click();
  await expect(canvas(page)).toHaveAttribute("data-valid-at", latest);
});

test("Near Me, region transitions, wheel zoom and Back retain one wind map", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 3, longitude: 101.5, accuracy: 25 });
  await ready(page);
  await flow(page);
  await mapCanvas(page).evaluate((e) => (e.dataset.windIdentity = "persistent"));
  await page.getByRole("button", { name: "Near me", exact: true }).click();
  await expect(page.getByRole("button", { name: "Near me", exact: true })).toHaveAttribute(
    "data-location-phase",
    "flight",
  );
  await expect(canvas(page)).toHaveAttribute("data-running", "false");
  await expect(page.getByRole("button", { name: "Near me", exact: true })).toHaveAttribute(
    "data-location-phase",
    "settled",
  );
  await flow(page);
  await expect(nearMeCard(page)).toContainText("not a reading at your location");
  await page.getByRole("button", { name: "Dismiss location result" }).click();
  for (const name of ["Selangor", "Sabah", "Putrajaya"]) {
    await openRegion(page, name);
    await expect(page).toHaveURL(`/map#region=${name.toLowerCase()}`);
    const panel = (await regionPanel(page).boundingBox())!;
    for (const tool of [layers(page), settings(page)]) {
      const box = (await tool.boundingBox())!;
      expect(box.x + box.width).toBeLessThanOrEqual(panel.x + 1);
    }
    await flow(page);
    await expect(mapCanvas(page)).toHaveAttribute("data-wind-identity", "persistent");
    await expect(canvas(page)).toHaveCount(1);
    await page.goBack();
    await expect(page).toHaveURL(/\/map$/);
    await expect(regionPanel(page)).toHaveCount(0);
  }
  const map = mapCanvas(page);
  await map.scrollIntoViewIfNeeded();
  await map.hover({ position: { x: 600, y: 250 } });
  await page.mouse.wheel(0, -400);
  await expect(page.getByTestId("map-shell")).toHaveAttribute("data-camera-state", "idle");
  await flow(page);
  await expect(map).toHaveCount(1);
});

test("repeated toggles, offscreen pause and presentation controls do not fetch per frame", async ({
  page,
}) => {
  let requests = 0;
  page.on("request", (r) => {
    if (r.url().includes("/api/wind?")) requests++;
  });
  await ready(page);
  await flow(page);
  const before = requests;
  await settings(page).click();
  await page.getByRole("checkbox", { name: "Wind-speed shading" }).check();
  await page.getByRole("combobox", { name: "Rendering density" }).selectOption("low");
  await page.getByRole("slider", { name: "Trail opacity" }).fill("0.6");
  await settings(page).click();
  await flow(page);
  expect(requests).toBe(before);
  // Scrolled away, below the end of the page.
  await page.setViewportSize({ width: 1440, height: 320 });
  await page.getByRole("contentinfo").scrollIntoViewIfNeeded();
  await expect(canvas(page)).toHaveAttribute("data-running", "false");
  await page.setViewportSize({ width: 1440, height: 900 });
  await mapCanvas(page).scrollIntoViewIfNeeded();
  for (let i = 0; i < 4; i++) {
    await layers(page).selectOption("air");
    await expect(canvas(page)).toHaveCount(0);
    await layers(page).selectOption("wind");
    await expect(canvas(page)).toHaveCount(1);
  }
  await flow(page);
  await expect(mapCanvas(page)).toHaveCount(1);
  expect(requests).toBeLessThanOrEqual(before + 4);
});

test("real-source failure stays unavailable without demo fallback", async ({ page }) => {
  await page.route("**/api/wind?*", async (route) => {
    if (new URL(route.request().url()).searchParams.get("source") === "open-meteo")
      await route.fulfill({ status: 503, json: { error: "Provider unavailable (test)" } });
    else await route.continue();
  });
  await ready(page);
  await setting(page, "Wind source", "open-meteo");
  await expect(page.getByTestId("wind-status")).toContainText("Wind unavailable for this time");
  await expect(canvas(page)).toHaveAttribute("data-valid-at", "");
  await expect(page.getByTestId("wind-status")).not.toContainText("SYNTHETIC DEMO WIND");
});

test("rapid historical changes hide pending wind and reject an obsolete response", async ({
  page,
}) => {
  await ready(page);
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/wind?*", async (route) => {
    if (new URL(route.request().url()).searchParams.get("at") === "2026-09-21T03:00:00.000Z") {
      const response = await route.fetch();
      await held;
      try {
        await route.fulfill({ response });
      } catch {
        /* The superseded browser request may already be aborted. */
      }
    } else await route.continue();
  });
  const slider = page.getByRole("slider", { name: "Observation time" });
  await slider.press("ArrowLeft");
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", "2026-09-21T03:00:00.000Z");
  await expect(canvas(page)).toHaveAttribute("data-valid-at", "");
  await slider.press("ArrowLeft");
  await expect(canvas(page)).toHaveAttribute("data-valid-at", "2026-09-21T02:00:00.000Z");
  release();
  await flow(page);
  await expect(page.getByTestId("wind-status")).toHaveAttribute(
    "data-wind-valid-at",
    "2026-09-21T02:00:00.000Z",
  );
});

test("reduced motion uses static arrows; phone controls and BM remain usable", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  // Nothing moves, so there is nothing to pause, and the line below the map says why.
  const pause = page.getByRole("button", { name: /movement$|gerakan$/ });
  await expect(pause).toHaveCount(0);
  await expect(page.getByTestId("wind-status")).toContainText(
    "Still arrows show where the wind blows",
  );
  await expect(canvas(page)).toHaveAttribute("data-running", "false");
  await expect.poll(async () => (await pixels(page)).nonempty).toBeGreaterThan(100);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await page.getByRole("button", { name: "BM", exact: true }).click();
  await expect(page.getByRole("combobox", { name: "Lapisan peta", exact: true })).toBeVisible();
  await expect(pause).toHaveCount(0);
  await expect(page.getByTestId("wind-status")).toContainText(
    "Anak panah pegun menunjukkan arah angin",
  );
  await page.getByRole("combobox", { name: "Lapisan peta", exact: true }).selectOption("air");
  await expect(canvas(page)).toHaveCount(0);
});

test("normal-motion layout and WebGL evidence at required viewport sizes", async ({
  page,
}, info) => {
  await ready(page);
  const performance: Record<string, unknown> = {};
  for (const [width, height] of [
    [1440, 900],
    [1920, 1080],
    [1024, 768],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    await page.getByRole("button", { name: "All Malaysia", exact: true }).click();
    const metrics = await flow(page);
    const a = await pixels(page);
    await flow(page);
    const b = await pixels(page);
    expect(a.checksum).not.toBe(b.checksum);
    expect(a.nonempty).toBeGreaterThan(100);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    performance[String(width)] = { metrics, texture: a };
  }
  await writeFile(info.outputPath("performance.json"), JSON.stringify(performance, null, 2));
});
