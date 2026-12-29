import {
  expect,
  LATEST,
  mapCanvas,
  mapPage,
  mapReady,
  nearMe,
  openMap,
  openRegion,
  regionPanel,
  test,
} from "./helpers";

test.use({ video: { mode: "on", size: { width: 1440, height: 900 } } });

test("continuous interaction recording without screenshot viewport changes", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 3, longitude: 101.5, accuracy: 25 });
  await openMap(page);
  await mapCanvas(page).evaluate((canvas) => (canvas.dataset.identity = "continuous"));
  await nearMe(page);
  await expect
    .poll(() =>
      page
        .getByTestId("near-me-ring")
        .evaluate((ring) => ring.getAnimations().filter((a) => a.playState === "running").length),
    )
    .toBe(0);
  await page.getByRole("button", { name: "Dismiss location result" }).click();
  await openRegion(page, "Selangor");
  await expect(mapCanvas(page)).toHaveAttribute("data-identity", "continuous");
  await page.goBack();
  await expect(regionPanel(page)).toHaveCount(0);
  await mapReady(page);
  await page.getByRole("slider", { name: "Observation time" }).press("ArrowLeft");
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", "2026-09-21T03:00:00.000Z");
  await page.getByRole("button", { name: "Play hourly observations" }).click();
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", LATEST);
  await expect(page.getByRole("button", { name: "Play hourly observations" })).toBeVisible();
  await expect(mapCanvas(page)).toHaveCount(1);
  await expect(mapCanvas(page)).toHaveAttribute("data-identity", "continuous");
});
