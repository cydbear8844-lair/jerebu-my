import {
  contrastFaults,
  expect,
  keepMapPicture,
  mapName,
  mapReady,
  open,
  paintedAt,
  sidewaysScroll,
  stillBoxes,
  test,
  type Page,
} from "./helpers";

const PERAK = "08";
const REGIONS = ["sarawak", "sabah", "pahang", "johor", "perak", "kedah"];
const openTheMap = (page: Page) => page.getByRole("link", { name: "Open the map", exact: true });
const drawing = (page: Page) => page.getByTestId("map-drawing");
const visit = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name, exact: true })
    .click();

type Seen = {
  /** How many page transitions the browser was asked for. */
  transitions: number;
  /** How long the drawing grows, and from which width to which. */
  grows: number;
  from: number;
  /** The frames of the map page, those with the drawing, and those with the entrance. */
  frames: number;
  drawn: number;
  entrance: number;
  /** What the map had painted in each region on the first frame that let it show through. */
  through: string[] | null;
  /** What of the map lay over the drawing, or could be pressed through it. */
  above: string[];
  /** When the page came, and when the opening ended. */
  came: number;
  done: number;
};
/** Writes down, on every frame, what the way to the map looks like. */
async function record(page: Page) {
  await keepMapPicture(page);
  await page.addInitScript((ids) => {
    const seen: Seen = {
      transitions: 0,
      grows: 0,
      from: 0,
      frames: 0,
      drawn: 0,
      entrance: 0,
      through: null,
      above: [],
      came: 0,
      done: 0,
    };
    Object.assign(window, { growthSeen: seen });
    const start = document.startViewTransition?.bind(document);
    if (start)
      document.startViewTransition = (...args) => {
        seen.transitions++;
        const transition = start(...args);
        // On a busy computer a look at each frame could miss it.
        transition.ready.then(noteGrowth, () => {});
        return transition;
      };
    const noteGrowth = () => {
      for (const { effect } of document.getAnimations())
        if (
          effect instanceof KeyframeEffect &&
          effect.pseudoElement === "::view-transition-group(malaysia-map)"
        ) {
          seen.grows = Number(effect.getTiming().duration);
          seen.from = parseFloat(String(effect.getKeyframes()[0].width));
        }
    };
    const copy = document.createElement("canvas");
    copy.width = copy.height = 1;
    const context = copy.getContext("2d", { willReadFrequently: true })!;
    const painted = (id: string) => {
      const canvas = document.querySelector<HTMLCanvasElement>(".maplibregl-canvas");
      const line = document.querySelector(`[data-testid="map-leader"][data-leader-id="${id}"]`);
      if (!canvas || !line?.getAttribute("x1")) return "nothing";
      const scale = canvas.width / canvas.clientWidth;
      const [x, y] = ["x1", "y1"].map((name) => Number(line.getAttribute(name)) * scale);
      context.clearRect(0, 0, 1, 1);
      context.drawImage(canvas, -Math.round(x), -Math.round(y + 5 * scale));
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
      return "#" + [r, g, b].map((part) => part.toString(16).padStart(2, "0")).join("");
    };
    requestAnimationFrame(function look(now) {
      requestAnimationFrame(look);
      const stage = document.querySelector("[data-testid=map-stage]");
      if (!stage) return;
      seen.frames++;
      seen.came ||= now;
      const cover = stage.querySelector("[data-testid=map-drawing]");
      if (cover) {
        seen.drawn++;
        // The drawing lets presses through, so for this look it takes them.
        const style = (cover as HTMLElement).style;
        style.pointerEvents = "auto";
        const { left, top, width, height } = cover.getBoundingClientRect();
        for (const [x, y] of [
          [0.5, 0.5],
          [0.1, 0.05],
          [0.5, 0.05],
        ]) {
          const hit = document.elementFromPoint(left + width * x, top + height * y);
          if (hit && !cover.contains(hit)) seen.above.push(hit.outerHTML.slice(0, 120));
        }
        style.pointerEvents = "";
        // They would cross the buttons that appear.
        const words = cover.querySelector("p")!;
        if (cover.hasAttribute("data-leaving") && getComputedStyle(words).visibility !== "hidden")
          seen.above.push("the words in the fade");
      }
      if (stage.querySelector("[data-arriving=coming]")) seen.entrance++;
      if (seen.drawn && !seen.through && !(cover && getComputedStyle(cover).opacity === "1"))
        seen.through = ids.map(painted);
      if (stage.querySelector("[data-opening=done]")) seen.done ||= now;
    });
  }, REGIONS);
}
const recorded = (page: Page) =>
  page.evaluate(() => (window as unknown as { growthSeen: Seen }).growthSeen);
