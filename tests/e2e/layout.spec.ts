import {
  doubleText,
  expect,
  LATEST,
  contrastFaults,
  mapReady,
  open,
  openErrorScreen,
  PAGES,
  ready,
  sidewaysScroll,
  store,
  test,
  textProblems,
} from "./helpers";

const WIDTHS = [
  [320, 640],
  [360, 640],
  [390, 844],
  [768, 1024],
  [1024, 768],
  [1440, 900],
  [1920, 1080],
] as const;

for (const [name, path] of PAGES)
  for (const language of ["en", "bm"] as const)
    for (const size of ["normal", "double"] as const)
      test(`${name} fits and reads whole at every width in ${language} at ${size} text size`, async ({
        page,
      }) => {
        test.setTimeout(150_000);
        await page.emulateMedia({ reducedMotion: "reduce" });
        await store(page, { language });
        if (size === "double") await doubleText(page);
        for (const [width, height] of WIDTHS) {
          await page.setViewportSize({ width, height });
          await page.goto(path);
          await ready(page);
          if (path === "/map") await mapReady(page);
          expect(
            await page.evaluate(() => getComputedStyle(document.documentElement).fontSize),
          ).toBe(size === "double" ? "32px" : "16px");
          expect(await sidewaysScroll(page), `sideways scroll at ${width}`).toBeLessThanOrEqual(0);
          expect(await textProblems(page), `text at ${width}`).toEqual([]);
        }
      });

for (const language of ["en", "bm"] as const)
  for (const size of ["normal", "double"] as const)
    test(`the footer keeps its words whole and its links apart in ${language} at ${size} text size`, async ({
      page,
    }) => {
      await store(page, { language });
      if (size === "double") await doubleText(page);
      for (const width of [320, 390, 768, 820, 1024]) {
        await page.setViewportSize({ width, height: 900 });
        await page.goto("/privacy");
        await ready(page);
        expect(await textProblems(page, "footer"), `text at ${width}`).toEqual([]);
        const footer = page.getByRole("contentinfo");
        const columns = await footer.evaluate((element) => {
          const context = document.createElement("canvas").getContext("2d")!;
          return [...element.children].map((column) => {
            const longest = { word: "", width: 0 };
            const walker = document.createTreeWalker(column, NodeFilter.SHOW_TEXT);
            for (let node = walker.nextNode(); node; node = walker.nextNode()) {
              const { fontWeight, fontSize, fontFamily } = getComputedStyle(node.parentElement!);
              context.font = `${fontWeight} ${fontSize} ${fontFamily}`;
              for (const word of node.textContent!.split(/\s+/)) {
                const { width: needed } = context.measureText(word);
                if (needed > longest.width) Object.assign(longest, { word, width: needed });
              }
            }
            return { width: column.getBoundingClientRect().width, longest };
          });
        });
        expect(columns.length).toBeGreaterThan(1);
        for (const { width: room, longest } of columns)
          expect(room, `${longest.word} at ${width}`).toBeGreaterThanOrEqual(
            Math.floor(longest.width),
          );
        const links = await Promise.all(
          (await footer.getByRole("link").all()).map(async (link) => (await link.boundingBox())!),
        );
        expect(links.length).toBeGreaterThan(3);
        links.forEach((one, index) => {
          expect(Math.min(one.width, one.height), `link ${index} at ${width}`).toBeGreaterThan(
            43.9,
          );
          for (const other of links.slice(index + 1))
            expect(
              one.x < other.x + other.width - 0.5 &&
                other.x < one.x + one.width - 0.5 &&
                one.y < other.y + other.height - 0.5 &&
                other.y < one.y + one.height - 0.5,
              `links over each other at ${width}`,
            ).toBe(false);
        });
      }
    });

/** WebKit takes about a minute for one page at one size, and most of these tests have two. */
const contrastLimit = (browser: string) => (browser === "webkit" ? 240_000 : 120_000);

for (const theme of ["light", "dark"] as const) {
  for (const [name, path] of PAGES.filter(([, address]) => address !== "/map"))
    test(`all text of ${name} has enough contrast in ${theme}`, async ({ page, browserName }) => {
      test.setTimeout(contrastLimit(browserName));
      await page.emulateMedia({ reducedMotion: "reduce" });
      for (const [width, height] of [
        [390, 844],
        [1440, 900],
      ]) {
        await page.setViewportSize({ width, height });
        await open(page, path, { theme, region: "14" });
        // The map takes the place of its loading line, which must not happen during the measuring.
        if (path.startsWith("/station/")) await mapReady(page);
        const { faults, measured } = await contrastFaults(page);
        expect(faults, `at ${width}`).toEqual([]);
        expect(measured).toBeGreaterThan(8);
      }
    });

  test(`text over the sky of the not-found and error screens keeps its contrast in both languages in ${theme}`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(contrastLimit(browserName));
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const language of ["en", "bm"] as const)
      for (const [width, height] of [
        [390, 844],
        [1440, 900],
      ]) {
        await page.setViewportSize({ width, height });
        await open(page, "/region/not-a-region", { theme, language });
        const missing = await contrastFaults(page, "main");
        expect(missing.faults, `not found at ${width}`).toEqual([]);
        expect(missing.measured).toBeGreaterThan(1);
        const fault = await page.context().newPage();
        await fault.setViewportSize({ width, height });
        await fault.emulateMedia({ reducedMotion: "reduce" });
        await openErrorScreen(fault, { theme, language });
        const error = await contrastFaults(fault, "main");
        expect(error.faults, `error screen at ${width}`).toEqual([]);
        expect(error.measured).toBeGreaterThan(2);
        await fault.close();
      }
  });

  test(`the line that stands in for the map has enough contrast in ${theme}`, async ({ page }) => {
    // The boundaries never come, so the line stays.
    await page.route("**/data/malaysia-regions.geojson", () => {});
    await open(page, "/map", { theme });
    await expect(page.getByText("Loading Malaysia boundaries")).toBeVisible();
    expect((await contrastFaults(page, "main")).faults).toEqual([]);
  });

  test(`the panels and controls of the map have enough contrast in ${theme}`, async ({
    page,
    browserName,
  }) => {
    test.setTimeout(contrastLimit(browserName));
    await page.emulateMedia({ reducedMotion: "reduce" });
    for (const [width, height] of [
      [390, 844],
      [1440, 900],
    ]) {
      await page.setViewportSize({ width, height });
      await page.goto("about:blank");
      await open(page, "/map#region=selangor", { theme });
      await mapReady(page);
      await expect(page.getByRole("main")).toHaveAttribute("data-snapshot-at", LATEST);
      const { faults } = await contrastFaults(page);
      expect(faults, `at ${width}`).toEqual([]);
    }
  });
}
