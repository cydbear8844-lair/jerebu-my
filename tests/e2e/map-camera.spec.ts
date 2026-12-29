import { writeFile } from "node:fs/promises";
import {
  expect,
  LATEST,
  mapCanvas,
  mapName,
  openMap,
  regionPanel,
  sidewaysScroll,
  test,
} from "./helpers";

test.afterEach(async ({ page }) => {
  await page.goto("about:blank");
});

for (const { viewport, reducedMotion } of [
  { viewport: { width: 1440, height: 900 }, reducedMotion: "no-preference" },
  { viewport: { width: 1920, height: 1080 }, reducedMotion: "reduce" },
  { viewport: { width: 1024, height: 768 }, reducedMotion: "no-preference" },
  { viewport: { width: 390, height: 844 }, reducedMotion: "reduce" },
] as const) {
  test(`regional reset restores the entry fit at ${viewport.width}px with ${reducedMotion} motion`, async ({
    page,
  }, info) => {
    await page.setViewportSize(viewport);
    await page.emulateMedia({ reducedMotion });
    const errors: string[] = [];
    const measurements = [];
    page.on("pageerror", (error) => errors.push(error.message));
    for (const [region, name] of [
      ["sabah", "Sabah"],
      ["putrajaya", "Putrajaya"],
    ]) {
      // A new page each time, because an address that differs only in its hash loads nothing.
      await page.goto("about:blank");
      await openMap(page, `/map#region=${region}`);
      await expect(regionPanel(page)).toBeVisible();
      await page
        .getByRole("combobox", { name: "Map layers", exact: true })
        .selectOption("combined");
      const field = page.getByTestId("wind-canvas");
      await expect(field).toHaveAttribute("data-valid-at", LATEST);
      const canvas = mapCanvas(page);
      const original = await canvas.elementHandle();
      const label = mapName(page, name);
      await expect(label).toBeVisible();
      await expect(label).toHaveAttribute("style", /translate\(/);
      const shell = page.getByTestId("map-shell");
      await expect(shell).toHaveAttribute("data-camera-state", "idle");
      const entry = (await label.boundingBox())!;
      const distance = async () => {
        const current = await label.boundingBox();
        return current ? Math.hypot(current.x - entry.x, current.y - entry.y) : Infinity;
      };
      await page.getByRole("button", { name: "Zoom in", exact: true }).click();
      await expect(shell).toHaveAttribute("data-camera-state", "idle");
      const reset = page.getByRole("button", { name: "Reset view", exact: true });
      await reset.focus();
      await reset.press("Enter");
      await expect(shell).toHaveAttribute("data-camera-state", "idle");
      await expect.poll(distance).toBeLessThan(2);
      if (reducedMotion === "reduce") {
        await expect(field).toHaveAttribute("data-running", "false");
      } else {
        const frames = Number((await field.getAttribute("data-frames")) ?? 0);
        await expect
          .poll(async () => Number((await field.getAttribute("data-frames")) ?? 0))
          .toBeGreaterThan(frames + 2);
      }
      expect(await canvas.evaluate((element, previous) => element === previous, original)).toBe(
        true,
      );
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
      measurements.push({ region, entry, reset: await label.boundingBox() });
    }
    await writeFile(
      info.outputPath("camera.json"),
      JSON.stringify({ viewport, reducedMotion, measurements, errors }, null, 2),
    );
    expect(errors).toEqual([]);
  });
}