const forget = (page: Page) =>
  page.evaluate(() =>
    Object.assign((window as unknown as { growthSeen: Seen }).growthSeen, {
      transitions: 0,
      frames: 0,
      drawn: 0,
    }),
  );
async function changedAsBefore(page: Page, when: string) {
  await mapReady(page);
  const { frames, drawn, transitions } = await recorded(page);
  expect(frames, when).toBeGreaterThan(0);
  expect([when, drawn, transitions]).toEqual([when, 0, 0]);
}

for (const [width, height, theme] of [
  [1440, 900, "light"],
  [390, 844, "dark"],
] as const)
  test(`the small map grows into the map page and gives way to the real map, at ${width}`, async ({
    page,
  }) => {
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(String(error)));
    await page.setViewportSize({ width, height });
    await record(page);
    await open(page, "/", { theme });
    const small = page.getByTestId("still-map");
    // The link in the middle, with the drawing above it in view too: what is not in view cannot grow.
    await openTheMap(page).evaluate((link) => link.scrollIntoView({ block: "center" }));
    await stillBoxes(page);
    await expect(small).toBeInViewport();
    const { width: from } = (await small.boundingBox())!;
    await openTheMap(page).click();
    await mapReady(page);
    await expect(drawing(page)).toHaveCount(0);
    const seen = await recorded(page);
    expect(seen).toMatchObject({ transitions: 1, grows: 400 });
    expect(seen.from).toBeCloseTo(from, 0);
    expect(seen.drawn).toBeGreaterThan(0);
    // The map has its regions in colour before anyone can see through the drawing.
    const colours: string[] = [];
    for (const id of REGIONS) colours.push(await paintedAt(page, id));
    expect(seen.through).toEqual(colours);
    expect(seen.above).toEqual([]);
    expect(errors).toEqual([]);
  });

test("on a first visit the stations ring and the map flies on, without the entrance", async ({
  page,
}) => {
  await record(page);
  await open(page, "/", { region: PERAK, opening: true });
  await openTheMap(page).click();
  await mapReady(page);
  const { grows, entrance, came, done } = await recorded(page);
  expect([grows, entrance]).toEqual([400, 0]);
  expect(done - came).toBeGreaterThan(2500);
  await expect(mapName(page, "Probably near you: Perak")).toBeVisible();
});

test("a visit from the menu has no drawing over the map", async ({ page }) => {
  await record(page);
  await open(page, "/");
  await visit(page, "Map");
  await changedAsBefore(page, "from the menu");
});

test("a press on the tile that led elsewhere is forgotten", async ({ page }) => {
  await record(page);
  await open(page, "/");
  let answer = () => {};
  const held = new Promise<void>((resolve) => (answer = resolve));
  await page.route(/\/map\?_rsc/, async (route) => {
    await held;
    await route.continue().catch(() => {});
  });
  await openTheMap(page).click();
  await visit(page, "Places");
  await expect(page).toHaveURL(/\/places$/);
  answer();
  await page.unrouteAll({ behavior: "ignoreErrors" });
  await forget(page);
  await visit(page, "Map");
  await changedAsBefore(page, "after another page");
});

test("the readings are not loaded again", async ({ page }) => {
  await record(page);
  await open(page, "/");
  // What Home itself asks for.
  await page.waitForLoadState("networkidle");
  const asked: string[] = [];
  const answers: Promise<string>[] = [];
  page.on("response", (response) => {
    const url = new URL(response.url());
    if (/^\/(_next|vendor|data)\//.test(url.pathname) || url.pathname.startsWith("/icon")) return;
    asked.push(url.pathname);
    answers.push(response.text());
  });
  await openTheMap(page).click();
  await mapReady(page);
  expect((await recorded(page)).grows).toBe(400);
  expect(asked).toEqual(["/map"]);
  expect((await Promise.all(answers)).join()).not.toContain("Demo station");
});

test("reduced motion changes the page at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await record(page);
  await open(page, "/");
  await openTheMap(page).click();
  await changedAsBefore(page, "reduced motion");
});

