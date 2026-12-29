import { expect, mapCanvas, mapReady, openMap, test, type Page } from "./helpers";

const camera = (page: Page) =>
  page.evaluate((): { zoom?: number; center?: [number, number] } =>
    JSON.parse(sessionStorage.getItem("jerebu-camera") ?? "{}"),
  );

test("wheel zoom stays inside the map while the surrounding page still scrolls", async ({
  page,
}) => {
  await openMap(page);
  await page.getByRole("button", { name: "All Malaysia", exact: true }).click();
  await mapReady(page);
  const zoom = () =>
    page.evaluate(() => JSON.parse(sessionStorage.getItem("jerebu-camera") ?? "{}").zoom ?? 0);
  await expect.poll(zoom).toBeGreaterThan(0);
  const initialZoom = await zoom();
  const canvas = mapCanvas(page);
  await canvas.scrollIntoViewIfNeeded();
  const bounds = (await canvas.boundingBox())!;
  const initialScroll = await page.evaluate(() => scrollY);
  await page.mouse.move(bounds.x + bounds.width * 0.6, bounds.y + bounds.height * 0.4);
  await page.mouse.wheel(0, -450);
  await expect.poll(zoom).toBeGreaterThan(initialZoom + 0.1);
  await mapReady(page);
  const enlargedZoom = await zoom();
  expect(Math.abs((await page.evaluate(() => scrollY)) - initialScroll)).toBeLessThan(2);
  await page.mouse.wheel(0, 450);
  await expect.poll(zoom).toBeLessThan(enlargedZoom - 0.1);
  await mapReady(page);
  await expect(canvas).toHaveCount(1);
  await page.mouse.move(12, 100);
  await page.mouse.wheel(0, 350);
  await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(initialScroll + 20);
});

test("a wheel and a drag on the open card move the map, and open nothing", async ({ page }) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await openMap(page);
  await page.getByRole("button", { name: "All Malaysia", exact: true }).click();
  await mapReady(page);
  const before = await camera(page);
  const card = page.getByTestId("peek-card");
  const onCard = async () => {
    await page.locator('[data-label-id="johor"]').hover();
    await expect(card).toHaveCSS("opacity", "1");
    const box = (await card.boundingBox())!;
    await page.mouse.move(box.x + box.width / 2, box.y + box.height - 12);
    await expect(card).toContainText("Johor");
  };
  await onCard();
  const scroll = await page.evaluate(() => scrollY);
  await page.mouse.wheel(0, -300);
  await expect.poll(async () => (await camera(page)).zoom).toBeGreaterThan(before.zoom! + 0.1);
  await mapReady(page);
  expect(await page.evaluate(() => scrollY)).toBe(scroll);

  await onCard();
  const { center } = await camera(page);
  await page.mouse.down();
  await page.mouse.move(700, 420, { steps: 6 });
  await page.mouse.move(640, 400, { steps: 6 });
  await page.mouse.up();
  await expect.poll(async () => (await camera(page)).center![0]).not.toBeCloseTo(center![0], 1);
  await mapReady(page);
  expect(new URL(page.url()).hash).toBe("");
  // A press without a drag still opens what the card is about.
  await page.getByRole("button", { name: "All Malaysia", exact: true }).click();
  await mapReady(page);
  await onCard();
  await page.mouse.down();
  await page.mouse.up();
  await expect(page).toHaveURL(/#region=johor$/);
});
