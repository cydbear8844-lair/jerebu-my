import { expect, listRow, mapReady, open, openMap, PAGES, test, type Page } from "./helpers";

/** The animations and transitions that still move something, by the test id or name of what moves. */
const moving = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter(({ playState }) => playState === "running")
      .map((animation) => {
        const { target } = animation.effect as KeyframeEffect;
        const { iterations } = animation.effect!.getComputedTiming();
        return `${target?.getAttribute("data-testid") ?? target?.tagName} x${iterations}`;
      }),
  );

/** The sky of a page with a reading keeps moving, beside its pause button. So does the wind. */
const ENDLESS = /^(sky-haze|sky-disc)$/;

for (const [name, path] of PAGES) {
  test(`reduced motion shows the final state at once on ${name}`, async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    // Counts what starts, so that a short animation cannot slip by.
    await page.addInitScript(() => {
      const started: string[] = [];
      Object.assign(window, { jerebuStarted: started });
      for (const type of ["animationstart", "transitionstart"])
        document.addEventListener(
          type,
          (event) => {
            const { animationName, propertyName } = event as AnimationEvent & TransitionEvent;
            started.push(`${(event.target as Element).tagName} ${animationName ?? propertyName}`);
          },
          true,
        );
    });
    await open(page, path, { region: "14" });
    if (path === "/map") await mapReady(page);
    expect(await moving(page)).toEqual([]);
    await page.evaluate(() =>
      scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }),
    );
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    expect(await moving(page)).toEqual([]);
    expect(
      await page.evaluate(() => (window as unknown as { jerebuStarted: string[] }).jerebuStarted),
    ).toEqual([]);
  });

  test(`only the sky on ${name} still moves after five seconds`, async ({ page }) => {
    // Something that repeats without end while the page loads is gone before the checks below.
    await page.addInitScript(() => {
      const endless: string[] = [];
      Object.assign(window, { jerebuEndless: endless });
      document.addEventListener(
        "animationstart",
        ({ target, animationName }) => {
          const { animationIterationCount } = getComputedStyle(target as Element);
          const id = (target as Element).getAttribute("data-testid");
          if (animationIterationCount.includes("infinite")) endless.push(id ?? animationName);
        },
        true,
      );
    });
    await open(page, path, { region: "14" });
    if (path === "/map") await mapReady(page);
    // How long each one runs in all, its wait and its repeats included.
    const longest = await page.evaluate(() =>
      Math.max(
        0,
        ...document
          .getAnimations()
          .map(({ effect }) => Number(effect!.getComputedTiming().endTime))
          .filter((end) => end !== Infinity),
      ),
    );
    expect(longest).toBeLessThanOrEqual(5000);
    // The wind loads after the page, and its arrow turns then.
    await page.waitForLoadState("networkidle");
    // The usual pause of a second between two looks would leave out the last one.
    await expect
      .poll(async () => (await moving(page)).filter((one) => !one.endsWith("xInfinity")), {
        timeout: 5000,
        intervals: [250],
      })
      .toEqual([]);
    const endless = (await moving(page)).map((one) => one.split(" ")[0]);
    const started = await page.evaluate(
      () => (window as unknown as { jerebuEndless: string[] }).jerebuEndless,
    );
    for (const one of [...endless, ...started]) expect(one).toMatch(ENDLESS);
    // Whatever moves longer than that has its button.
    await expect(page.getByRole("button", { name: "Pause movement" })).toHaveCount(
      endless.length ? 1 : 0,
    );
  });
}

/** Notes every fade of a new page: what fades, and for how long. */
const watchFades = (page: Page) =>
  page.addInitScript(() => {
    const fades: { what: string; ms: number }[] = [];
    Object.assign(window, { jerebuFades: fades });
    document.addEventListener(
      "animationstart",
      ({ target, animationName }) => {
        if (animationName !== "page-fade-in") return;
        const element = target as Element;
        // From the style: when a picture comes late, the fade itself is already over and gone.
        fades.push({
          what: element.className,
          ms: parseFloat(getComputedStyle(element).animationDuration) * 1000,
        });
      },
      true,
    );
  });
const fades = (page: Page) =>
  page.evaluate(
    () => (window as unknown as { jerebuFades: { what: string; ms: number }[] }).jerebuFades,
  );

