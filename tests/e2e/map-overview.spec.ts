import { expect, test, type Page } from "@playwright/test";

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
type Box = { x: number; y: number; width: number; height: number };

async function ready(page: Page, path = "/") {
  await page.goto(path);
  await expect(page.locator(".map-shell")).toHaveAttribute("data-map-loaded", "true");
  await expect(page.locator(".map-shell")).toHaveAttribute("data-camera-state", "idle");
}

async function box(page: Page, selector: string): Promise<Box> {
  const found = await page.locator(selector).first().boundingBox();
  expect(found, selector).not.toBeNull();
  return found!;
}

for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  test(`a region opened from the overview is framed like its own page at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    // The distance between Sabah's two stations on screen stands in for the zoom level.
    const spread = async () => {
      const markers = page.locator(".station-marker");
      await expect(markers).toHaveCount(2);
      const [a, b] = await Promise.all([
        markers.nth(0).boundingBox(),
        markers.nth(1).boundingBox(),
      ]);
      return Math.hypot(a!.x - b!.x, a!.y - b!.y);
    };
    await ready(page, "/region/sabah");
    const direct = await spread();
    await ready(page);
    await page.locator("[data-label-id=sabah]").click();
    if (width === 390) await page.getByRole("dialog").getByRole("link").first().click();
    await expect(page).toHaveURL(/\/region\/sabah$/);
    await expect.poll(spread).toBeCloseTo(direct, 0);
  });
}

test("a region name does not cover its stations", async ({ page }) => {
  for (const region of ["sabah", "johor", "perlis"]) {
    await ready(page, `/region/${region}`);
    await expect(page.locator(`[data-label-id=${region}]`)).toBeVisible();
    for (const marker of await page.locator(".station-marker").all())
      expect(
        overlap(await box(page, `[data-label-id=${region}]`), (await marker.boundingBox())!),
        region,
      ).toBe(false);
  }
});

test("the worst readings stay visible on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await ready(page);
  await expect(page.locator("[data-label-id=putrajaya]")).toContainText("314");
  await expect(page.locator("[data-label-id=putrajaya]")).toBeVisible();
  await expect(page.locator("[data-label-id=kuala-lumpur]")).toContainText("221");
  await expect(page.locator("[data-label-id=kuala-lumpur]")).toBeVisible();
});

for (const [width, height] of [
  [1920, 1080],
  [1440, 900],
  [1280, 720],
  [1200, 800],
  [1024, 768],
  [768, 1024],
  [412, 915],
  [390, 844],
  [360, 800],
  [344, 882],
  [320, 700],
])
  test(`all 16 names show and stay clear in the national view at ${width}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await ready(page);
    const names = page.locator("[data-label-id]");
    await expect(names).toHaveCount(16);
    for (const name of await names.all()) await expect(name).toBeVisible();
    const covered = await page.evaluate(() => {
      const map = document.querySelector("canvas.maplibregl-canvas")!.getBoundingClientRect();
      const labels = [...document.querySelectorAll<HTMLElement>("[data-label-id]")].map((el) => ({
        id: el.dataset.labelId,
        box: el.getBoundingClientRect(),
      }));
      return [...document.querySelectorAll<SVGLineElement>("[data-leader-id]")]
        .filter((line) => getComputedStyle(line).visibility === "visible")
        .flatMap((line) => {
          const at = (name: string) => Number(line.getAttribute(name));
          return labels
            .filter(({ id }) => id !== line.dataset.leaderId)
            .filter(({ box }) =>
              // Short of the far end, which touches the leader's own label.
              Array.from({ length: 40 }, (_, step) => step / 40).some((part) => {
                const x = map.left + at("x1") + (at("x2") - at("x1")) * part;
                const y = map.top + at("y1") + (at("y2") - at("y1")) * part;
                return x > box.left && x < box.right && y > box.top && y < box.bottom;
              }),
            )
            .map(({ id }) => `${id} covers the line to ${line.dataset.leaderId}`);
        });
    });
    expect(covered).toEqual([]);
  });

const borneo = ["sabah", "sarawak", "labuan"];

async function peninsulaNames(page: Page) {
  const ids = await page
    .locator("[data-label-id]")
    .evaluateAll((names) => names.map((name) => name.getAttribute("data-label-id")!));
  const peninsula = ids.filter((id) => !borneo.includes(id));
  expect(peninsula).toHaveLength(13);
  return peninsula;
}

for (const width of [320, 390, 480, 1440])
  for (const missing of [false, true])
    test(`the peninsula view names its 13 regions at ${width}${missing ? " without readings" : ""}`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height: width < 600 ? 844 : 900 });
      await ready(page);
      // The Malay wording is the widest text a territory box has to hold.
      if (missing)
        await page.locator(".territory-callout small").evaluateAll((values) =>
          values.forEach((value) => {
            value.classList.add("no-data");
            value.textContent = "Tiada data";
          }),
        );
      await page.getByRole("button", { name: "Peninsular Malaysia", exact: true }).click();
      await expect(page.locator(".map-shell")).toHaveAttribute("data-camera-state", "idle");
      for (const id of await peninsulaNames(page))
        await expect(page.locator(`[data-label-id=${id}]`), id).toBeVisible();
    });

test("pointing at a region outside the view hides no name", async ({ page }) => {
  await page.setViewportSize({ width: 1680, height: 1050 });
  await ready(page);
  await page.getByRole("button", { name: "Peninsular Malaysia", exact: true }).click();
  await expect(page.locator(".map-shell")).toHaveAttribute("data-camera-state", "idle");
  const peninsula = await peninsulaNames(page);
  await page.locator(".region-row[href='/region/sabah']").hover();
  await expect(page.locator(".region-row[href='/region/sabah']")).toHaveClass(/highlighted/);
  for (const id of peninsula) await expect(page.locator(`[data-label-id=${id}]`), id).toBeVisible();
});

test("the preview stays clear of the hovered region's label", async ({ page }) => {
  for (const [width, view] of [
    [1440, "All Malaysia"],
    [1024, "Peninsular Malaysia"],
  ] as const) {
    await page.setViewportSize({ width, height: 900 });
    await ready(page);
    await page.getByRole("button", { name: view, exact: true }).click();
    await page.waitForTimeout(700);
    for (const region of ["terengganu", "johor", "perlis"]) {
      await page.locator(`[data-label-id=${region}]`).hover();
      await expect(page.locator(".map-preview")).toBeVisible();
      expect(
        overlap(await box(page, ".map-preview"), await box(page, `[data-label-id=${region}]`)),
        `${region} at ${width}`,
      ).toBe(false);
    }
  }
});
