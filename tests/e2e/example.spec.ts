import {
  contrastFaults,
  exampleFits,
  expect,
  mapReady,
  open,
  sidewaysScroll,
  stillBoxes,
  test,
  textProblems,
  touchDrag,
  type Page,
} from "./helpers";

/** Kuala Lumpur, 221 IPU in the demo. */
const KL = "14";
const LEVELS = [
  ["good", "Good", "0 to 50"],
  ["moderate", "Moderate", "51 to 100"],
  ["unhealthy", "Unhealthy", "101 to 200"],
  ["very-unhealthy", "Very unhealthy", "201 to 300"],
  ["hazardous", "Hazardous", "above 300"],
] as const;

const block = (page: Page) => page.getByTestId("reading");
const slider = (page: Page) => page.getByRole("slider", { name: "See how each level looks" });
const back = (page: Page) => page.getByRole("button", { name: "Back to the reading" });
const scene = (page: Page) => page.getByTestId("landscape");
const place = (page: Page) => page.getByRole("heading", { level: 1 });

/** The middle of a step of the scale. */
async function step(page: Page, index: number) {
  const box = (await slider(page).boundingBox())!;
  return { x: box.x + (box.width * (index + 0.5)) / LEVELS.length, y: box.y + box.height / 2 };
}
async function pressStep(page: Page, index: number) {
  const { x, y } = await step(page, index);
  await page.mouse.click(x, y);
}
async function noExample(page: Page) {
  await expect(back(page)).toHaveCount(0);
  await expect(block(page).getByText("Example, not a reading")).toHaveCount(0);
}

/** What can be read in the block, without what is kept in place unseen. */
const read = (page: Page) =>
  block(page).evaluate((element) => {
    const lines: string[] = [];
    const walk = document.createTreeWalker(element, NodeFilter.SHOW_TEXT);
    while (walk.nextNode()) {
      const { parentElement: parent, textContent } = walk.currentNode;
      if (parent!.checkVisibility({ visibilityProperty: true, opacityProperty: true }))
        lines.push(textContent!);
    }
    return lines.join(" ");
  });

const NO_TOUCH = "Only Chromium can be sent a touch";

for (const [name, width, height] of [
  ["a finger", 390, 844],
  ["a mouse", 1440, 900],
] as const)
  test(`dragging with ${name} shows the level's picture and words, and never a new number`, async ({
    page,
    browserName,
  }) => {
    test.skip(width < 1024 && browserName !== "chromium", NO_TOUCH);
    await page.setViewportSize({ width, height });
    await open(page, "/", { region: KL });
    const from = await step(page, 3);
    for (const [index, [level, word, range]] of LEVELS.entries()) {
      const to = await step(page, index);
      if (index === 3) continue;
      if (width < 1024) await touchDrag(page, from, to.x - from.x, 0);
      else {
        await page.mouse.move(from.x, from.y);
        await page.mouse.down();
        await page.mouse.move(to.x, to.y, { steps: 8 });
        await page.mouse.up();
      }
      await expect(scene(page)).toHaveAttribute("data-level", level);
      await expect(slider(page)).toHaveAttribute("aria-valuetext", `${word}, ${range}, example`);
      const text = await read(page);
      expect(text).toContain("Example, not a reading");
      expect(text).toContain(word);
      expect(text).toContain(range);
      expect(text).toContain("Your reading: Kuala Lumpur, Very unhealthy, 221 IPU");
      const limits = [0, 50, 51, 100, 101, 200, 201, 300];
      const others = (text.match(/\d+/g) ?? []).map(Number).filter((n) => !limits.includes(n));
      expect(others, text).toEqual([221]);
      await back(page).click();
      await noExample(page);
      await expect(scene(page)).toHaveAttribute("data-level", "very-unhealthy");
    }
    // The rest of the page never took part.
    await expect(place(page)).toHaveText("Probably near you: Kuala Lumpur");
  });

test("a tap on a step shows its level, and the tiles keep the real reading", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/", { region: KL });
  const tiles = page.locator(".place-tiles");
  const before = await tiles.innerText();
  await pressStep(page, 0);
  await expect(scene(page)).toHaveAttribute("data-level", "good");
  expect(await tiles.innerText()).toBe(before);
  await expect(page.getByTestId("slim-bar")).toContainText("221 IPU");
});

test("a finger that scrolls the page may start on the scale", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", NO_TOUCH);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/", { region: KL });
  await touchDrag(page, await step(page, 1), 4, -200);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(100);
  await noExample(page);
});