test("the content of a new page fades in shortly, and nothing else does", async ({ page }) => {
  await watchFades(page);
  await open(page, "/", { region: "14" });
  await page.getByRole("button", { name: "BM", exact: true }).click();
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await page.getByRole("button", { name: /^Theme/ }).click();
  expect(await fades(page)).toEqual([]);

  const link = page.getByRole("navigation", { name: "Main navigation" });
  await link.getByRole("link", { name: "Places" }).click();
  await expect(page.getByRole("heading", { name: "Places", level: 1 })).toBeVisible();
  await expect.poll(() => fades(page)).toHaveLength(1);
  await link.getByRole("link", { name: "Home" }).click();
  await expect(page.getByTestId("reading")).toBeVisible();
  await expect.poll(async () => (await fades(page)).length).toBeGreaterThan(1);
  await link.getByRole("link", { name: "Map" }).click();
  await mapReady(page);
  const seen = await fades(page);
  for (const { what, ms } of seen) {
    expect(what).toMatch(/^(places-body|sky-copy|place-tiles|place-below|map-head|map-below)$/);
    expect(ms).toBeGreaterThan(0);
    expect(ms).toBeLessThanOrEqual(200);
  }
  // Opening a region changes the address, but not the page.
  await (await listRow(page, "Johor")).click();
  await expect(page).toHaveURL("/map#region=johor");
  await page.waitForTimeout(500);
  expect(await fades(page)).toEqual(seen);
});

test("with reduced motion a new page is there at once", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await watchFades(page);
  await open(page, "/", { region: "14" });
  await page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name: "Places" })
    .click();
  await expect(page.getByRole("heading", { name: "Places", level: 1 })).toBeVisible();
  await page.waitForTimeout(500);
  expect(await fades(page)).toEqual([]);
});

const windCanvas = (page: Page) => page.locator("canvas[data-valid-at]");

test("the pause stops the wind here, on another page and on the next visit", async ({ page }) => {
  await openMap(page);
  await page.getByRole("combobox", { name: "Map layers" }).selectOption("wind");
  await expect(windCanvas(page)).toHaveAttribute("data-running", "true");
  await page.getByRole("button", { name: "Pause movement" }).click();
  await expect(windCanvas(page)).toHaveAttribute("data-suspended", "paused");
  await expect(page.locator("html")).toHaveAttribute("data-motion", "still");
  const link = page.getByRole("navigation", { name: "Main navigation" });
  await link.getByRole("link", { name: "Home" }).click();
  await expect(page.getByTestId("reading")).toBeVisible();
  await expect(page.locator("html")).toHaveAttribute("data-motion", "still");
  await page.goto("/map");
  await mapReady(page);
  await expect(windCanvas(page)).toHaveAttribute("data-suspended", "paused");
  await page.getByRole("button", { name: "Start movement" }).click();
  await expect(windCanvas(page)).toHaveAttribute("data-running", "true");
  await expect(page.locator("html")).not.toHaveAttribute("data-motion");
});

test("reduced motion switched on during a visit stops the wind and takes its button away", async ({
  page,
}) => {
  await openMap(page);
  await page.getByRole("combobox", { name: "Map layers" }).selectOption("wind");
  await expect(windCanvas(page)).toHaveAttribute("data-running", "true");
  await page.emulateMedia({ reducedMotion: "reduce" });
  await expect(windCanvas(page)).toHaveAttribute("data-running", "false");
  await expect(page.getByRole("button", { name: /movement$/ })).toHaveCount(0);
});

test("with reduced motion near me keeps its view when the list opens", async ({
  page,
  context,
}) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 5.98, longitude: 116.07, accuracy: 20 });
  await openMap(page);
  await page.getByRole("button", { name: "Near me", exact: true }).click();
  const position = page.getByRole("img", { name: "Your approximate location" });
  await expect(position).toBeInViewport();
  await mapReady(page);
  const before = (await position.boundingBox())!;
  await page.getByRole("button", { name: "List", exact: true }).click();
  const list = page.getByTestId("list-panel");
  await expect(list).toBeVisible();
  await mapReady(page);
  await expect(position).toBeInViewport();
  const after = (await position.boundingBox())!;
  // The same place on the map, though the list may move it aside.
  expect(Math.abs(after.y - before.y)).toBeLessThan(2);
  expect(after.x + after.width).toBeLessThan((await list.boundingBox())!.x);
});
