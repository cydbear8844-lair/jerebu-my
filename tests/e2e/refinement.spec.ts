import { writeFile } from "node:fs/promises";
import { REGIONS } from "../../src/lib/regions";
import {
  expect,
  LATEST as latest,
  listRow,
  mapCanvas,
  mapName,
  mapNames,
  mapPage,
  mapReady,
  nearMe,
  nearMeCard,
  nearMeStation,
  open,
  openMap,
  openRegion,
  ready as pageReady,
  regionPanel,
  sidewaysScroll,
  test,
  type Page,
} from "./helpers";

test.use({ video: "retain-on-failure" });

async function ready(page: Page) {
  await openMap(page);
  await expect(page.getByTestId("hour-available").first()).toBeAttached();
}
const kept = (page: Page) => page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
const camera = (page: Page) =>
  page.evaluate(() => JSON.parse(sessionStorage.getItem("jerebu-camera") ?? "null"));
const nearMeButton = (page: Page) => page.getByRole("button", { name: "Near me", exact: true });

test("normal motion: acquisition ping precedes real camera travel and settles once", async ({
  page,
  context,
}, info) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ longitude: 101.5, latitude: 3.0, accuracy: 25 });
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await ready(page);
  await page.evaluate(() => {
    const phases: { phase: string; t: number }[] = [];
    Object.assign(window, { refinementPhases: phases });
    window.addEventListener("jerebu:location-phase", (event) =>
      phases.push({ phase: (event as CustomEvent).detail.phase, t: performance.now() }),
    );
  });
  const storage = await kept(page);
  await nearMe(page);
  const phases = await page.evaluate(
    () =>
      (window as unknown as { refinementPhases: { phase: string; t: number }[] }).refinementPhases,
  );
  expect(phases.map((x) => x.phase)).toEqual(["ping", "flight", "settled"]);
  expect(phases[1].t - phases[0].t).toBeGreaterThanOrEqual(180);
  expect(phases[2].t - phases[1].t).toBeGreaterThan(750);
  await expect(page.getByRole("img", { name: "Your approximate location" })).toBeVisible();
  await expect(nearMeCard(page)).toContainText("Measured at");
  await expect(nearMeCard(page)).toContainText("not a reading at your location");
  expect(await kept(page)).toBe(storage);
  await writeFile(
    info.outputPath("location-sequence.json"),
    JSON.stringify({ phases, errors }, null, 2),
  );
  await page.getByRole("button", { name: "Dismiss location result" }).click();
  await expect(page.getByRole("img", { name: "Your approximate location" })).toHaveCount(0);
  await openRegion(page, "Selangor");
  await page.getByRole("button", { name: "Reset view", exact: true }).click();
  await mapReady(page);
  await page.goBack();
  await expect(regionPanel(page)).toHaveCount(0);
  await mapReady(page);
  expect(await kept(page)).toBe(storage);
  expect(errors).toEqual([]);
});

test("location error states, a second press that cancels, and outside Malaysia remain honest", async ({
  page,
  context,
}) => {
  await ready(page);
  const answerWith = (code: number | null) =>
    page.evaluate((failure) => {
      Object.assign(window, { geoCalls: 0 });
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition: (_ok: unknown, fail: (e: { code: number }) => void) => {
            (window as unknown as { geoCalls: number }).geoCalls++;
            if (failure !== null) queueMicrotask(() => fail({ code: failure }));
          },
        },
      });
    }, code);
  await answerWith(1);
  await nearMeButton(page).click();
  await expect(nearMeCard(page)).toContainText("permission denied");
  await answerWith(3);
  await nearMeButton(page).click();
  await expect(nearMeCard(page)).toContainText("timed out");
  await page.reload();
  await pageReady(page);
  await mapReady(page);
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ longitude: 151.2, latitude: -33.8 });
  await nearMeButton(page).click();
  await expect(nearMeCard(page)).toContainText("outside the mapped Malaysia");
  await expect(nearMeStation(page)).toHaveCount(0);

  await answerWith(null);
  const calls = () =>
    page.evaluate(() => (window as unknown as { geoCalls: number }).geoCalls) as Promise<number>;
  await nearMeButton(page).focus();
  await page.keyboard.press("Enter");
  const looking = page.getByRole("button", { name: "Locating… Cancel", exact: true });
  await expect(looking).toBeEnabled();
  await expect(looking).toBeFocused();
  await expect(looking).toHaveAttribute("aria-busy", "true");
  await page.keyboard.press("Enter");
  await expect(nearMeButton(page)).toBeFocused();
  await expect(nearMeButton(page)).toHaveAttribute("data-location-phase", "idle");
  await expect(nearMeCard(page)).toHaveCount(0);
  expect(await calls()).toBe(1);
  await nearMeButton(page).click();
  await page.getByRole("button", { name: "Dismiss location result" }).click();
  await expect(nearMeCard(page)).toHaveCount(0);
  await expect(nearMeButton(page)).toBeFocused();
  expect(await calls()).toBe(2);
});

