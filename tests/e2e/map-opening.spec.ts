import { MAP_COLORS } from "../../src/lib/map-colors";
import {
  expect,
  keepMapPicture,
  mapName,
  mapReady,
  middleOf,
  open,
  paintedAt,
  regionPanel,
  test,
  type Page,
} from "./helpers";

const PERAK = "08";
/** Regions that are wide enough on the whole country for a look beside their middle. */
const WIDE = [
  "perlis",
  "kedah",
  "kelantan",
  "terengganu",
  "perak",
  "pahang",
  "selangor",
  "negeri-sembilan",
  "johor",
  "sarawak",
  "sabah",
];
const shell = (page: Page) => page.getByTestId("map-shell");
const visit = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name, exact: true })
    .click();

/** Writes down, on every frame, whether the opening runs, and when it began and ended. */
async function recordOpening(page: Page) {
  await page.addInitScript(() => {
    const seen = { frames: 0, playing: 0, began: 0, done: 0 };
    Object.assign(window, { openingSeen: seen });
    requestAnimationFrame(function look(now) {
      requestAnimationFrame(look);
      const map = document.querySelector<HTMLElement>("[data-testid=map-shell]");
      if (!map) return;
      seen.frames++;
      if (map.dataset.opening === "playing") seen.playing++;
      if (map.querySelector("[data-arriving=coming]")) seen.began ||= now;
      if (map.dataset.opening === "done") seen.done ||= now;
    });
  });
}
type Seen = { frames: number; playing: number; began: number; done: number };
const openingSeen = (page: Page) =>
  page.evaluate(() => (window as unknown as { openingSeen: Seen }).openingSeen);
const forget = (page: Page) =>
  page.evaluate(() =>
    Object.assign((window as unknown as { openingSeen: Seen }).openingSeen, {
      frames: 0,
      playing: 0,
    }),
  );
async function hadNoOpening(page: Page, when: string) {
  await mapReady(page);
  const { frames, playing } = await openingSeen(page);
  expect(frames, when).toBeGreaterThan(0);
  expect(playing, when).toBe(0);
}
/** The flight has begun and is not over yet. */
async function inFlight(page: Page) {
  await expect(shell(page)).toHaveAttribute("data-map-loaded", "true", { timeout: 15000 });
  await expect(shell(page)).toHaveAttribute("data-camera-state", "moving", { timeout: 10000 });
  await expect(shell(page)).toHaveAttribute("data-opening", "playing");
}
/** The map has not moved for half a second. */
async function standsStill(page: Page) {
  const before = await middleOf(page, "pahang");
  await page.waitForTimeout(500);
  expect(await middleOf(page, "pahang")).toEqual(before);
}

