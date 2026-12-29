import { expect, open, ready, sidewaysScroll, test } from "./helpers";

test.afterEach(async ({ page }) => {
  await page.goto("about:blank");
});

for (const viewport of [
  { width: 1440, height: 900 },
  { width: 390, height: 844 },
  { width: 320, height: 720 },
]) {
  test(`copyright, credits and privacy navigation at ${viewport.width}px`, async ({
    page,
    request,
  }) => {
    await page.setViewportSize(viewport);
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await open(page, "/");
    const footer = page.getByRole("contentinfo");
    await footer.scrollIntoViewIfNeeded();
    await expect(footer).toContainText("© 2026 CydBear. JEREBU / MY.");
    await expect(footer.getByRole("link", { name: "CydBear" })).toHaveAttribute(
      "href",
      "https://github.com/cydbear8844-lair",
    );
    await expect(footer.getByRole("link", { name: "Support this project" })).toHaveAttribute(
      "href",
      "/support",
    );
    await footer.getByRole("link", { name: "Privacy", exact: true }).focus();
    await page.keyboard.press("Enter");
    await expect(page).toHaveURL(/\/privacy$/);
    await expect(page.getByRole("heading", { name: "Privacy", level: 1 })).toBeVisible();
    await expect(page.getByRole("main")).toContainText("The site does not send your position");
    await page.getByRole("button", { name: "BM", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Privasi", level: 1 })).toBeVisible();
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    await footer.getByRole("link", { name: "Data & Kredit", exact: true }).click();
    await expect(page).toHaveURL(/\/about#credits$/);
    const credits = page.getByRole("region", { name: "Data & Kredit", exact: true });
    await expect(credits).toBeInViewport();
    const licences = await credits
      .getByRole("link")
      .evaluateAll((links) =>
        links
          .map((link) => link.getAttribute("href")!)
          .filter((href) => href.startsWith("/licenses/")),
      );
    expect(licences).toHaveLength(5);
    for (const href of licences) {
      const response = await request.get(href);
      expect(response.ok()).toBe(true);
      expect(await response.text()).toMatch(/Copyright|copyright/);
    }
    expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    // WebKit stores where the page stands a moment later, and a reload before that returns to the top.
    await page.waitForTimeout(500);
    await page.reload();
    await ready(page);
    await expect(credits).toBeInViewport();
    expect(errors).toEqual([]);
  });
}

const TITLES = [
  ["/", "Malaysia air quality", "Kualiti udara Malaysia"],
  ["/map", "Map", "Peta"],
  ["/places", "Places", "Tempat"],
  ["/about", "How this works", "Cara ia berfungsi"],
  ["/privacy", "Privacy", "Privasi"],
  ["/support", "Support this project", "Sokong projek ini"],
  ["/region/selangor", "Selangor", "Selangor"],
  ["/station/demo-selangor-a", "Station", "Stesen"],
  ["/region/not-a-region", "We can't find that page", "Halaman itu tidak ditemui"],
  ["/nowhere", "We can't find that page", "Halaman itu tidak ditemui"],
] as const;

test("the server sends the title of each page, for visitors without scripts", async ({
  request,
}) => {
  for (const [path, en] of TITLES) {
    const title = /<title>([^<]*)<\/title>/.exec(await (await request.get(path)).text())?.[1];
    expect(title?.replace("&#x27;", "'"), path).toBe(`${en} | JEREBU / MY`);
  }
});

for (const [path, en, bm] of TITLES) {
  test(`the tab names ${path} in the language of the page`, async ({ page }) => {
    await open(page, path);
    await expect(page).toHaveTitle(`${en} | JEREBU / MY`);
    await page.getByRole("button", { name: "BM", exact: true }).click();
    await expect(page).toHaveTitle(`${bm} | JEREBU / MY`);
    await page.reload();
    await ready(page);
    await expect(page).toHaveTitle(`${bm} | JEREBU / MY`);
    await page.getByRole("button", { name: "EN", exact: true }).click();
    await expect(page).toHaveTitle(`${en} | JEREBU / MY`);
  });
}

for (const reducedMotion of ["no-preference", "reduce"] as const)
  for (const section of ["credits", "history"])
    test(`a page opened at /about#${section} ends there with ${reducedMotion} motion`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      await page.emulateMedia({ reducedMotion });
      // The text above the section changes its height when its fonts arrive.
      await page.route("**/*.woff2", async (route) => {
        await new Promise((done) => setTimeout(done, 300));
        await route.continue();
      });
      const heading = page.locator(`#${section}`).getByRole("heading", { level: 2 });
      for (const [width, height] of [
        [320, 720],
        [390, 844],
        [1440, 900],
      ]) {
        await page.setViewportSize({ width, height });
        for (const again of [false, true, false]) {
          if (again) await page.reload();
          else {
            await page.goto("about:blank");
            await page.goto(`/about#${section}`);
          }
          await ready(page);
          // Longer than a smooth scroll takes, which may have been cut off on its way.
          await page.waitForTimeout(1200);
          const { y, height: tall } = (await heading.boundingBox())!;
          expect(y, `the top at ${width}`).toBeGreaterThanOrEqual(0);
          expect(y + tall, `the bottom at ${width}`).toBeLessThan(height / 4);
        }
      }
    });

test("the tab follows a Malay reader from page to page", async ({ page }) => {
  await open(page, "/", { language: "bm" });
  const navigation = page.getByRole("navigation", { name: "Navigasi utama" });
  const footer = page.getByRole("contentinfo");
  for (const [link, title] of [
    [navigation.getByRole("link", { name: "Tempat" }), "Tempat"],
    [footer.getByRole("link", { name: "Tentang" }), "Cara ia berfungsi"],
    [navigation.getByRole("link", { name: "Utama" }), "Kualiti udara Malaysia"],
    [footer.getByRole("link", { name: "Privasi" }), "Privasi"],
    [navigation.getByRole("link", { name: "Peta" }), "Peta"],
  ] as const) {
    await link.click();
    await expect(page).toHaveTitle(`${title} | JEREBU / MY`);
  }
  await page.goBack();
  await expect(page).toHaveTitle("Privasi | JEREBU / MY");
  // Late titles of the server have had their time by now.
  await page.waitForTimeout(1000);
  await expect(page).toHaveTitle("Privasi | JEREBU / MY");
});