test("one canvas survives region changes, and the time holds on other pages and on Back", async ({
  page,
}) => {
  await ready(page);
  const canvas = mapCanvas(page);
  await canvas.evaluate((c) => (c.dataset.identity = "original"));
  await page.getByRole("slider", { name: "Observation time" }).press("ArrowLeft");
  await expect(mapPage(page)).not.toHaveAttribute("data-snapshot-at", latest);
  const selected = (await mapPage(page).getAttribute("data-snapshot-at"))!;
  const row = await listRow(page, "Selangor");
  await page.getByRole("searchbox", { name: "Search places" }).fill("Selangor");
  await expect(page.getByTestId("list-panel").getByRole("listitem")).toHaveCount(1);
  await row.press("Enter");
  await expect(page).toHaveURL("/map#region=selangor");
  await expect(canvas).toHaveAttribute("data-identity", "original");
  await page.goBack();
  await expect(regionPanel(page)).toHaveCount(0);
  await expect(canvas).toHaveAttribute("data-identity", "original");
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", selected);
  for (const name of ["Sabah", "Sarawak", "Putrajaya"]) await openRegion(page, name);
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveAttribute("data-identity", "original");
  // The same hour on the region's own page.
  const inPanel = await regionPanel(page)
    .getByText(/^Highest of /)
    .innerText();
  await page.getByRole("link", { name: "See details of Putrajaya" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Putrajaya");
  await expect(page.getByTestId("reading")).toContainText(inPanel);
  await expect(page.getByTestId("history-chart")).toBeVisible();
  await page.goBack();
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", selected);
  await expect(regionPanel(page)).toContainText("Putrajaya");
  await page.reload();
  await pageReady(page);
  await mapReady(page);
  await expect(regionPanel(page)).toContainText("Putrajaya");
});

test("pan and zoom camera restore on Back, pending replay cannot replace a newer location", async ({
  page,
  context,
  request,
}) => {
  await ready(page);
  await page.getByRole("button", { name: "All Malaysia", exact: true }).click();
  await expect.poll(() => camera(page)).not.toBeNull();
  const original = await camera(page);
  await page.getByRole("button", { name: "Zoom in", exact: true }).click();
  await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(original.zoom + 0.5);
  const canvas = (await mapCanvas(page).boundingBox())!;
  await page.mouse.move(canvas.x + canvas.width * 0.45, canvas.y + canvas.height * 0.4);
  await page.mouse.down();
  await page.mouse.move(canvas.x + canvas.width * 0.5, canvas.y + canvas.height * 0.45, {
    steps: 8,
  });
  await page.mouse.up();
  await expect.poll(async () => (await camera(page)).center[0]).not.toBe(original.center[0]);
  await mapReady(page);
  const before = await camera(page);
  const names = () =>
    mapNames(page).evaluateAll((elements) =>
      elements.map((e) => [e.textContent, Math.round(e.getBoundingClientRect().x)]),
    );
  const seen = await names();
  await openRegion(page, "Selangor");
  await page.goBack();
  await expect(regionPanel(page)).toHaveCount(0);
  await mapReady(page);
  await expect.poll(async () => (await camera(page)).zoom).toBeCloseTo(before.zoom, 3);
  await expect.poll(async () => (await camera(page)).center[0]).toBeCloseTo(before.center[0], 3);
  await expect.poll(names).toEqual(seen);
  const payload = await (await request.get("/api/overview?at=2026-09-20T04:00:00.000Z")).json();
  let release!: () => void;
  let intercepted!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  const received = new Promise<void>((resolve) => {
    intercepted = resolve;
  });
  await page.route("**/api/overview?at=*", async (route) => {
    intercepted();
    await held;
    await route.fulfill({ json: payload }).catch(() => {});
  });
  await page
    .getByRole("slider", { name: "Observation time" })
    .fill(String(Date.parse(payload.asOf)));
  await received;
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 3.139, longitude: 101.6869 });
  await nearMeButton(page).click();
  release();
  await expect(nearMeButton(page)).toHaveAttribute("data-location-phase", "settled");
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", latest);
  await expect(nearMeCard(page)).toContainText("Measured at");
});