for (const [theme, width, height] of [
  ["light", 1440, 900],
  ["dark", 390, 844],
] as const)
  test(`a first visit ends at the visitor's region within five seconds, closed and marked, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await recordOpening(page);
    await open(page, "/map", { region: PERAK, fresh: true, theme });
    await mapReady(page);
    const { began, done } = await openingSeen(page);
    expect(began).toBeGreaterThan(0);
    expect(done - began).toBeGreaterThan(3000);
    expect(done - began).toBeLessThan(5000);
    await expect(page).toHaveURL(/\/map$/);
    await expect(regionPanel(page)).toHaveCount(0);

    const plate = mapName(page, "Probably near you: Perak");
    await expect(plate).toBeVisible();
    await expect(plate).toHaveText(/^Probably near you:\s*Perak\s*133$/);
    await expect(plate.locator("small")).toBeVisible();
    const [box, map] = [(await plate.boundingBox())!, (await shell(page).boundingBox())!];
    expect(box.x).toBeGreaterThanOrEqual(map.x);
    expect(box.x + box.width).toBeLessThanOrEqual(map.x + map.width);
    // Its neighbours are in sight around it.
    for (const id of ["kedah", "kelantan", "selangor", "pahang"]) {
      const [x, y] = await middleOf(page, id);
      expect([id, x > 0 && x < map.width && y > 0 && y < map.height]).toEqual([id, true]);
    }

    await page.getByRole("button", { name: "All Malaysia" }).click();
    await expect(mapName(page, "Perak")).toBeVisible();
    await mapReady(page);
    const [x, y] = await middleOf(page, "sabah");
    expect([x > 0 && x < map.width, y > 0 && y < map.height]).toEqual([true, true]);
  });

for (const [where, below] of [
  ["its name", 0],
  ["its land", 45],
] as const)
  test(`a tap in the middle of the opening opens the region under the finger, on ${where}, and the map does not fly on`, async ({
    page,
  }) => {
    await open(page, "/map", { region: PERAK, fresh: true });
    await inFlight(page);
    // Fast at first. Later the region is still where it was a moment ago.
    await page.waitForTimeout(700);
    await expect(shell(page)).toHaveAttribute("data-opening", "playing");
    const map = (await shell(page).boundingBox())!;
    const [x, y] = await middleOf(page, "pahang");
    await page.mouse.click(map.x + x, map.y + y + below);
    await expect(shell(page)).toHaveAttribute("data-opening", "done");
    await expect(regionPanel(page).getByRole("heading", { name: "Pahang" })).toBeVisible();
    await expect(page).toHaveURL(/#region=pahang$/);
    await mapReady(page);
    await standsStill(page);
    await page.getByRole("button", { name: "Close" }).click();
    await mapReady(page);
    await expect(mapName(page, "Perak")).toBeVisible();
  });

test("a tap while the regions arrive does the same", async ({ page }) => {
  await open(page, "/map", { fresh: true });
  await expect(page.locator(".map-label-layer")).toHaveAttribute("data-arriving", "coming", {
    timeout: 15000,
  });
  const map = (await shell(page).boundingBox())!;
  const [x, y] = await middleOf(page, "sarawak");
  await page.mouse.click(map.x + x + 12, map.y + y + 12);
  await expect(regionPanel(page).getByRole("heading", { name: "Sarawak" })).toBeVisible();
  await mapReady(page);
  await standsStill(page);
});

test("a key stops the flight where it is, and nothing is marked", async ({ page }) => {
  await open(page, "/map", { region: PERAK, fresh: true });
  await inFlight(page);
  await page.keyboard.press("Tab");
  await expect(shell(page)).toHaveAttribute("data-opening", "done");
  await standsStill(page);
  await expect(mapName(page, "Perak")).toBeVisible();
  await expect(shell(page)).toHaveAttribute("data-camera-state", "idle");
});

test("a second visit has no opening", async ({ page }) => {
  await recordOpening(page);
  await open(page, "/map", { region: PERAK, opening: true });
  await mapReady(page);
  expect((await openingSeen(page)).playing).toBeGreaterThan(0);
  await visit(page, "Home");
  await expect(shell(page)).toHaveCount(0);
  await forget(page);
  await visit(page, "Map");
  await hadNoOpening(page, "from Home");
  await page.reload();
  await hadNoOpening(page, "after a reload");
});

test("a region in the address has no opening, and counts as the first visit", async ({ page }) => {
  await recordOpening(page);
  await open(page, "/map#region=johor", { region: PERAK, opening: true });
  await expect(regionPanel(page)).toBeVisible();
  await page.getByRole("button", { name: "Close" }).click();
  await hadNoOpening(page, "closed");
  await expect(mapName(page, "Perak")).toBeVisible();
  await page.goto("about:blank");
  await page.goto("/map");
  await hadNoOpening(page, "without a region");
});

test("a view left earlier has no opening", async ({ page }) => {
  await recordOpening(page);
  await page.goto("/online.txt");
  await page.evaluate(() =>
    sessionStorage.setItem("jerebu-camera", JSON.stringify({ zoom: 6, untouched: false })),
  );
  await open(page, "/map", { region: PERAK, opening: true });
  await hadNoOpening(page, "kept view");
});

test("with blocked storage the opening plays once", async ({ page }) => {
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"])
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException("Blocked", "SecurityError");
        },
      });
  });
  await recordOpening(page);
  await page.setExtraHTTPHeaders({ "x-jerebu-test-region": PERAK });
  await page.goto("/map");
  await mapReady(page);
  expect((await openingSeen(page)).playing).toBeGreaterThan(0);
  await expect(mapName(page, "Probably near you: Perak")).toBeVisible();
  await visit(page, "Home");
  await expect(shell(page)).toHaveCount(0);
  await forget(page);
  await visit(page, "Map");
  await hadNoOpening(page, "from Home");
});

/** The time, a colour for each region, and whether the regions were still arriving. */
type Look = [number, number[][], boolean];
/** The colour below the middle of each region, on every frame in which one of them changed. */
async function recordColours(page: Page) {
  await keepMapPicture(page);
  await page.addInitScript((ids) => {
    const seen: Look[] = [];
    Object.assign(window, { coloursSeen: seen });
    const copy = document.createElement("canvas");
    copy.width = ids.length;
    copy.height = 1;
    const context = copy.getContext("2d", { willReadFrequently: true })!;
    requestAnimationFrame(function look(now) {
      requestAnimationFrame(look);
      const canvas = document.querySelector<HTMLCanvasElement>(".maplibregl-canvas");
      const lines = ids.map((id) =>
        document.querySelector(`[data-testid="map-leader"][data-leader-id="${id}"]`),
      );
      if (!canvas || !lines.every((line) => line?.getAttribute("x1"))) return;
      const scale = canvas.width / canvas.clientWidth;
      context.clearRect(0, 0, ids.length, 1);
      lines.forEach((line, i) => {
        const [x, y] = ["x1", "y1"].map((name) => Number(line!.getAttribute(name)) * scale);
        context.drawImage(canvas, Math.round(x), Math.round(y + 5 * scale), 1, 1, i, 0, 1, 1);
      });
      const { data } = context.getImageData(0, 0, ids.length, 1);
      const colours = ids.map((_, i) => [...data.slice(i * 4, i * 4 + 3)]);
      const arriving = Boolean(document.querySelector("[data-arriving]"));
      if (String(colours) !== String(seen.at(-1)?.[1])) seen.push([now, colours, arriving]);
    });
  }, WIDE);
}
const coloursSeen = (page: Page) =>
  page.evaluate(() => (window as unknown as { coloursSeen: Look[] }).coloursSeen);
const parts = (hex: string) => [1, 3, 5].map((at) => parseInt(hex.slice(at, at + 2), 16));

for (const theme of ["light", "dark"] as const)
  test(`no region ever shows the colour of another level, ${theme}`, async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await recordColours(page);
    await open(page, "/map", { opening: true, theme });
    await mapReady(page);
    const all = await coloursSeen(page);
    // The rings that follow pass over these points.
    const seen = all.filter(([, , arriving]) => arriving);
    const last: number[][] = [];
    for (const id of WIDE) last.push(parts(await paintedAt(page, id)));
    const ground = parts(MAP_COLORS[theme].ground);
    // How far a region has come from the ground to its own colour, and how far off that way it is.
    const progress = (now: number[], own: number[]) => {
      const way = own.map((part, i) => part - ground[i]);
      const length = way.reduce((sum, part) => sum + part * part, 0);
      const t = now.reduce((sum, part, i) => sum + (part - ground[i]) * way[i], 0) / length;
      return { t, off: Math.hypot(...now.map((part, i) => part - ground[i] - t * way[i])) };
    };
    const arrived: Record<string, number> = {};
    WIDE.forEach((id, i) => {
      let furthest = 0;
      let between = 0;
      // The first looks are at a map that has drawn nothing yet.
      const from = seen.findIndex(([, colours]) => progress(colours[i], last[i]).off < 4);
      for (const [time, colours] of seen.slice(from)) {
        const { t, off } = progress(colours[i], last[i]);
        expect(off, `${id} at ${time}: ${colours[i]}`).toBeLessThan(5);
        expect(t, `${id} goes back`).toBeGreaterThan(furthest - 0.05);
        furthest = Math.max(furthest, t);
        if (t > 0.1 && t < 0.9) between++;
      }
      // A slow browser draws the last region a picture later.
      const there = all
        .slice(all.indexOf(seen[from]))
        .find(([, colours]) => progress(colours[i], last[i]).t > 0.5);
      arrived[id] = there![0];
      // Firefox and WebKit draw few pictures a second here, without a graphics chip.
      expect(between, `${id} comes gradually`).toBeGreaterThan(0);
    });
    expect(arrived.perlis).toBeLessThan(arrived.perak);
    expect(arrived.perak).toBeLessThan(arrived.johor);
  });

for (const still of ["reduced motion", "the pause"])
  test(`${still} shows the whole country at once`, async ({ page }) => {
    if (still === "reduced motion") await page.emulateMedia({ reducedMotion: "reduce" });
    await recordOpening(page);
    await recordColours(page);
    await open(page, "/map", {
      region: PERAK,
      opening: true,
      theme: "light",
      motion: still === "the pause" ? "paused" : undefined,
    });
    await hadNoOpening(page, still);
    const map = (await shell(page).boundingBox())!;
    const [x] = await middleOf(page, "sabah");
    expect(x).toBeLessThan(map.width);
    await expect(mapName(page, "Perak")).toBeVisible();
    // Nothing between the ground and the full colour was ever painted.
    const seen = await coloursSeen(page);
    const last = seen.at(-1)![1];
    const ground = parts(MAP_COLORS.light.ground);
    for (const [, colours] of seen)
      colours.forEach((colour, i) => {
        if (String(colour) === "0,0,0") return;
        const near = [ground, last[i]].some(
          (full) => Math.max(...full.map((part, at) => Math.abs(part - colour[at]))) < 5,
        );
        expect(near, `${WIDE[i]}: ${colour}`).toBe(true);
      });
  });
