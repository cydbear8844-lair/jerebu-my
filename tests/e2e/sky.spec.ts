import { contrastFaults, expect, open, test, type Locator, type Page } from "./helpers";

/** A region of the demo for each level that the Malaysian scale has, as its ISO number. */
const REGION = {
  good: "01",
  moderate: "02",
  unhealthy: "08",
  "very-unhealthy": "14",
  hazardous: "16",
  none: "03",
} as const;

const PLACES = ["johor", "melaka", "perak", "sabah", "sarawak", "selangor"];

const scene = (page: Page) => page.getByTestId("landscape");
const pause = (page: Page) => page.getByRole("button", { name: "Pause movement" });

/** The level has faded in, and only its own picture is left. */
async function arrived(page: Page) {
  await expect(page.locator(".sky-picture")).toHaveCount(1);
}

/** Where the haze and the disc are now, each as the shift from its own place. */
const shifts = (page: Page) =>
  page.evaluate(() =>
    ["sky-haze", "sky-disc"].flatMap((id) =>
      [...document.querySelectorAll(`[data-testid=${id}]`)]
        .filter((element) => element.checkVisibility())
        .map((element) => {
          const { e, f } = new DOMMatrix(getComputedStyle(element).transform);
          return { id, across: e, down: f };
        }),
    ),
  );

/** What moves by itself in the sky, by its test id. */
const running = (page: Page) =>
  scene(page).evaluate((element) =>
    element
      .getAnimations({ subtree: true })
      .filter(({ playState }) => playState === "running")
      .map(({ effect }) => (effect as KeyframeEffect).target!.getAttribute("data-testid"))
      .sort(),
  );

/** Holds the movement of the sky at a share of its way. */
const holdSky = (page: Page, share: number) =>
  scene(page).evaluate((element, at) => {
    for (const animation of element.getAnimations({ subtree: true })) {
      const { delay, duration } = animation.effect!.getComputedTiming();
      animation.pause();
      animation.currentTime = Number(delay) + Number(duration) * at;
    }
  }, share);

test("the haze wanders and the sun sinks, and the pause stops both", async ({ page }) => {
  await open(page, "/", { region: REGION.unhealthy });
  await arrived(page);
  const before = await shifts(page);
  expect(before.map(({ id }) => id)).toEqual(["sky-haze", "sky-haze", "sky-disc"]);
  await page.waitForTimeout(2000);
  const after = await shifts(page);
  const moved = after.map(({ across }, index) => across - before[index].across);
  // One row goes to the left and the other to the right.
  expect(Math.abs(moved[0])).toBeGreaterThan(4);
  expect(Math.abs(moved[1])).toBeGreaterThan(4);
  expect(moved[0] * moved[1]).toBeLessThan(0);
  expect(after[2].down).toBeGreaterThan(before[2].down);

  await pause(page).click();
  // Firefox stops an animation with its next picture.
  await scene(page).evaluate((element) =>
    Promise.all(element.getAnimations({ subtree: true }).map(({ ready }) => ready)),
  );
  const held = await shifts(page);
  await page.waitForTimeout(1000);
  expect(await shifts(page)).toEqual(held);
  // It goes on from where it stopped.
  await page.getByRole("button", { name: "Start movement" }).click();
  await expect.poll(() => running(page)).toEqual(["sky-disc", "sky-haze", "sky-haze"]);
  expect(Math.abs((await shifts(page))[0].across - held[0].across)).toBeLessThan(20);
});

test("at Good only the sun moves, and without a reading nothing does", async ({ page }) => {
  await open(page, "/", { region: REGION.good });
  await arrived(page);
  expect(await running(page)).toEqual(["sky-disc"]);
  await expect(pause(page)).toBeVisible();
  await open(page, "/", { region: REGION.none });
  await expect(scene(page)).toHaveAttribute("data-level", "none");
  expect(await running(page)).toEqual([]);
  await expect(pause(page)).toHaveCount(0);
});

test("a sky that was paused earlier arrives without a movement", async ({ page }) => {
  await open(page, "/", { region: REGION.unhealthy, motion: "paused" });
  await arrived(page);
  const still = await shifts(page);
  expect(still[2].down).toBe(0);
  await page.waitForTimeout(500);
  expect(await shifts(page)).toEqual(still);
});

test("the sky rests when it is scrolled away", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/", { region: REGION.unhealthy });
  await arrived(page);
  await expect.poll(() => running(page)).toHaveLength(3);
  await page.evaluate(() =>
    scrollTo({ top: document.documentElement.scrollHeight, behavior: "instant" }),
  );
  await expect(scene(page)).toHaveAttribute("data-away");
  expect(await running(page)).toEqual([]);
  await page.evaluate(() => scrollTo({ top: 0, behavior: "instant" }));
  await expect.poll(() => running(page)).toHaveLength(3);
});

const box = async (locator: Locator) => (await locator.boundingBox())!;

for (const [width, height] of [
  [320, 640],
  [360, 640],
  [390, 844],
  [768, 1024],
  [1440, 900],
])
  test(`the pause button is 44px and covers nothing at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    for (const saved of [[], PLACES.slice(0, 2), PLACES]) {
      await open(page, "/", { region: REGION["very-unhealthy"], saved });
      await arrived(page);
      const button = await box(pause(page));
      expect(button.width).toBeGreaterThanOrEqual(44);
      expect(button.height).toBeGreaterThanOrEqual(44);
      const sky = await box(page.locator(".sky-stage"));
      expect(button.x).toBeGreaterThanOrEqual(8);
      expect(button.x + button.width).toBeLessThanOrEqual(width - 8);
      expect(button.y + button.height).toBeLessThanOrEqual(sky.y + sky.height);
      const others = page
        .locator(".sky-stage :is(a, button, p, h1), .place-tiles > *")
        .filter({ visible: true });
      for (const other of await others.all()) {
        if ((await other.getAttribute("aria-label")) === "Pause movement") continue;
        const { x, y, width: across, height: down } = await box(other);
        const over =
          x < button.x + button.width - 0.5 &&
          button.x < x + across - 0.5 &&
          y < button.y + button.height - 0.5 &&
          button.y < y + down - 0.5;
        expect(over, `${await other.innerText()} with ${saved.length} saved`).toBe(false);
      }
    }
  });

for (const theme of ["light", "dark"] as const)
  for (const [level, region] of Object.entries(REGION))
    test(`text on the sky keeps its contrast at both ends of the movement: ${level} in ${theme}`, async ({
      page,
      browserName,
    }) => {
      test.setTimeout(browserName === "webkit" ? 240_000 : 120_000);
      for (const [width, height] of [
        [390, 844],
        [1440, 900],
      ]) {
        await page.setViewportSize({ width, height });
        await open(page, "/", { region, theme });
        await expect(scene(page)).toHaveAttribute("data-level", level);
        await arrived(page);
        for (const share of [0, 1]) {
          await holdSky(page, share);
          const { faults, measured } = await contrastFaults(page, ".sky-stage");
          expect(faults, `at ${width}, ${share}`).toEqual([]);
          expect(measured).toBeGreaterThan(3);
        }
      }
    });
