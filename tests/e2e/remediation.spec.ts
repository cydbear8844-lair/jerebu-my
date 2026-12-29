import {
  expect,
  keepMapPicture,
  LATEST,
  listRow,
  loseContext,
  mapCanvas,
  mapReady,
  nearMeCard,
  open,
  openMap,
  regionPanel,
  restoreContext,
  test,
  type Page,
} from "./helpers";

const wind = (page: Page) => page.getByTestId("wind-canvas");
const layers = (page: Page) => page.getByRole("combobox", { name: "Map layers", exact: true });
const visit = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name, exact: true })
    .click();

test("wind resumes after a visit to another page without errors", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await openMap(page);
  await layers(page).selectOption("wind");
  await expect(wind(page)).toHaveAttribute("data-running", "true");
  for (const name of ["Places", "Home"]) {
    await visit(page, name);
    await expect(page).toHaveURL(name === "Home" ? "/" : "/places");
    await expect(wind(page)).toHaveCount(0);
    await visit(page, "Map");
    await mapReady(page);
    await expect(layers(page)).toHaveValue("wind");
    await expect(wind(page)).toHaveCount(1);
    await expect(wind(page)).toHaveAttribute("data-running", "true");
    await expect(mapCanvas(page)).toHaveCount(1);
  }
  expect(errors).toEqual([]);
});

test("mobile selection invalidates a held location and Back closes its panel", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.addInitScript(() => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: {
        getCurrentPosition: (callback: PositionCallback) => {
          Object.assign(window, {
            releaseReviewLocation: () =>
              callback({
                coords: { longitude: 101.5, latitude: 3, accuracy: 25 },
              } as GeolocationPosition),
          });
        },
      },
    });
  });
  await open(page, "/about");
  await visit(page, "Map");
  await mapReady(page);
  await page.getByRole("button", { name: "Near me", exact: true }).click();
  const looking = page.getByRole("button", { name: "Locating… Cancel", exact: true });
  await expect(looking).toHaveAttribute("data-location-phase", "locating");
  await (await listRow(page, "Labuan")).press("Enter");
  await expect(regionPanel(page)).toContainText("Labuan");
  await page.evaluate(
    async () =>
      await (
        window as unknown as { releaseReviewLocation: () => Promise<void> }
      ).releaseReviewLocation(),
  );
  const marker = page.getByRole("img", { name: "Your approximate location" });
  await expect(regionPanel(page)).toContainText("Labuan");
  await expect(nearMeCard(page)).toHaveCount(0);
  await expect(marker).toHaveCount(0);
  await page.keyboard.press("Escape");
  await expect(regionPanel(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "List", exact: true })).toBeFocused();
  await expect(page.getByRole("button", { name: "Near me", exact: true })).toHaveAttribute(
    "data-location-phase",
    "idle",
  );
  await expect(marker).toHaveCount(0);
  await (await listRow(page, "Labuan")).press("Enter");
  await expect(regionPanel(page)).toBeVisible();
  await page.goBack();
  await expect(page).toHaveURL(/\/map$/);
  await expect(regionPanel(page)).toHaveCount(0);
  await page.goBack();
  await expect(page).toHaveURL(/\/about$/);
  // Nothing hidden keeps the focus.
  expect(
    await page.evaluate(() =>
      document.activeElement!.checkVisibility({ visibilityProperty: true }),
    ),
  ).toBe(true);
  await page.goForward();
  await mapReady(page);
  await expect(regionPanel(page)).toHaveCount(0);
});

test("BM not-found and footer retain the selected recovery language", async ({ page }) => {
  await open(page, "/region/not-a-region", { language: "bm" });
  await expect(page.locator("html")).toHaveAttribute("lang", "ms");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Halaman itu tidak ditemui");
  await expect(page.getByRole("contentinfo")).toContainText("Peneroka kualiti udara Malaysia");
  await page.getByRole("link", { name: "Pergi ke halaman Utama" }).click();
  await expect(page.getByTestId("reading")).toBeVisible();
});

