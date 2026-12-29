import { REGIONS } from "../../src/lib/regions";
import {
  expect,
  LATEST,
  listRow,
  mapCanvas,
  mapName,
  mapPage,
  mapReady,
  open,
  openMap,
  ready,
  regionPanel,
  sidewaysScroll,
  test,
} from "./helpers";

test("national WebGL map, 16 regions, hover without requests, geographic selection and Back", async ({
  page,
}) => {
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openMap(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Map");
  await expect(mapPage(page)).toContainText("Demo: simulated readings");
  await expect(mapCanvas(page)).toBeVisible();
  await expect(page.getByRole("button", { name: "Sabah & Sarawak", exact: true })).toBeVisible();
  const rows = page.getByTestId("list-panel").getByRole("listitem");
  const selangor = await listRow(page, "Selangor");
  await expect(rows).toHaveCount(16);
  // An old reading and a missing one are both no reading now.
  await expect(await listRow(page, "Kelantan")).toContainText("No data");
  await expect(await listRow(page, "Perlis")).toContainText("No data");
  const requests: string[] = [];
  page.on("request", (request) => {
    if (request.url().includes("/api/")) requests.push(request.url());
  });
  await selangor.hover();
  await expect(page).toHaveURL("/map");
  await selangor.focus();
  expect(requests).toEqual([]);
  await selangor.click();
  await expect(page).toHaveURL("/map#region=selangor");
  await expect(regionPanel(page).getByRole("heading", { name: "Selangor" })).toBeVisible();
  await regionPanel(page).getByRole("link", { name: "See details of Selangor" }).click();
  await expect(page).toHaveURL("/region/selangor");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Selangor");
  await expect(page.getByTestId("history-chart")).toBeVisible();
  await page.goBack();
  await expect(regionPanel(page)).toBeVisible();
  await page.goBack();
  await expect(regionPanel(page)).toHaveCount(0);
  await mapReady(page);
  const mapBounds = (await mapCanvas(page).boundingBox())!;
  for (const name of ["Perlis", "Sabah"]) {
    await expect(mapName(page, name)).toBeVisible();
    const bounds = (await mapName(page, name).boundingBox())!;
    expect(bounds.x).toBeGreaterThanOrEqual(mapBounds.x);
    expect(bounds.y).toBeGreaterThanOrEqual(mapBounds.y);
    expect(bounds.x + bounds.width).toBeLessThanOrEqual(mapBounds.x + mapBounds.width);
    expect(bounds.y + bounds.height).toBeLessThanOrEqual(mapBounds.y + mapBounds.height);
  }
  // Beside the name, on the shape of the region itself.
  const sabah = (await mapName(page, "Sabah").boundingBox())!;
  await page.mouse.click(sabah.x + sabah.width / 2 + 15, sabah.y + sabah.height + 20);
  await expect(page).toHaveURL("/map#region=sabah");
  await expect(regionPanel(page).getByRole("heading", { name: "Sabah" })).toBeVisible();
  await expect(mapCanvas(page)).toHaveCount(1);
  await expect(mapName(page, "Sabah")).toBeVisible();
  expect(errors).toEqual([]);
});

for (const { slug, name } of REGIONS) {
  test(`region deep link reload: ${slug}`, async ({ page }) => {
    await open(page, `/region/${slug}`);
    const shows = async () => {
      await expect(page).toHaveURL(`/region/${slug}`);
      await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
      await expect(page.getByTestId("tile-stations").getByRole("listitem")).toHaveCount(2);
      await expect(page.getByText("Demo: simulated readings").first()).toBeVisible();
      if (["perlis", "kelantan"].includes(slug)) {
        await expect(page.getByTestId("reading")).toContainText("No reading right now");
        await expect(page.getByTestId("reading-value")).toHaveCount(0);
      } else await expect(page.getByTestId("reading-value")).toHaveText(/^\d+ IPU$/);
    };
    await shows();
    await page.reload();
    await ready(page);
    await shows();
  });
}

test("unknown region and nested route return not found", async ({ page }) => {
  for (const path of ["/region/not-a-region", "/region/selangor/anything"]) {
    const response = await open(page, path);
    expect(response?.status()).toBe(404);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("We can't find that page");
    await page.getByRole("link", { name: "Go to Home" }).click();
    await expect(page.getByTestId("reading")).toBeVisible();
  }
});

test("search and sorting, station navigation, history ranges, null gaps and custom range", async ({
  page,
}) => {
  await open(page, "/region/selangor");
  const stations = page.getByTestId("tile-stations");
  await stations.getByRole("combobox", { name: "Sort stations" }).selectOption("value");
  // Highest first, and a station without a current reading after those that have one.
  await expect(stations.getByRole("listitem").first()).toContainText("Selangor A");
  await expect(stations.getByRole("listitem").last()).toContainText("Selangor B");
  await stations.getByRole("searchbox", { name: "Search stations" }).fill("Selangor B");
  await expect(stations.getByRole("listitem")).toHaveCount(1);
  await expect(stations.getByRole("listitem")).toContainText("No data");
  await stations.getByRole("listitem").getByRole("link").click();
  await expect(page).toHaveURL("/station/demo-selangor-b");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Demo station / Selangor B");
  const chart = page.getByTestId("history-chart");
  await expect(chart).toHaveCount(1);
  await expect(chart).toHaveAccessibleName(/^Demo station \/ Selangor B\. /);
  expect(Number(await chart.getAttribute("data-gap-count"))).toBeGreaterThan(0);
  await page.getByRole("button", { name: "7d", exact: true }).click();
  await expect(chart).toHaveAttribute("data-point-count", "169");
  await page.getByRole("button", { name: "30d", exact: true }).click();
  await expect(chart).toHaveAttribute("data-point-count", "721");
  await expect(chart).toHaveAccessibleName(/^Demo station \/ Selangor B\. /);
  await page.getByRole("button", { name: "View data table" }).click();
  const rows = page.getByRole("table").getByRole("rowgroup").last().getByRole("row");
  await expect(rows).toHaveCount(721);
  await page.getByRole("button", { name: "Custom", exact: true }).click();
  await page.getByLabel("From (MYT)").fill("2026-09-20T00:00");
  await page.getByLabel("To (MYT)").fill("2026-09-21T00:00");
  await page.getByRole("button", { name: "Apply range" }).click();
  await expect(rows).toHaveCount(25);
  await page.getByRole("button", { name: "View data table" }).click();
  await expect(chart).toHaveAttribute("data-point-count", "25");
});

test("persistent saved locations, BM/EN dictionaries and accessible share fallback", async ({
  page,
}) => {
  await open(page, "/region/labuan");
  await page.getByRole("button", { name: "Save location", exact: true }).click();
  await page.getByRole("button", { name: "BM", exact: true }).click();
  await expect(page.getByText("Demo: bacaan simulasi").first()).toBeVisible();
  await page.reload();
  await ready(page);
  await expect(page.locator("html")).toHaveAttribute("lang", "ms");
  await expect(
    page.getByRole("button", { name: "Buang lokasi tersimpan", exact: true }),
  ).toBeVisible();
  await page
    .getByRole("navigation", { name: "Navigasi utama" })
    .getByRole("link", { name: "Tempat", exact: true })
    .click();
  const saved = page.getByRole("region", { name: "Disimpan", exact: true });
  await expect(saved.getByRole("listitem")).toHaveCount(1);
  await expect(saved.getByRole("listitem")).toContainText("Labuan");
  await saved.getByRole("link").click();
  await expect(page).toHaveURL("/region/labuan");
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await page.evaluate(() => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
  });
  await page.getByRole("button", { name: "Share", exact: true }).click();
  const address = page.getByRole("textbox", { name: "Copy this link" });
  await expect(address).toHaveValue(/\/region\/labuan$/);
  await expect(address).toBeFocused();
  await expect(page.getByTestId("reading-value")).toHaveText("45 IPU");
  // Zero is a value, and not a missing one.
  await open(page, "/station/demo-labuan-a");
  await expect(page.getByTestId("reading-value")).toHaveText("0 IPU");
  await expect(page.getByTestId("reading")).toContainText("Good");
});

