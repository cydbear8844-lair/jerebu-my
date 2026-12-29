import {
  expect,
  mapCanvas,
  mapName,
  mapReady,
  nearMe,
  nearMeCard,
  nearMeStation,
  openMap,
  ready,
  test,
} from "./helpers";

test("changing from desktop to phone reframes both parts of Malaysia", async ({ page }) => {
  await openMap(page);
  await page.getByRole("button", { name: "All Malaysia", exact: true }).click();
  await expect
    .poll(() => page.evaluate(() => Boolean(sessionStorage.getItem("jerebu-camera"))))
    .toBe(true);
  // On the small screen the mouse would rest on the colour key, which then shows one level only.
  await page.mouse.move(0, 0);
  await page.setViewportSize({ width: 390, height: 844 });
  await page.reload();
  await ready(page);
  await mapReady(page);
  const map = (await mapCanvas(page).boundingBox())!;
  for (const name of ["Johor", "Sabah"]) {
    await expect(mapName(page, name)).toBeVisible();
    const label = (await mapName(page, name).boundingBox())!;
    const x = label.x + label.width / 2;
    const y = label.y + label.height / 2;
    expect(x >= map.x && x <= map.x + map.width, `${name} across`).toBe(true);
    expect(y >= map.y && y <= map.y + map.height, `${name} down`).toBe(true);
  }
});

for (const [from, to] of [
  [
    { width: 390, height: 844 },
    { width: 844, height: 390 },
  ],
  [
    { width: 1024, height: 768 },
    { width: 768, height: 1024 },
  ],
])
  test(`the place that Near me found stays in sight when a screen of ${from.width}px is turned`, async ({
    page,
    context,
  }) => {
    await page.setViewportSize(from);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await context.grantPermissions(["geolocation"]);
    // Kuantan, far from every station, so the two need more than the middle of the map.
    await context.setGeolocation({ longitude: 103.33, latitude: 3.82 });
    await openMap(page);
    await nearMe(page);
    const places = [
      page.getByRole("img", { name: "Your approximate location", exact: true }),
      nearMeStation(page),
    ];
    const inSight = async () => {
      await mapReady(page);
      const stage = (await page.getByTestId("map-stage").boundingBox())!;
      const card = (await nearMeCard(page).boundingBox())!;
      // On a wide screen this is the bar at the top.
      const bar = (await page.getByRole("navigation", { name: "Main navigation" }).boundingBox())!;
      const bottom = Math.min(stage.y + stage.height, bar.y > stage.y ? bar.y : Infinity);
      const middles = [];
      for (const place of places) {
        const box = (await place.boundingBox())!;
        const x = box.x + box.width / 2;
        const y = box.y + box.height / 2;
        middles.push({ x, y });
        expect(x > stage.x && x < stage.x + stage.width, `across, ${x}`).toBe(true);
        expect(y > stage.y && y < bottom, `down, ${y} of ${bottom}`).toBe(true);
        expect(
          x > card.x && x < card.x + card.width && y > card.y && y < card.y + card.height,
          "under the card",
        ).toBe(false);
      }
      return Math.hypot(middles[0].x - middles[1].x, middles[0].y - middles[1].y);
    };
    const { width, height } = to;
    await inSight();
    await page.setViewportSize({ width, height });
    // With all of Malaysia in view the two would lie almost on each other.
    expect(await inSight()).toBeGreaterThan(40);
    await expect(mapName(page, "Johor")).toHaveCount(0);
    await page.setViewportSize(from);
    await inSight();
    await expect(mapName(page, "Johor")).toHaveCount(0);
  });

test("a view that the visitor moved to stays when a phone is turned, and an untouched one is fitted", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.emulateMedia({ reducedMotion: "reduce" });
  await openMap(page);
  const turned = async (width: number, height: number) => {
    await page.setViewportSize({ width, height });
    await mapReady(page);
  };
  await turned(844, 390);
  await expect(mapName(page, "Johor")).toBeVisible();
  await page.getByRole("button", { name: "Sabah & Sarawak", exact: true }).click();
  await mapReady(page);
  await expect(mapName(page, "Sabah")).toBeVisible();
  await expect(mapName(page, "Johor")).toHaveCount(0);
  await turned(390, 844);
  await expect(mapName(page, "Sarawak")).toBeVisible();
  await expect(mapName(page, "Johor")).toHaveCount(0);
});

test("near-me uses consented position for distance without persisting coordinates", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ longitude: 101.69, latitude: 3.14 });
  await openMap(page);
  const kept = () => page.evaluate(() => JSON.stringify([localStorage, sessionStorage]));
  const before = await kept();
  await nearMe(page);
  await expect(nearMeCard(page)).toContainText("Fictional demo station");
  await expect(nearMeCard(page)).toContainText("straight-line distance");
  expect(await kept()).toBe(before);
});
