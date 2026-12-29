import { expect, open, sidewaysScroll, stillBoxes, test, type Page } from "./helpers";

const HOME = { region: "14" };
const PAGES = [
  ["Home", "/"],
  ["a region", "/region/selangor"],
  ["a station", "/station/demo-selangor-a"],
] as const;

type Tile = { kind: string; arrival: string | null; seen: boolean; there: boolean };

/** Every tile: what it does, whether its top is in the window or above, and whether it shows. */
const tiles = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll<HTMLElement>(".tile")].map((tile): Tile => {
      const { opacity, transform } = getComputedStyle(tile);
      return {
        kind: tile.dataset.testid!,
        arrival: tile.dataset.arrival ?? null,
        seen: tile.getBoundingClientRect().top < innerHeight,
        there: opacity === "1" && transform === "none",
      };
    }),
  );
const waiting = async (page: Page) =>
  (await tiles(page)).filter(({ arrival }) => arrival === "waiting").map(({ kind }) => kind);
const absent = async (page: Page) =>
  (await tiles(page)).filter(({ there }) => !there).map(({ kind }) => kind);

/** Notes what each tile's own movement was. */
const watchTiles = (page: Page) =>
  page.addInitScript(() => {
    const moves: string[] = [];
    Object.assign(window, { jerebuMoves: moves });
    document.addEventListener(
      "transitionrun",
      ({ target, propertyName }) => {
        const tile = target as HTMLElement;
        if (!tile.matches(".tile")) return;
        const one = tile
          .getAnimations()
          .find((each) => (each as CSSTransition).transitionProperty === propertyName);
        const { duration, delay } = one!.effect!.getComputedTiming();
        const from = (one!.effect as KeyframeEffect).getKeyframes()[0][propertyName];
        moves.push(`${tile.dataset.testid} ${propertyName} ${from} ${duration} ${delay}`);
      },
      true,
    );
  });
const moves = (page: Page) =>
  page.evaluate(() => (window as unknown as { jerebuMoves: string[] }).jerebuMoves);

/** Two pictures later the page has looked at what is in view. */
const settle = (page: Page) =>
  page.evaluate(
    () =>
      new Promise((done) =>
        requestAnimationFrame(() => requestAnimationFrame(() => setTimeout(done))),
      ),
  );
/** Down to the end with the wheel, as a visitor goes. */
async function wheelDown(page: Page) {
  const { width, height } = page.viewportSize()!;
  await page.mouse.move(width - 40, height / 2);
  for (let turn = 0; turn < 60; turn++) {
    await page.mouse.wheel(0, height / 3);
    await page.waitForTimeout(60);
    const atEnd = await page.evaluate(
      () => scrollY + innerHeight >= document.documentElement.scrollHeight - 1,
    );
    if (atEnd) return;
  }
  throw new Error("The page has no end");
}

for (const [name, path] of PAGES)
  for (const [width, height] of [
    [390, 844],
    [768, 1024],
    [1080, 1920],
    [1440, 900],
  ])
    test(`tiles below the first screen of ${name} arrive once at ${width}`, async ({ page }) => {
      await page.setViewportSize({ width, height });
      await watchTiles(page);
      await open(page, path, HOME);
      await settle(page);
      const first = await tiles(page);
      const below = first.filter(({ seen, kind }) => !seen && kind !== "tile-advice");
      expect(await waiting(page)).toEqual(below.map(({ kind }) => kind));
      expect(await absent(page)).toEqual(await waiting(page));
      expect(first.find(({ kind }) => kind === "tile-advice")?.arrival ?? null).toBeNull();
      if (width === 390) expect(below.length).toBeGreaterThan(1);
      expect(await moves(page)).toEqual([]);

      await wheelDown(page);
      await expect.poll(() => absent(page)).toEqual([]);
      expect(await waiting(page)).toEqual([]);
      const seen = below.flatMap(({ kind }) => [
        `${kind} opacity 0 450 0`,
        `${kind} transform translateY(14px) 450 0`,
      ]);
      expect((await moves(page)).sort()).toEqual(seen.sort());

      // Up and down again repeats nothing.
      await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
      await settle(page);
      await wheelDown(page);
      expect((await moves(page)).length).toBe(seen.length);
    });

for (const [name, path] of PAGES)
  test(`waiting tiles of ${name} take their full room`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, path, HOME);
    await page.waitForLoadState("networkidle");
    expect((await waiting(page)).length).toBeGreaterThan(0);
    const heights = () =>
      page.evaluate(() => [
        document.documentElement.scrollHeight,
        ...[...document.querySelectorAll<HTMLElement>(".tile")].map(({ offsetTop }) => offsetTop),
      ]);
    const before = await heights();
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    // Everything arrives, and the page is where it was.
    await page.evaluate(() => scrollTo({ top: 1e6, behavior: "instant" }));
    await expect.poll(() => absent(page)).toEqual([]);
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await stillBoxes(page);
    expect(await heights()).toEqual(before);
  });