test("a drag on the scale does not change the place", async ({ page, browserName }) => {
  test.skip(browserName !== "chromium", NO_TOUCH);
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/", { region: KL });
  const from = await step(page, 3);
  await touchDrag(page, from, -230, 0);
  await expect(back(page)).toBeVisible();
  await expect(place(page)).toHaveText("Probably near you: Kuala Lumpur");
});

test("the example ends by the button, Escape, another place and scrolling away", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/", { region: KL });
  const start = async () => {
    await pressStep(page, 0);
    await expect(back(page)).toBeVisible();
  };
  await start();
  await back(page).focus();
  await page.keyboard.press("Enter");
  await noExample(page);
  await expect(slider(page)).toBeFocused();

  await start();
  await back(page).focus();
  await page.keyboard.press("Escape");
  await noExample(page);
  await expect(slider(page)).toBeFocused();

  await start();
  await page.getByRole("button", { name: /^Next place/ }).click();
  await noExample(page);
  await expect(place(page)).not.toHaveText("Probably near you: Kuala Lumpur");

  await start();
  // The hills are still in view here, and they are what the visitor may have come to see.
  await page.evaluate(() => scrollTo({ top: 350, behavior: "instant" }));
  await expect(back(page)).toHaveCount(1);
  await page.evaluate(() => scrollTo({ top: 1200, behavior: "instant" }));
  await noExample(page);
});

test("the arrow keys step through the levels", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await open(page, "/", { region: KL });
  await slider(page).focus();
  await page.keyboard.press("ArrowRight");
  await expect(scene(page)).toHaveAttribute("data-level", "hazardous");
  await page.keyboard.press("ArrowRight");
  await expect(scene(page)).toHaveAttribute("data-level", "hazardous");
  await page.keyboard.press("Home");
  await expect(scene(page)).toHaveAttribute("data-level", "good");
  await page.keyboard.press("ArrowUp");
  await expect(scene(page)).toHaveAttribute("data-level", "moderate");
  await page.keyboard.press("Tab");
  await expect(back(page)).toBeFocused();
});

test("a place without a reading has no slider", async ({ page }) => {
  await open(page, "/region/kelantan");
  await expect(block(page)).toBeVisible();
  await expect(page.getByRole("slider")).toHaveCount(0);
});

for (const language of ["en", "bm"] as const)
  for (const [width, height] of [
    [320, 844],
    [390, 844],
    [768, 1024],
    [1440, 900],
  ] as const)
    test(`nothing moves when an example starts or ends, in ${language} at ${width}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      for (const path of ["/", "/region/johor", "/station/demo-johor-a"]) {
        await open(page, path, { region: KL, language });
        const range = page.getByRole("slider");
        // Both come after the page.
        if (path !== "/") await expect(page.locator(".recharts-line-curve").first()).toBeVisible();
        if (path.startsWith("/station/")) await mapReady(page);
        // So does the wind.
        await page.waitForLoadState("networkidle");
        const before = await stillBoxes(page);
        await range.focus();
        for (const key of ["End", "Home", "ArrowRight", "ArrowRight", "ArrowRight"]) {
          await page.keyboard.press(key);
          await expect(
            page.getByText(/^(Example, not a reading|Contoh, bukan bacaan)$/),
          ).toBeVisible();
          expect(await stillBoxes(page), `${path} after ${key}`).toEqual(before);
          expect(await textProblems(page), path).toEqual([]);
          expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
          expect(await exampleFits(page), `${path} after ${key}`).toBe(true);
        }
        await page.keyboard.press("Escape");
        expect(await stillBoxes(page), `${path} after the example`).toEqual(before);
      }
    });

for (const theme of ["light", "dark"] as const)
  test(`an example can be read in ${theme}, and its controls are large enough`, async ({
    page,
  }) => {
    test.slow();
    await page.setViewportSize({ width: 390, height: 844 });
    await open(page, "/", { region: KL, theme });
    expect((await slider(page).boundingBox())!.height).toBeGreaterThanOrEqual(44);
    for (const index of LEVELS.keys()) {
      await pressStep(page, index);
      await expect(back(page)).toBeVisible();
      const box = (await back(page).boundingBox())!;
      expect(Math.min(box.width, box.height)).toBeGreaterThanOrEqual(44);
      const { faults, measured } = await contrastFaults(page);
      expect(faults, LEVELS[index][0]).toEqual([]);
      expect(measured).toBeGreaterThan(30);
    }
  });
