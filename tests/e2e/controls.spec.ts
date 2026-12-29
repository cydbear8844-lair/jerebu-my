import type { Page } from "@playwright/test";
import {
  controlFaults,
  expect,
  mapReady,
  nearMe,
  nearMeCard,
  open,
  openErrorScreen,
  openMap,
  PAGES,
  stillBoxes,
  test,
} from "./helpers";

for (const [width, height] of [
  [390, 844],
  [1440, 900],
] as const) {
  test.describe(`at ${width}`, () => {
    test.use({ viewport: { width, height }, contextOptions: { reducedMotion: "reduce" } });
    test.beforeEach(() => test.setTimeout(120_000));

    for (const [name, path] of PAGES)
      test(`every control of ${name} shows that it can be pressed`, async ({ page }) => {
        await open(page, path, { region: "14" });
        if (path === "/map" || path.startsWith("/station/")) await mapReady(page);
        const { faults, kinds } = await controlFaults(page);
        expect(faults).toEqual([]);
        expect(kinds).toBeGreaterThan(5);
      });

    test("every control beside an open region shows that it can be pressed", async ({ page }) => {
      await openMap(page, "/map#region=selangor");
      expect((await controlFaults(page)).faults).toEqual([]);
    });

    test("the controls that come with a press show that they can be pressed", async ({ page }) => {
      await openMap(page);
      await page.getByRole("combobox", { name: "Map layers" }).selectOption("wind");
      await page.locator(".wind-settings summary").click();
      await expect(page.getByRole("slider", { name: "Trail opacity" })).toBeVisible();
      // A press outside closes the settings, and the menu of the themes too.
      expect((await controlFaults(page, page.locator(".wind-tools"))).faults).toEqual([]);

      await page.context().grantPermissions(["geolocation"]);
      await page.context().setGeolocation({ latitude: 3.139, longitude: 101.687 });
      await openMap(page);
      await nearMe(page);
      expect((await controlFaults(page, nearMeCard(page))).kinds).toBeGreaterThan(1);
      expect((await controlFaults(page, nearMeCard(page))).faults).toEqual([]);

      await open(page, "/places");
      await page.getByRole("searchbox").fill("joh");
      const search = page.locator(".search-box");
      await expect(search.getByRole("button")).toBeVisible();
      expect((await controlFaults(page, search)).faults).toEqual([]);

      await open(page, "/region/selangor");
      await page.getByRole("button", { name: "Custom", exact: true }).click();
      const history = page.getByTestId("tile-history");
      await expect(history.locator('input[type="datetime-local"]').first()).toBeVisible();
      expect((await controlFaults(page, history)).faults).toEqual([]);

      await page.getByRole("button", { name: /^Theme: / }).click();
      expect((await controlFaults(page, page.getByRole("menu"))).kinds).toBeGreaterThan(0);
      expect((await controlFaults(page, page.getByRole("menu"))).faults).toEqual([]);
    });

    test("the way out of the error screen shows that it can be pressed", async ({ page }) => {
      await openErrorScreen(page);
      expect((await controlFaults(page, page.getByRole("main"))).faults).toEqual([]);
    });

    for (const [path, address] of [
      ["/", /\/map$/],
      ["/region/selangor", /\/map#region=selangor$/],
    ] as const)
      test(`a press beside the words of the small map on ${path} opens the map`, async ({
        page,
      }) => {
        const tile = page.locator(".tile", { has: page.locator(".tile-malaysia-open") });
        for (const [x, y] of [
          [0.25, 0.5],
          [0.9, 0.3],
        ]) {
          await page.goto("about:blank");
          await open(page, path);
          await tile.scrollIntoViewIfNeeded();
          const box = (await tile.boundingBox())!;
          await page.mouse.move(box.x + box.width * x, box.y + box.height * y);
          await page.mouse.down();
          // Longer than one picture, so that the look of a press is there when it ends.
          await page.waitForTimeout(80);
          await page.mouse.up();
          await expect(page).toHaveURL(address);
        }
      });
  });
}

test.describe("by finger", () => {
  test.use({ viewport: { width: 390, height: 844 }, hasTouch: true });

  test("a tap beside the words of the small map opens the map", async ({ page }) => {
    await open(page, "/");
    const tile = page.getByTestId("tile-malaysia");
    await tile.scrollIntoViewIfNeeded();
    await tile.tap({ position: { x: 60, y: 90 } });
    await expect(page).toHaveURL(/\/map$/);
  });
});

test.describe("with movement", () => {
  test.use({
    viewport: { width: 390, height: 844 },
    contextOptions: { reducedMotion: "no-preference" },
  });

  const KINDS = [
    ".sky-button",
    ".sky-motion",
    ".place-arrow",
    ".tile-button",
    ".tile-link",
    ".map-button",
    ".map-close",
    ".place-save",
  ];

  test("what a control holds gives under a press, and the control does not", async ({ page }) => {
    test.setTimeout(120_000);
    const seen = new Set<string>();
    for (const path of [
      "/",
      "/places",
      "/region/selangor",
      "/station/demo-selangor-a",
      "/map#region=selangor",
      "/nowhere",
    ]) {
      await page.goto("about:blank");
      await open(page, path, { region: "14" });
      if (path.startsWith("/map") || path.startsWith("/station/")) await mapReady(page);
      if (path.startsWith("/map")) await expect(page.locator(".map-close").first()).toBeVisible();
      const loose = await page.locator(`:is(${KINDS}):not(select)`).evaluateAll((controls) =>
        controls
          .filter(({ childNodes: [first, ...more] }) => {
            return more.length > 0 || !(first as Element).classList?.contains("press");
          })
          .map(({ outerHTML }) => outerHTML.slice(0, 160)),
      );
      expect(loose, path).toEqual([]);

      // The presses must not open anything.
      await page.evaluate(() =>
        window.addEventListener(
          "click",
          (event) => {
            event.preventDefault();
            event.stopPropagation();
          },
          true,
        ),
      );
      for (const kind of KINDS) {
        const control = page
          .locator(`${kind}:not(select, [aria-disabled="true"])`)
          .filter({ visible: true })
          .first();
        if (seen.has(kind) || !(await control.count())) continue;
        seen.add(kind);
        const box = () =>
          control.evaluate((element) => JSON.stringify(element.getBoundingClientRect()));
        const scale = () =>
          control.evaluate((element) => getComputedStyle(element.firstElementChild!).scale);
        await control.hover();
        // The hover can be the first look at its tile.
        await stillBoxes(page);
        const before = await box();
        expect(await scale(), kind).toBe("none");
        await page.mouse.down();
        await expect.poll(scale, { message: kind }).toBe("0.94");
        expect(await box(), kind).toBe(before);
        await page.mouse.up();
        await expect.poll(scale, { message: kind }).toBe("none");
        expect(await box(), kind).toBe(before);
      }
    }
    expect([...seen].sort()).toEqual([...KINDS].sort());
  });

  /** Presses it, and tells how long what then moves inside `within` takes. */
  const movesAfter = (page: Page, press: string, within: string) =>
    page.evaluate(
      async ([pressed, moving]) => {
        document.querySelector<HTMLElement>(pressed)!.click();
        await new Promise(requestAnimationFrame);
        return [...document.querySelectorAll(moving)]
          .flatMap((element) => element.getAnimations())
          .map(({ effect }) => effect!.getTiming().duration);
      },
      [press, within],
    );

  test("the bookmark springs when a place is saved, and not when one is removed", async ({
    page,
  }) => {
    await open(page, "/region/selangor");
    const save = '.sky-button[aria-pressed="false"]';
    const remove = '.sky-button[aria-pressed="true"]';
    expect(await movesAfter(page, save, ".sky-button svg")).toEqual([320]);
    await expect(page.locator("[data-just-saved]")).toHaveCount(0);
    await page.reload();
    await expect(page.locator(remove)).toBeVisible();
    expect(await page.locator("[data-just-saved]").count()).toBe(0);
    expect(await movesAfter(page, remove, ".sky-button svg")).toEqual([]);
  });

  test("the icon of the theme turns after a change, and not on arrival", async ({ page }) => {
    await open(page, "/");
    await page.getByRole("button", { name: /^Theme: / }).click();
    await expect(page.getByRole("menu")).toBeVisible();
    const dark = ".theme-option:last-child";
    expect(await movesAfter(page, dark, ".theme-button svg")).toEqual([240]);
    await expect(page.locator("[data-just-changed]")).toHaveCount(0);
    await page.reload();
    await expect(page.getByRole("button", { name: "Theme: Dark" })).toBeVisible();
    expect(await page.locator("[data-just-changed]").count()).toBe(0);
  });
});

test("with reduced motion the bookmark and the icon of the theme do not move", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "reduce" });
  await open(page, "/region/selangor");
  await page.getByRole("button", { name: "Save location" }).click();
  await expect(page.getByRole("button", { name: "Remove saved location" })).toBeVisible();
  await expect(page.locator("[data-just-saved]")).toHaveCount(0);
  await page.getByRole("button", { name: /^Theme: / }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await expect(page.getByRole("button", { name: "Theme: Dark" })).toBeVisible();
  await expect(page.locator("[data-just-changed]")).toHaveCount(0);
});