for (const mode of ["active", "paused", "reduced"] as const) {
  test(`wind enabled inside the restored event recovers in ${mode} mode`, async ({ page }) => {
    if (mode === "reduced") await page.emulateMedia({ reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    await openMap(page);
    await layers(page).selectOption("wind");
    const source = wind(page);
    await expect(source).toHaveAttribute("data-valid-at", LATEST);
    if (mode === "paused")
      await page.getByRole("button", { name: "Pause movement", exact: true }).click();
    await loseContext(page);
    await layers(page).selectOption("air");
    await expect(source).toHaveCount(0);
    await mapCanvas(page).evaluate(async (canvas) => {
      await new Promise<void>((resolve) => {
        canvas.addEventListener(
          "webglcontextrestored",
          () => {
            const select = document.querySelector<HTMLSelectElement>(
              'select[aria-label="Map layers"]',
            )!;
            select.value = "wind";
            select.dispatchEvent(new Event("change", { bubbles: true }));
            requestAnimationFrame(() => requestAnimationFrame(() => resolve()));
          },
          { once: true },
        );
        (window as unknown as { restoreReviewContext: () => void }).restoreReviewContext();
      });
    });
    await expect(source).toHaveAttribute("data-valid-at", LATEST);
    await expect(source).toHaveAttribute("data-running", mode === "active" ? "true" : "false");
    await expect(page.getByText(/^Wind (canvas|renderer)/)).toHaveCount(0);
    await expect(mapCanvas(page)).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

for (const mode of ["active", "paused", "reduced"] as const) {
  test(`wind context restoration preserves ${mode} rendering without exceptions`, async ({
    page,
  }) => {
    if (mode === "reduced") await page.emulateMedia({ reducedMotion: "reduce" });
    const errors: string[] = [];
    page.on("pageerror", (error) => errors.push(error.message));
    await openMap(page);
    await layers(page).selectOption("wind");
    const source = wind(page);
    await expect(source).toHaveAttribute("data-valid-at", LATEST);
    if (mode === "paused")
      await page.getByRole("button", { name: "Pause movement", exact: true }).click();
    await expect(source).toHaveAttribute("data-running", mode === "active" ? "true" : "false");
    const before = Number(await source.getAttribute("data-frames"));
    await loseContext(page);
    await expect(source).toHaveAttribute("data-running", "false");
    await restoreContext(page);
    await expect(source).toHaveAttribute("data-running", mode === "active" ? "true" : "false");
    if (mode === "active")
      await expect
        .poll(async () => Number(await source.getAttribute("data-frames")))
        .toBeGreaterThan(before + 2);
    await expect(source).toHaveCount(1);
    await expect(mapCanvas(page)).toHaveCount(1);
    expect(errors).toEqual([]);
  });
}

test("disabling wind while context is lost allows a clean re-enable", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openMap(page);
  await layers(page).selectOption("wind");
  await expect(wind(page)).toHaveAttribute("data-running", "true");
  await loseContext(page);
  await layers(page).selectOption("air");
  await expect(wind(page)).toHaveCount(0);
  await restoreContext(page);
  await layers(page).selectOption("wind");
  await expect(wind(page)).toHaveAttribute("data-running", "true");
  await expect
    .poll(async () => Number(await wind(page).getAttribute("data-segments")))
    .toBeGreaterThan(1000);
  await layers(page).selectOption("air");
  await expect(wind(page)).toHaveCount(0);
  await expect(mapCanvas(page)).toHaveCount(1);
  expect(errors).toEqual([]);
});

test("a theme or a region changed while the context is lost shows once it is back", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await keepMapPicture(page);
  /** The colour that covers most of the land. */
  const land = () =>
    mapCanvas(page).evaluate((canvas: HTMLCanvasElement) => {
      const copy = document.createElement("canvas");
      copy.width = canvas.width;
      copy.height = canvas.height;
      const context = copy.getContext("2d")!;
      context.drawImage(canvas, 0, 0);
      const { data } = context.getImageData(0, 0, copy.width, copy.height);
      const counts = new Map<string, number>();
      for (let i = 0; i < data.length; i += 4 * 7) {
        if (data[i + 3] < 255) continue;
        const colour = `${data[i]},${data[i + 1]},${data[i + 2]}`;
        counts.set(colour, (counts.get(colour) ?? 0) + 1);
      }
      return [...counts].sort((a, b) => b[1] - a[1])[0]?.[0] ?? "nothing";
    });
  await openMap(page, "/map#region=sabah", { theme: "light" });
  await expect.poll(land).toMatch(/,/);
  const light = await land();
  await page.goto("about:blank");
  await openMap(page, "/map#region=sabah", { theme: "dark" });
  await expect.poll(land).toMatch(/,/);
  const dark = await land();
  expect(dark).not.toBe(light);
  await page.goto("about:blank");
  await openMap(page, "/map", { theme: "light" });
  await loseContext(page);
  await page.getByRole("button", { name: /^Theme: / }).click();
  await page.getByRole("menuitemradio", { name: "Dark", exact: true }).click();
  await (await listRow(page, "Sabah")).press("Enter");
  await expect(regionPanel(page)).toContainText("Sabah");
  await restoreContext(page);
  await expect.poll(land).toBe(dark);
  await mapReady(page);
  await expect(page.getByRole("button", { name: "Demo station / Sabah A" })).toBeInViewport();
  await expect(mapCanvas(page)).toHaveCount(1);
  expect(errors).toEqual([]);
});