test("timeline commits snapshot data and time together, keyboard, drag, speeds and range stop", async ({
  page,
  request,
}) => {
  await ready(page);
  const slider = page.getByRole("slider", { name: "Observation time" });
  const timeline = page.getByRole("region", { name: "Observation timeline" });
  const target = "2026-09-20T04:00:00.000Z";
  const expected = await (await request.get(`/api/overview?at=${target}`)).json();
  let release!: () => void;
  const held = new Promise<void>((resolve) => {
    release = resolve;
  });
  await page.route("**/api/overview?at=*", async (route) => {
    await held;
    await route.continue();
  });
  await slider.fill(String(Date.parse(target)));
  await expect(timeline.getByRole("status")).toContainText("Loading");
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", latest);
  release();
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", target);
  await expect(page.getByTestId("map-time")).toHaveText("20 Sept 2026, 12:00 MYT");
  const summaries: { regionId: string; value: number | null }[] = expected.summaries;
  expect(summaries).toHaveLength(16);
  for (const { regionId, value } of summaries) {
    const name = REGIONS.find(({ id }) => id === regionId)!.name;
    await expect(await listRow(page, name)).toContainText(value === null ? "No data" : ` ${value}`);
    await expect(mapName(page, name)).toHaveText(`${name}${value ?? "No data"}`);
  }
  await page.getByRole("button", { name: "Close", exact: true }).click();
  expect(
    expected.observations.every(
      (o: { observedAt: string; fetchedAt: string }) =>
        Date.parse(o.observedAt) <= Date.parse(target) &&
        Date.parse(o.fetchedAt) <= Date.parse(target),
    ),
  ).toBe(true);
  await page.unroute("**/api/overview?at=*");
  await slider.press("End");
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", latest);
  await slider.press("ArrowLeft");
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", "2026-09-21T03:00:00.000Z");
  await page.getByRole("combobox", { name: "Playback speed" }).selectOption("2");
  await page.getByRole("button", { name: "Play hourly observations" }).click();
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", latest);
  await expect(page.getByRole("button", { name: "Play hourly observations" })).toBeVisible();
  await slider.scrollIntoViewIfNeeded();
  const box = (await slider.boundingBox())!;
  await page.mouse.move(box.x + box.width * 0.7, box.y + box.height / 2);
  await page.mouse.down();
  await page.mouse.move(box.x + box.width * 0.4, box.y + box.height / 2, { steps: 8 });
  await page.mouse.up();
  await expect(mapPage(page)).not.toHaveAttribute("data-snapshot-at", latest);
  await page.getByRole("button", { name: "Latest available", exact: true }).click();
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", latest);
});