for (const [name, path] of PAGES)
  test(`the keyboard finds every tile of ${name} there`, async ({ page, browserName }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, path, HOME);
    await settle(page);
    expect((await waiting(page)).length).toBeGreaterThan(0);
    const reached = new Set<string>();
    for (let step = 0; step < 80; step++) {
      // This WebKit has no key that goes to links, so the focus moves there as Tab would move it.
      if (browserName === "webkit")
        await page.evaluate((at) => {
          const all = document.querySelectorAll<HTMLElement>(":is(.tile, footer) :is(a, button)");
          all[Math.min(at, all.length - 1)].focus();
        }, step);
      else await page.keyboard.press("Tab");
      const at = await page.evaluate(() => {
        const tile = document.activeElement?.closest<HTMLElement>(".tile");
        if (document.activeElement?.closest("footer")) return "end";
        return tile ? `${tile.dataset.testid} ${tile.dataset.arrival ?? "there"}` : "";
      });
      if (at === "end") break;
      if (at) reached.add(at);
    }
    expect(reached.size).toBeGreaterThan(2);
    expect([...reached].filter((one) => one.endsWith("waiting"))).toEqual([]);

    await page.reload();
    await settle(page);
    await page.locator("body").press("End");
    await expect
      .poll(async () => (await tiles(page)).filter(({ seen, there }) => seen && !there))
      .toEqual([]);
    await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
    await settle(page);
    for (let press = 0; press < 12; press++) {
      await page.keyboard.press("PageDown");
      await page.waitForTimeout(120);
    }
    await expect.poll(() => absent(page)).toEqual([]);
  });

for (const [name, path] of PAGES)
  test(`tiles of ${name} that arrive do not move the page`, async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, path, HOME);
    await stillBoxes(page);
    await settle(page);
    // A leap brings tiles to the top of the window that have not risen yet. Safari holds on to the
    // first thing in the window, and would scroll the page along with it.
    const places = await page.evaluate(async () => {
      const seen: [number, number][] = [];
      const end = document.documentElement.scrollHeight - innerHeight;
      for (let to = innerHeight; to < end; to += innerHeight) {
        window.scrollTo({ top: to, behavior: "instant" });
        const start = performance.now();
        while (performance.now() - start < 600)
          await new Promise((next) => requestAnimationFrame(next));
        seen.push([to, Math.round(scrollY)]);
      }
      return seen;
    });
    expect(places.length).toBeGreaterThan(0);
    for (const [to, at] of places) expect(at).toBe(to);
  });

test("another place on Home repeats nothing", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await watchTiles(page);
  await open(page, "/", HOME);
  await wheelDown(page);
  await expect.poll(() => absent(page)).toEqual([]);
  const before = await moves(page);
  expect(before.length).toBeGreaterThan(0);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  // One of them has no reading, and its tiles stand in another order.
  for (let step = 0; step < 5; step++) {
    await page.getByRole("button", { name: /^Next place/ }).click();
    await settle(page);
    expect(await waiting(page)).toEqual([]);
    expect(await absent(page)).toEqual([]);
  }
  expect(await moves(page)).toEqual(before);
});

test("tiles that the visitor's location brings are simply there", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 3.139, longitude: 101.687 });
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/", { region: null });
  await settle(page);
  const first = (await tiles(page)).map(({ kind }) => kind);
  expect(first).toContain("tile-levels");
  const waited = await waiting(page);
  await page.getByRole("button", { name: "Use my exact location" }).click();
  await expect(page.getByTestId("tile-around")).toBeAttached();
  await settle(page);
  const added = (await tiles(page)).filter(({ kind }) => !first.includes(kind));
  expect(added.map(({ kind }) => kind).sort()).toEqual(["tile-around", "tile-wind"]);
  for (const { arrival, there } of added)
    expect({ arrival, there }).toEqual({ arrival: null, there: true });
  // The others still have not been reached.
  expect(await waiting(page)).toEqual(waited.filter((kind) => kind !== "tile-levels"));
});

test("after Back, what is in view is simply there", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await watchTiles(page);
  await open(page, "/", HOME);
  await page.evaluate(() => scrollTo({ top: 1e6, behavior: "instant" }));
  await expect.poll(() => absent(page)).toEqual([]);
  const place = await page.evaluate(() => scrollY);
  const before = await moves(page);
  await page.getByRole("link", { name: "How this works" }).click();
  await page.waitForURL("**/about*");
  await page.goBack();
  await expect.poll(() => page.evaluate(() => scrollY)).toBe(place);
  await settle(page);
  expect(await absent(page)).toEqual([]);
  expect(await moves(page)).toEqual(before);
});

test("nothing waits with the pause or with reduced motion", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await watchTiles(page);
  await open(page, "/", HOME);
  await settle(page);
  expect((await waiting(page)).length).toBeGreaterThan(1);
  // Switched on while tiles wait.
  await page.emulateMedia({ reducedMotion: "reduce" });
  expect(await absent(page)).toEqual([]);
  await page.emulateMedia({ reducedMotion: "no-preference" });
  expect((await absent(page)).length).toBeGreaterThan(1);
  await page.getByRole("button", { name: "Pause movement" }).click();
  expect(await absent(page)).toEqual([]);
  await wheelDown(page);
  expect(await moves(page)).toEqual([]);
  // From the start.
  await page.reload();
  await settle(page);
  expect((await tiles(page)).filter(({ arrival }) => arrival)).toEqual([]);
});

test("a print has every tile", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/", HOME);
  await settle(page);
  expect((await absent(page)).length).toBeGreaterThan(1);
  await page.emulateMedia({ media: "print" });
  expect(await absent(page)).toEqual([]);
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  for (const [name, path] of PAGES)
    test(`${name} has no tile that waits`, async ({ page }) => {
      await page.goto(path);
      expect(await page.locator(".tile").count()).toBeGreaterThan(3);
      await expect(page.locator(".tile[data-arrival]")).toHaveCount(0);
    });
});
