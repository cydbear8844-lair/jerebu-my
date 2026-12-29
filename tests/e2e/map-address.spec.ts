import { expect, mapReady, open, test, type Page } from "./helpers";

const panel = (page: Page) => page.getByTestId("region-panel");
const names = (page: Page) =>
  page.getByRole("group", { name: "Regions on the map" }).getByRole("button");
const link = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name, exact: true });

/** From Places through the link, as a visitor comes, so that Back has somewhere to go. */
async function fromPlaces(page: Page, width: number) {
  await page.setViewportSize({ width, height: width < 768 ? 844 : 900 });
  await open(page, "/places");
  await link(page, "Map").click();
  await mapReady(page);
  await expect(page).toHaveURL("/map");
}
async function openRegion(page: Page, name: string) {
  await page.getByRole("button", { name: "List", exact: true }).click();
  await page
    .getByTestId("list-panel")
    .getByRole("button", { name: new RegExp(`^${name}`) })
    .click();
  await shows(page, name);
}
async function shows(page: Page, name: string) {
  await expect(page).toHaveURL(`/map#region=${name.toLowerCase()}`);
  await expect(panel(page)).toHaveCount(1);
  await expect(panel(page).getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByTestId("map-stage")).toBeVisible();
}
async function closed(page: Page) {
  await expect(page).toHaveURL("/map");
  await expect(panel(page)).toHaveCount(0);
  await expect(page.getByTestId("map-stage")).toBeVisible();
}
/** The answer to a refresh. A link that comes into view also asks for its page, but in advance. */
const refreshed = (page: Page) =>
  page.waitForResponse((response) => {
    const headers = response.request().headers();
    const inAdvance =
      "next-router-prefetch" in headers || "next-router-segment-prefetch" in headers;
    return headers["rsc"] === "1" && !inAdvance && response.ok();
  });
/** What "Get the latest readings" does. The demo map has no such button, because its time stands. */
async function getLatest(page: Page) {
  const answer = refreshed(page);
  await page.evaluate(() =>
    (window as unknown as { next: { router: { refresh(): void } } }).next.router.refresh(),
  );
  await answer;
  await expect(page.getByTestId("loading-place")).toHaveCount(0);
}

for (const width of [390, 1440]) {
  test(`the Map link closes an open region, and Back and Forward follow at ${width}`, async ({
    page,
  }) => {
    await fromPlaces(page, width);
    await openRegion(page, "Sabah");
    await link(page, "Map").click();
    await closed(page);
    await mapReady(page);
    await expect(names(page)).toHaveCount(16);
    await page.goBack();
    await shows(page, "Sabah");
    await page.goForward();
    await closed(page);
  });

  test(`Escape closes the second region after the Map link, and Back leaves through the first at ${width}`, async ({
    page,
  }) => {
    await fromPlaces(page, width);
    await openRegion(page, "Sabah");
    await link(page, "Map").click();
    await closed(page);
    await openRegion(page, "Sarawak");
    await page.keyboard.press("Escape");
    await closed(page);
    await page.goBack();
    await shows(page, "Sabah");
    await panel(page).getByRole("button", { name: "Close", exact: true }).click();
    await closed(page);
    await page.goBack();
    await expect(page).toHaveURL("/places");
  });

  test(`a region and the Map link pressed in one step leave no panel at ${width}`, async ({
    page,
  }) => {
    await fromPlaces(page, width);
    await page.getByRole("button", { name: "List", exact: true }).click();
    const row = await page
      .getByTestId("list-panel")
      .getByRole("button", { name: /^Sabah/ })
      .elementHandle();
    const map = await link(page, "Map").elementHandle();
    await page.evaluate(
      ([first, second]) => {
        (first as HTMLElement).click();
        (second as HTMLElement).click();
      },
      [row, map],
    );
    await expect(page).toHaveURL("/map");
    await mapReady(page);
    await closed(page);
  });

  test(`a region typed in the address opens, closes and leaves Back in order at ${width}`, async ({
    page,
  }) => {
    await fromPlaces(page, width);
    await openRegion(page, "Sabah");
    await page.goto("/map#region=johor");
    await shows(page, "Johor");
    await page.keyboard.press("Escape");
    await closed(page);
    await page.goBack();
    await shows(page, "Sabah");
  });

  test(`Back and Forward work after new readings with a region open at ${width}`, async ({
    page,
  }) => {
    await fromPlaces(page, width);
    await openRegion(page, "Sabah");
    await getLatest(page);
    await shows(page, "Sabah");
    await page.keyboard.press("Escape");
    await closed(page);
    await page.goBack();
    await expect(page).toHaveURL("/places");
    await page.goForward();
    await expect(page).toHaveURL("/map");
    await expect(page.getByTestId("loading-place")).toHaveCount(0);
    await mapReady(page);
    await expect(names(page)).toHaveCount(16);
  });

  test(`Back through a region works after new readings on another page at ${width}`, async ({
    page,
  }) => {
    await fromPlaces(page, width);
    await openRegion(page, "Sabah");
    await link(page, "Home").click();
    await expect(page).toHaveURL("/");
    await expect(page.getByTestId("reading")).toBeVisible();
    await getLatest(page);
    await page.goBack();
    await shows(page, "Sabah");
    await page.goBack();
    await closed(page);
    await page.goBack();
    await expect(page).toHaveURL("/places");
    await page.goForward();
    await expect(page).toHaveURL("/map");
    await expect(page.getByTestId("loading-place")).toHaveCount(0);
    await mapReady(page);
  });
}

test("an address with an unknown region opens the whole map", async ({ page }) => {
  await open(page, "/map#region=atlantis");
  await mapReady(page);
  await expect(panel(page)).toHaveCount(0);
  await expect(names(page)).toHaveCount(16);
});