test("earliest availability gap has no eligible location and region history cannot leak future rows", async ({
  page,
  context,
}) => {
  await ready(page);
  await page.getByRole("button", { name: "30d", exact: true }).click();
  const slider = page.getByRole("slider", { name: "Observation time" });
  await slider.press("Home");
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", "2026-08-22T04:00:00.000Z");
  await expect(page.getByTestId("hour-gap").first()).toBeAttached();
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 3.139, longitude: 101.6869 });
  await nearMeButton(page).click();
  await expect(nearMeCard(page)).toContainText("No station has a current reading");
  await page.getByRole("button", { name: "Latest available", exact: true }).click();
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", latest);
  await slider.fill(String(Date.parse("2026-09-20T04:00:00.000Z")));
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", "2026-09-20T04:00:00.000Z");
  await openRegion(page, "Selangor");
  await page.getByRole("link", { name: "See details of Selangor" }).click();
  await expect(page.getByTestId("history-chart")).toBeVisible();
  await page.getByRole("button", { name: "View data table" }).click();
  const table = page.getByRole("table");
  await expect(table).toBeVisible();
  expect(await table.getByRole("row").count()).toBeGreaterThan(1);
  await expect(page.getByTestId("tile-history")).toContainText("20 Sept 2026, 12:00");
  await expect(table).not.toContainText("21 Sept");
});

for (const [width, height] of [
  [1440, 900],
  [1920, 1080],
  [1024, 768],
  [390, 844],
]) {
  test(`composition and WebGL at ${width}x${height}`, async ({ page, context }) => {
    await page.setViewportSize({ width, height });
    await ready(page);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    await expect(mapNames(page)).toHaveCount(16);
    const overlaps = await mapNames(page).evaluateAll((elements) => {
      const labels = elements.map((e) => ({ id: e.textContent, r: e.getBoundingClientRect() }));
      const pairs: string[] = [];
      labels.forEach((a, i) =>
        labels.slice(i + 1).forEach((b) => {
          if (
            a.r.left < b.r.right &&
            a.r.right > b.r.left &&
            a.r.top < b.r.bottom &&
            a.r.bottom > b.r.top
          )
            pairs.push(`${a.id}/${b.id}`);
        }),
      );
      return pairs;
    });
    expect(overlaps).toEqual([]);
    if (width === 390) {
      await openRegion(page, "Labuan");
      await page.keyboard.press("Escape");
      await expect(regionPanel(page)).toHaveCount(0);
      await context.grantPermissions(["geolocation"]);
      await context.setGeolocation({ latitude: 3, longitude: 101.5, accuracy: 25 });
      await nearMe(page);
      await expect(nearMeCard(page)).toBeInViewport({ ratio: 1 });
      const station = (await nearMeStation(page).boundingBox())!;
      for (const name of ["Zoom in", "Zoom out", "Reset view"]) {
        const control = (await page.getByRole("button", { name, exact: true }).boundingBox())!;
        expect(
          station.y >= control.y + control.height ||
            station.y + station.height <= control.y ||
            station.x >= control.x + control.width ||
            station.x + station.width <= control.x,
          name,
        ).toBe(true);
      }
    }
  });
}

test("reduced motion and secondary-page skip target remain usable", async ({
  page,
  context,
  browserName,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await ready(page);
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 3.139, longitude: 101.6869 });
  await nearMe(page);
  const animation = (element: Element) => getComputedStyle(element).animationName;
  expect(await page.getByTestId("near-me-ring").evaluate(animation)).toBe("none");
  expect(await nearMeCard(page).evaluate(animation)).toBe("none");
  await openRegion(page, "Selangor");
  expect(await regionPanel(page).evaluate(animation)).toBe("none");
  await open(page, "/about");
  const skip = page.getByRole("link", { name: "Skip to content" });
  // Safari leaves links out of the Tab order until the visitor changes a setting.
  if (browserName === "webkit") await skip.focus();
  else await page.keyboard.press("Tab");
  await expect(skip).toBeFocused();
  await expect(skip).toBeInViewport();
  await page.keyboard.press("Enter");
  await expect(page.getByRole("main")).toBeFocused();
});
