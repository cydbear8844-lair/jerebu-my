import { expect, mapReady, open, ready, test, type Page } from "./helpers";

/** Not a place that the site itself names anywhere. */
const VISITOR = { latitude: 5.8763, longitude: 116.1429, accuracy: 25 };
const ALLOWED = {
  local: [
    "jerebu-language",
    "jerebu-motion",
    "jerebu-place",
    "jerebu-saved",
    "jerebu-theme",
    "jerebu-wind",
  ],
  session: ["jerebu-camera", "jerebu-map-opening"],
};
const kept = (page: Page) =>
  page.evaluate(() => ({ local: { ...localStorage }, session: { ...sessionStorage } }));
const visit = (page: Page, name: string) =>
  page
    .getByRole("navigation", { name: "Main navigation" })
    .getByRole("link", { name, exact: true })
    .click();

test("the browser keeps only the keys that Privacy names, and no coordinates", async ({
  page,
  context,
}) => {
  test.setTimeout(120000);
  const sent: string[] = [];
  page.on("request", (request) => sent.push(`${request.url()} ${request.postData() ?? ""}`));
  const addresses: string[] = [];
  page.on("framenavigated", (frame) => addresses.push(frame.url()));
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation(VISITOR);
  await open(page, "/", { region: "14", fresh: true });
  expect(await kept(page)).toEqual({ local: {}, session: {} });

  await page.getByRole("button", { name: "BM", exact: true }).click();
  await page.getByRole("button", { name: "EN", exact: true }).click();
  await page.getByRole("button", { name: /^Theme: / }).click();
  await page.getByRole("menuitemradio", { name: "Dark" }).click();
  await visit(page, "Places");
  await page.getByRole("button", { name: "Save Johor", exact: true }).click();
  await page.getByRole("button", { name: /^Perak/ }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Perak");

  await visit(page, "Map");
  await mapReady(page);
  await page.getByRole("button", { name: "Zoom in" }).click();
  await expect
    .poll(async () => Object.keys((await kept(page)).session).sort())
    .toEqual(ALLOWED.session);
  await mapReady(page);
  await page.getByRole("combobox", { name: "Map layers" }).selectOption("combined");
  await expect(page.getByTestId("wind-status")).toHaveAttribute("data-wind-valid-at", /Z$/);
  await page.getByRole("button", { name: "Pause movement" }).click();
  const camera = (await kept(page)).session["jerebu-camera"];
  await page.getByRole("button", { name: "Near me", exact: true }).click();
  const card = page.getByRole("region", { name: "Near me result" });
  await expect(card).toHaveAttribute("data-location-phase", "settled");
  await expect(card).toContainText("Demo station / Sabah");
  await mapReady(page);
  expect((await kept(page)).session["jerebu-camera"], "the view of near me").toBe(camera);

  await visit(page, "Home");
  await page.getByRole("button", { name: "Use my exact location" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(/^Nearest station: /);
  await page.reload();
  await ready(page);
  await page.getByRole("link", { name: /^See Demo station/ }).click();
  await expect(page).toHaveURL(/\/station\//);
  await page.getByRole("button", { name: "Save location" }).click();
  await page.goto("/privacy");
  for (const item of ["language", "theme", "movement is paused", "seen the map open"])
    await expect(page.getByRole("main")).toContainText(new RegExp(item, "i"));

  const { local, session } = await kept(page);
  expect(Object.keys(local).sort()).toEqual(ALLOWED.local);
  expect(Object.keys(session).sort()).toEqual(ALLOWED.session);
  expect(await context.cookies()).toEqual([]);
  expect(await page.evaluate(async () => (await indexedDB.databases()).length)).toBe(0);
  expect(await page.evaluate(async () => (await caches.keys()).length)).toBe(0);
  expect(JSON.parse(local["jerebu-place"])).toEqual({ kind: "near-me", regionId: "sabah" });

  // Three digits of either number would place the visitor within a street or two.
  const position = /5\.87\d|116\.14\d/;
  expect(JSON.stringify({ local, session })).not.toMatch(position);
  expect(addresses.filter((address) => position.test(address))).toEqual([]);
  expect(sent.filter((request) => position.test(request))).toEqual([]);
});