test("the pause leaves the growth, which answers a press", async ({ page }) => {
  await record(page);
  await open(page, "/", { motion: "paused" });
  await openTheMap(page).evaluate((link) => link.scrollIntoView({ block: "center" }));
  await stillBoxes(page);
  await openTheMap(page).click();
  await mapReady(page);
  expect((await recorded(page)).grows).toBe(400);
  await expect(drawing(page)).toHaveCount(0);
});

test("Back returns to Home at the same place", async ({ page }) => {
  await record(page);
  await open(page, "/");
  await openTheMap(page).scrollIntoViewIfNeeded();
  const before = await page.evaluate(() => scrollY);
  expect(before).toBeGreaterThan(100);
  await openTheMap(page).click();
  await mapReady(page);
  await expect(drawing(page)).toHaveCount(0);
  await forget(page);
  await page.goBack();
  await expect(page.getByTestId("still-map")).toBeVisible();
  await expect.poll(() => page.evaluate(() => scrollY)).toBeCloseTo(before, -1);
  expect((await recorded(page)).transitions).toBe(0);
  await page.goForward();
  await changedAsBefore(page, "Forward");
});

for (const [width, height, language, theme] of [
  [1440, 900, "en", "dark"],
  [768, 1024, "bm", "light"],
  [390, 844, "en", "light"],
  [320, 640, "bm", "dark"],
] as const)
  test(`while the map is slow the drawing stays, says so and lets presses through, at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.route("**/data/malaysia-regions.geojson", () => {});
    await open(page, "/", { language, theme });
    await page.locator(".tile-malaysia-open").click();
    await expect(drawing(page)).toBeVisible();
    const waiting = drawing(page).getByText(/^(Loading|Memuatkan)/);
    await expect(waiting).toHaveCSS("opacity", "1");
    // Until then nothing moves on.
    await page.waitForTimeout(700);
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    expect(await contrastFaults(page, ".map-drawing")).toMatchObject({ faults: [], measured: 1 });
    const [stage, land, words] = await Promise.all(
      [
        page.getByTestId("map-stage"),
        drawing(page).getByTestId("still-map"),
        waiting,
        page.locator(".map-tools"),
      ].map(async (part) => (await part.boundingBox())!),
    );
    expect(land.x).toBeGreaterThanOrEqual(stage.x);
    expect(land.x + land.width).toBeLessThanOrEqual(stage.x + stage.width);
    expect(land.y).toBeGreaterThanOrEqual(words.y + words.height);
    expect(land.y + land.height).toBeLessThanOrEqual(stage.y + stage.height);
    const hit = await drawing(page).evaluate((cover) => {
      const { left, top, width, height } = cover.getBoundingClientRect();
      return cover.contains(document.elementFromPoint(left + width / 2, top + height / 2));
    });
    expect(hit).toBe(false);
    // For a screen reader there is one message, and no drawing.
    await expect(page.getByRole("status").filter({ hasText: /^(Loading|Memuatkan)/ })).toHaveCount(
      1,
    );
    await page.getByRole("button", { name: /^(List|Senarai)$/ }).click();
    const list = page.getByTestId("list-panel");
    await expect(list.getByRole("listitem")).toHaveCount(16);
    const over = await list.evaluate((panel) => {
      const { left, top, width } = panel.getBoundingClientRect();
      return panel.contains(document.elementFromPoint(left + width / 2, top + 20));
    });
    expect(over).toBe(true);
  });

test("the drawing goes with a map that cannot start", async ({ page }) => {
  await page.route("**/data/malaysia-regions.geojson", (route) => route.abort());
  await open(page, "/");
  await openTheMap(page).click();
  await expect(page.getByTestId("map-status")).toHaveText(
    "The map isn't available here. Choose a region from the list.",
  );
  await expect(drawing(page)).toHaveCount(0);
  await expect(page.getByTestId("list-panel").getByRole("listitem")).toHaveCount(16);
});
