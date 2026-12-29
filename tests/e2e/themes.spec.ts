import { dictionary } from "../../src/lib/i18n";
import {
  expect,
  framesOf,
  mapCanvas,
  mapReady,
  open,
  openMap,
  ready,
  recordFrames,
  stillBoxes,
  store,
  test,
  type Page,
} from "./helpers";

/** The Malay texts of the site, with the loading lines that the timeline and the wind keep themselves. */
const MALAY = new Set<string>([
  ...Object.values(dictionary.bm),
  "Memuatkan ketersediaan setiap jam…",
  "Memuatkan angin untuk masa dipilih…",
]);
const PAGES = [
  "/",
  "/map",
  "/places",
  "/region/sabah",
  "/station/demo-sabah-a",
  "/about",
  "/privacy",
  "/support",
  "/nowhere",
];
const themeButton = (page: Page) => page.getByRole("button", { name: /^Theme: / });
const shown = (page: Page) =>
  page.evaluate(() => ({
    theme: document.documentElement.getAttribute("data-theme"),
    scheme: getComputedStyle(document.documentElement).colorScheme,
    ground: getComputedStyle(document.body).backgroundColor,
  }));

async function choose(page: Page, name: "Auto" | "Light" | "Dark") {
  await themeButton(page).click();
  await page.getByRole("menuitemradio", { name, exact: true }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
}

/** Lightness of an rgb() colour, 0 to 1. */
const lightness = (rgb: string) => {
  const [r, g, b] = rgb.match(/[\d.]+/g)!.map(Number);
  return (r + g + b) / 765;
};

for (const path of PAGES)
  test(`${path} follows Auto, Light and Dark, and keeps the choice`, async ({ page }) => {
    await page.emulateMedia({ colorScheme: "dark" });
    await open(page, path, { region: "14" });
    await expect(themeButton(page)).toHaveAccessibleName("Theme: Auto");
    const dark = await shown(page);
    expect(dark).toMatchObject({ theme: "dark", scheme: "dark" });
    expect(lightness(dark.ground)).toBeLessThan(0.3);

    await choose(page, "Light");
    await expect.poll(async () => (await shown(page)).theme).toBe("light");
    const light = await shown(page);
    expect(light.scheme).toBe("light");
    expect(lightness(light.ground)).toBeGreaterThan(0.7);
    await page.reload();
    await ready(page);
    expect(await shown(page)).toEqual(light);
    await expect(themeButton(page)).toHaveAccessibleName("Theme: Light");

    await choose(page, "Dark");
    await page.emulateMedia({ colorScheme: "light" });
    await page.reload();
    await ready(page);
    expect(await shown(page)).toEqual(dark);

    await choose(page, "Auto");
    await expect.poll(() => shown(page)).toEqual(light);
    await page.emulateMedia({ colorScheme: "dark" });
    await expect.poll(() => shown(page)).toEqual(dark);
  });

for (const path of PAGES)
  for (const [theme, device] of [
    ["dark", "light"],
    ["light", "dark"],
  ] as const)
    test(`${path} has a stored ${theme} theme from the first frame on a ${device} device`, async ({
      page,
    }) => {
      const messages: string[] = [];
      page.on("console", (message) => {
        if (["warning", "error"].includes(message.type())) messages.push(message.text());
      });
      page.on("pageerror", (error) => messages.push(error.message));
      await page.emulateMedia({ colorScheme: device });
      await store(page, { theme });
      await recordFrames(page);
      await page.goto(path);
      await ready(page);
      const frames = await framesOf(page);
      expect(frames.length).toBeGreaterThan(0);
      expect(new Set(frames.map((frame) => frame.theme))).toEqual(new Set([theme]));
      expect(new Set(frames.map((frame) => frame.scheme))).toEqual(new Set([theme]));
      expect(new Set(frames.map((frame) => frame.sky)).size, "one ground colour").toBe(1);
      // The browser itself reports the 404 of the page that does not exist.
      expect(messages.filter((message) => !/status of 404/.test(message))).toEqual([]);
    });

for (const path of PAGES)
  test(`${path} never shows English first to a visitor who chose Malay`, async ({ page }) => {
    await store(page, { language: "bm" });
    await recordFrames(page);
    await page.goto(path);
    await ready(page);
    await expect(page.locator("html")).toHaveAttribute("lang", "ms");
    // Tiles further down wait until they are reached.
    await page.evaluate(() => scrollTo({ top: 1e6, behavior: "instant" }));
    await stillBoxes(page);
    await expect(page.locator('[data-arrival="waiting"]')).toHaveCount(0);
    const frames = await framesOf(page);
    const final = new Set(frames.at(-1)!.text.split(" | "));
    for (const word of ["Utama", "Peta", "Tempat"]) expect(final).toContain(word);
    // What an earlier frame shows stays on the page, or is a Malay text of the site such as the
    // loading line.
    const early = new Set(frames.flatMap(({ text }) => text.split(" | ")).filter(Boolean));
    expect([...early].filter((text) => !final.has(text) && !MALAY.has(text))).toEqual([]);
  });

test("the theme menu works from the keyboard", async ({ page }) => {
  await open(page, "/about");
  const button = themeButton(page);
  const menu = page.getByRole("menu", { name: "Theme" });
  const item = (name: string) => page.getByRole("menuitemradio", { name, exact: true });
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(item("Auto")).toBeFocused();
  await expect(item("Auto")).toHaveAttribute("aria-checked", "true");
  await page.keyboard.press("ArrowDown");
  await page.keyboard.press("ArrowDown");
  await expect(item("Dark")).toBeFocused();
  // The browser sends the click of Space on release, to whatever has the focus then.
  await page.keyboard.press("Space");
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(button).toHaveAccessibleName("Theme: Dark");
  await expect(button).toHaveAttribute("aria-expanded", "false");

  await page.keyboard.press("ArrowDown");
  await expect(item("Dark")).toBeFocused();
  await page.keyboard.press("Home");
  await expect(item("Auto")).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(menu).toHaveCount(0);
  await expect(button).toBeFocused();
  await expect(button).toHaveAccessibleName("Theme: Dark");

  // Tab leaves the open menu for the control after the button, not for one behind the menu.
  await page.keyboard.press("Tab");
  const after = await page.evaluate(() => document.activeElement!.outerHTML);
  await button.focus();
  await page.keyboard.press("Enter");
  await expect(menu).toBeVisible();
  await page.keyboard.press("Tab");
  await expect(menu).toHaveCount(0);
  await expect(button).not.toBeFocused();
  expect(await page.evaluate(() => document.activeElement!.outerHTML)).toBe(after);
});

test("a press outside closes the theme menu", async ({ page }) => {
  await open(page, "/about");
  await themeButton(page).click();
  await expect(page.getByRole("menu")).toBeVisible();
  await page.getByRole("heading", { level: 1 }).click();
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("a theme change on the map keeps one canvas, the region and the view", async ({ page }) => {
  await openMap(page, "/map", { theme: "light" });
  const canvas = mapCanvas(page);
  await canvas.first().evaluate((element) => element.setAttribute("data-original", "yes"));
  await page.getByRole("button", { name: "Zoom in" }).click();
  await mapReady(page);
  const names = page.getByRole("group", { name: "Regions on the map" }).getByRole("button");
  const places = async () =>
    names.evaluateAll((elements) =>
      elements.map((element) => {
        const { x, y } = element.getBoundingClientRect();
        return [element.textContent, Math.round(x), Math.round(y)];
      }),
    );
  const before = await places();
  expect(before.length).toBeGreaterThan(0);
  await choose(page, "Dark");
  await mapReady(page);
  await expect(canvas).toHaveCount(1);
  await expect(canvas).toHaveAttribute("data-original", "yes");
  expect(await places()).toEqual(before);
});