test("mobile region panel focus, navigation, map/list and responsive layout", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMap(page);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  const mobileCanvas = await mapCanvas(page).boundingBox();
  expect(mobileCanvas?.height).toBeGreaterThan(400);
  expect(mobileCanvas?.width).toBeGreaterThan(300);
  await expect(page.getByRole("button", { name: "All Malaysia", exact: true })).toBeVisible();
  await (await listRow(page, "Kuala Lumpur")).press("Enter");
  await expect(page).toHaveURL("/map#region=kuala-lumpur");
  await expect(
    regionPanel(page).getByRole("heading", { name: "Kuala Lumpur", exact: true }),
  ).toBeFocused();
  await page.keyboard.press("Escape");
  await expect(regionPanel(page)).toHaveCount(0);
  await expect(page.getByRole("button", { name: "List", exact: true })).toBeFocused();
  await (await listRow(page, "Kuala Lumpur")).click();
  await page.getByRole("link", { name: "See details of Kuala Lumpur" }).click();
  await expect(page).toHaveURL("/region/kuala-lumpur");
  await expect(page.getByTestId("history-chart")).toBeVisible();
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
  await page.setViewportSize({ width: 1024, height: 768 });
  await openMap(page);
  expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
});

test("map download failure retains all region navigation", async ({ page }) => {
  await page.route("**/data/malaysia-regions.geojson", (route) => route.abort());
  await open(page, "/map");
  await expect(page.getByTestId("map-status")).toContainText("The map isn't available here.");
  await expect(page.getByTestId("list-panel").getByRole("listitem")).toHaveCount(16);
  await (await listRow(page, "Perlis")).click();
  await page.getByRole("link", { name: "See details of Perlis" }).click();
  await expect(page).toHaveURL("/region/perlis");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Perlis");
});

test("replay changes as-of, never chooses future observations, and returns latest", async ({
  page,
  request,
}) => {
  await openMap(page);
  const slider = page.getByRole("slider", { name: "Observation time" });
  const timeline = page.getByRole("region", { name: "Observation timeline" });
  await slider.focus();
  await slider.press("ArrowLeft");
  await expect(timeline).toContainText("Historical");
  await expect(page.getByTestId("map-time")).toHaveText("21 Sept 2026, 11:00 MYT");
  const response = await request.get("/api/overview?at=2026-09-20T04%3A00%3A00.000Z");
  expect(response.status()).toBe(200);
  const body = await response.json();
  expect(body.observations.length).toBeGreaterThan(0);
  for (const reading of body.observations)
    expect(Date.parse(reading.observedAt)).toBeLessThanOrEqual(Date.parse(body.asOf));
  await page.getByRole("button", { name: "Latest available" }).click();
  await expect(slider).toHaveValue(String(Date.parse(LATEST)));
  await expect(page.getByTestId("map-time")).toHaveText("21 Sept 2026, 12:00 MYT");
  await expect(timeline).not.toContainText("Historical");
});

test("API range and station validation returns honest errors and no-store", async ({ request }) => {
  const overview = await request.get("/api/overview");
  expect(overview.headers()["cache-control"]).toContain("no-store");
  expect((await overview.json()).mode).toBe("demo");
  expect((await request.get("/api/overview?at=not-a-time")).status()).toBe(400);
  expect(
    (
      await request.get(
        "/api/history?stationId=missing&start=2026-09-20T00:00:00Z&end=2026-09-21T00:00:00Z",
      )
    ).status(),
  ).toBe(404);
  expect(
    (
      await request.get(
        "/api/history?stationId=demo-selangor-a&start=2026-09-22T00:00:00Z&end=2026-09-20T00:00:00Z",
      )
    ).status(),
  ).toBe(400);
});

test("repeating the active history range and unchanged custom submission keeps observations usable", async ({
  page,
}) => {
  await open(page, "/station/demo-selangor-a");
  const chart = page.getByTestId("history-chart");
  await expect(chart).toBeVisible();
  await page.getByRole("button", { name: "24h", exact: true }).click();
  await expect(chart).toBeVisible();
  await page.getByRole("button", { name: "Custom", exact: true }).click();
  await page.getByRole("button", { name: "Apply range", exact: true }).click();
  await expect(chart).toBeVisible();
  await page.getByRole("button", { name: "Apply range", exact: true }).click();
  await expect(chart).toBeVisible();
});

test("mobile map failure shows the list, which can be searched and used", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.route("**/data/malaysia-regions.geojson", (route) => route.abort());
  await open(page, "/map");
  await expect(page.getByTestId("map-status")).toContainText("Choose a region from the list.");
  await expect(page.getByRole("button", { name: "List", exact: true })).toHaveCount(0);
  await page.getByRole("searchbox", { name: "Search places" }).fill("putra");
  await expect(page.getByTestId("list-panel").getByRole("listitem")).toHaveCount(1);
  await (await listRow(page, "Putrajaya")).click();
  await expect(regionPanel(page)).toContainText("Putrajaya");
  await expect(regionPanel(page)).toBeInViewport();
});
