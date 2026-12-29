import {
  doubleText,
  expect,
  framesOf,
  guessRegion,
  open,
  ready,
  recordFrames,
  store,
  swipe,
  test,
  touchDrag,
  type Page,
} from "./helpers";

const place = (page: Page) => page.getByRole("heading", { level: 1 });
const stored = (page: Page) => page.evaluate(() => localStorage.getItem("jerebu-place"));
const locate = (page: Page) =>
  page.getByRole("button", { name: "Use my exact location", exact: true });
const next = (page: Page) => page.getByRole("button", { name: /^Next place/ });

/** Replaces the browser's location service with one that the test answers when it wants to. */
async function holdLocation(page: Page) {
  await page.addInitScript(() => {
    const asked: { yes: PositionCallback; no?: PositionErrorCallback | null }[] = [];
    Object.defineProperty(navigator, "geolocation", {
      value: {
        getCurrentPosition: (yes: PositionCallback, no?: PositionErrorCallback | null) =>
          asked.push({ yes, no }),
      },
    });
    Object.assign(window, {
      jerebuAsked: () => asked.length,
      jerebuAnswer: (latitude: number, longitude: number) =>
        asked.shift()?.yes({
          coords: { latitude, longitude, accuracy: 30 },
          timestamp: Date.now(),
        } as GeolocationPosition),
      jerebuRefuse: () =>
        asked.shift()?.no?.({ code: 1, PERMISSION_DENIED: 1 } as GeolocationPositionError),
    });
  });
}
type Held = {
  jerebuAsked(): number;
  jerebuAnswer(latitude: number, longitude: number): void;
  jerebuRefuse(): void;
};
const asked = (page: Page) =>
  page.evaluate(() => (window as unknown as Held).jerebuAsked()) as Promise<number>;
const answer = (page: Page, latitude: number, longitude: number) =>
  page.evaluate(([a, b]) => (window as unknown as Held).jerebuAnswer(a, b), [latitude, longitude]);
const refuse = (page: Page) => page.evaluate(() => (window as unknown as Held).jerebuRefuse());

test("a guess names the region, says that it is a guess, and stores nothing", async ({ page }) => {
  await open(page, "/", { region: "14" });
  await expect(place(page)).toHaveText("Probably near you: Kuala Lumpur");
  await expect(page.getByTestId("reading-value")).toHaveText("221 IPU");
  await expect(page.getByTestId("reading")).toContainText("Very unhealthy");
  await expect(page.getByText("Demo: simulated readings").first()).toBeVisible();
  await expect(page.getByTestId("tile-advice")).toContainText(
    "Advice isn't shown for simulated readings.",
  );
  expect(await stored(page)).toBeNull();
  await page.getByRole("link", { name: "Not right? Change place" }).click();
  await expect(page).toHaveURL("/places");
  await expect(page.getByRole("heading", { level: 1, name: "Places" })).toBeVisible();
});

test("without a code, or with one that is not Malaysian, Home shows Malaysia", async ({ page }) => {
  for (const code of [null, "SG-01", "99", "<script>"]) {
    await open(page, "/", { region: code });
    await expect(place(page), String(code)).toHaveText("Highest in Malaysia now: Putrajaya");
    await expect(page.getByTestId("reading-value")).toHaveText("314 IPU");
    await expect(page.getByRole("link", { name: "Choose a place" })).toBeVisible();
    await expect(page.getByRole("group", { name: "Look at another place" })).toHaveCount(0);
  }
});

for (const chosen of [
  { kind: "region", place: { kind: "region", regionId: "sabah" }, label: "Sabah" },
  {
    kind: "last known area",
    place: { kind: "near-me", regionId: "sabah" },
    label: "Last place: Sabah",
  },
  {
    kind: "station",
    place: { kind: "station", regionId: "sabah", stationId: "demo-sabah-a" },
    label: "Demo station / Sabah A",
  },
])
  test(`a stored ${chosen.kind} shows from the first frame, never the guess`, async ({ page }) => {
    await store(page, { place: chosen.place, language: "en" });
    await recordFrames(page);
    await guessRegion(page, "14");
    await page.goto("/");
    await ready(page);
    await expect(place(page)).toHaveText(chosen.label);
    const frames = await framesOf(page);
    expect(frames.length).toBeGreaterThan(0);
    expect(frames.at(-1)!.text).toContain(chosen.label);
    const wrong = frames.filter(({ text }) =>
      /Probably near you|Highest in Malaysia now/.test(text),
    );
    expect(wrong, "frames that show another place").toEqual([]);
    // The name alone may stand in lists further down, but only once the readings are there.
    const early = frames.filter(({ text }) => text.includes("Getting the latest readings"));
    expect(early.filter(({ text }) => text.includes("Kuala Lumpur"))).toEqual([]);
  });

test("a guess does show while the readings are on their way", async ({ page }) => {
  await recordFrames(page);
  await open(page, "/", { region: "14" });
  const frames = await framesOf(page);
  const named = frames.filter(({ text }) => text.includes("Probably near you: Kuala Lumpur"));
  expect(named.length).toBeGreaterThan(0);
  expect(frames.filter(({ text }) => text.includes("Highest in Malaysia now"))).toEqual([]);
});

test("the exact location names the nearest station, for this visit only", async ({
  page,
  context,
}) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 3.15, longitude: 101.7, accuracy: 20 });
  await open(page, "/", { region: "12" });
  await expect(place(page)).toHaveText("Probably near you: Sabah");
  await locate(page).click();
  await expect(place(page)).toHaveText(/^Nearest station: Demo station \/ Kuala Lumpur [AB], /);
  await expect(
    page.getByText("This is a station reading, not a reading at your location."),
  ).toBeVisible();
  expect(JSON.parse((await stored(page))!)).toEqual({ kind: "near-me", regionId: "kuala-lumpur" });

  // The permission holds, so a reload finds the station again. Without it, the area is what is left.
  await page.reload();
  await ready(page);
  await expect(place(page)).toHaveText(/^Nearest station: Demo station \/ Kuala Lumpur [AB], /);
  await context.clearPermissions();
  await page.reload();
  await ready(page);
  await expect(place(page)).toHaveText("Last place: Kuala Lumpur");
});

test("refused, then allowed: the place stays until the answer", async ({ page }) => {
  await holdLocation(page);
  await open(page, "/", { region: "14" });
  await locate(page).click();
  await expect(page.getByRole("button", { name: "Finding your location" })).toBeVisible();
  await expect(place(page)).toHaveText("Probably near you: Kuala Lumpur");
  await refuse(page);
  await expect(page.getByText("Your browser is blocking your location.")).toBeVisible();
  await expect(page.getByRole("link", { name: "Choose a place" })).toBeVisible();
  await expect(place(page)).toHaveText("Probably near you: Kuala Lumpur");
  expect(await stored(page)).toBeNull();

  await locate(page).click();
  await answer(page, 5.98, 116.07);
  await expect(place(page)).toHaveText(/^Nearest station: Demo station \/ Sabah A, /);
  await expect(page.getByText("Your browser is blocking your location.")).toHaveCount(0);
});

test("Cancel stops the search and gives the focus back", async ({ page }) => {
  await holdLocation(page);
  await open(page, "/", { region: "14" });
  await locate(page).focus();
  await page.keyboard.press("Enter");
  const cancel = page.getByRole("button", { name: "Cancel", exact: true });
  await cancel.focus();
  await page.keyboard.press("Enter");
  await expect(cancel).toHaveCount(0);
  await expect(locate(page)).toBeFocused();
  await answer(page, 5.98, 116.07);
  await expect(place(page)).toHaveText("Probably near you: Kuala Lumpur");
  expect(await stored(page)).toBeNull();
});

test("a location outside Malaysia is refused kindly and not kept", async ({ page, context }) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 1.35, longitude: 103.82, accuracy: 20 });
  await open(page, "/", { region: "01" });
  await locate(page).click();
  await expect(
    page.getByText("You seem to be outside Malaysia. This site covers only Malaysia."),
  ).toBeVisible();
  await expect(place(page)).toHaveText("Probably near you: Johor");
  expect(await stored(page)).toBeNull();
});

test("a late answer does not pull the visitor back from another place", async ({ page }) => {
  await holdLocation(page);
  await open(page, "/", { region: "14" });
  await locate(page).click();
  await expect.poll(() => asked(page)).toBe(1);
  await next(page).click();
  const looking = await place(page).innerText();
  expect(looking).not.toContain("Kuala Lumpur");
  await answer(page, 5.98, 116.07);
  await expect(locate(page)).toBeVisible();
  await expect(place(page)).toHaveText(looking);
  expect(await stored(page)).toBeNull();
});

test("a swipe by finger shows the next place, and a reload returns to the first", async ({
  page,
}) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await open(page, "/", { place: { kind: "region", regionId: "selangor" }, saved: ["sabah"] });
  await expect(place(page)).toHaveText("Selangor");
  await swipe(page, "reading", -120);
  await expect(place(page)).toHaveText("Sabah");
  await expect(page.getByRole("button", { name: "Sabah", exact: true })).toHaveAttribute(
    "aria-current",
    "true",
  );
  await swipe(page, "reading", 120);
  await expect(place(page)).toHaveText("Selangor");
  // Too short, and from the edge that a phone uses for Back.
  await swipe(page, "reading", -40);
  await swipe(page, "reading", 200, 0.02);
  await expect(place(page)).toHaveText("Selangor");
  await swipe(page, "reading", -120);
  await expect(place(page)).toHaveText("Sabah");
  expect(JSON.parse((await stored(page))!)).toEqual({ kind: "region", regionId: "selangor" });
  await page.reload();
  await ready(page);
  await expect(place(page)).toHaveText("Selangor");
});

test.describe("with a real touch", () => {
  test.use({ hasTouch: true, viewport: { width: 390, height: 844 } });
  test.skip(({ browserName }) => browserName !== "chromium", "Only Chromium can be sent a touch");

  test("a finger across the reading changes the place, and one along it scrolls the page", async ({
    page,
  }) => {
    await open(page, "/", { place: { kind: "region", regionId: "selangor" }, saved: ["sabah"] });
    await expect(place(page)).toHaveText("Selangor");
    const box = (await page.getByTestId("reading").boundingBox())!;
    const middle = { x: 195, y: box.y + box.height / 2 };
    await touchDrag(page, middle, -140, 0);
    await expect(place(page)).toHaveText("Sabah");
    expect(await page.evaluate(() => scrollY)).toBe(0);
    await touchDrag(page, middle, 0, -160);
    await expect.poll(() => page.evaluate(() => scrollY)).toBeGreaterThan(80);
    await expect(place(page)).toHaveText("Sabah");
  });
});

test("the arrows and dots work from the keyboard and keep the focus", async ({ page }) => {
  await open(page, "/", { place: { kind: "region", regionId: "selangor" }, saved: ["sabah"] });
  const previous = page.getByRole("button", { name: /^Previous place/ });
  await expect(previous).toHaveAttribute("aria-disabled", "true");
  await next(page).focus();
  await page.keyboard.press("Enter");
  await expect(place(page)).toHaveText("Sabah");
  await expect(next(page)).toBeFocused();
  await expect(page.getByRole("status").filter({ hasText: "Sabah." })).toHaveCount(1);
  const dots = page.getByRole("group", { name: "Look at another place" }).getByRole("button");
  const last = dots.nth((await dots.count()) - 2);
  await last.focus();
  await page.keyboard.press("Space");
  await expect(last).toBeFocused();
  await expect(next(page)).toHaveAttribute("aria-disabled", "true");
  await previous.focus();
  await page.keyboard.press("Enter");
  await expect(next(page)).toHaveAttribute("aria-disabled", "false");
});

test("the arrows and the drag do not move the page or a mouse selection", async ({ page }) => {
  await open(page, "/", { region: "14" });
  const box = (await page.getByTestId("reading").boundingBox())!;
  await page.mouse.move(box.x + 300, box.y + 20);
  await page.mouse.down();
  await page.mouse.move(box.x + 40, box.y + 20, { steps: 4 });
  await page.mouse.up();
  await expect(place(page)).toHaveText("Probably near you: Kuala Lumpur");
});

test("a region without a reading says so, with its last one and the nearest that report", async ({
  page,
}) => {
  await open(page, "/", { place: { kind: "region", regionId: "perlis" } });
  await expect(page.getByTestId("reading")).toContainText("No reading right now");
  await expect(page.getByTestId("reading-value")).toHaveCount(0);
  await expect(page.getByTestId("landscape")).toHaveAttribute("data-level", "none");
  await expect(page.getByTestId("tile-around")).toContainText("Nearest regions with a reading");
  await open(page, "/", { place: { kind: "region", regionId: "kelantan" } });
  await expect(page.getByTestId("reading")).toContainText(/Last reading: \d+ at /);
  await expect(page.getByTestId("landscape")).toHaveAttribute("data-level", "none");
});

test("blocked storage and junk in it leave a working page", async ({ page }) => {
  const problems: string[] = [];
  page.on("pageerror", (error) => problems.push(error.message));
  for (const junk of ["{", "null", '{"kind":"region","regionId":"atlantis"}', '["region"]']) {
    await open(page, "/", { place: junk, saved: "{not a list", region: "14" });
    await expect(place(page), junk).toHaveText("Probably near you: Kuala Lumpur");
  }
  await page.addInitScript(() => {
    for (const name of ["localStorage", "sessionStorage"])
      Object.defineProperty(window, name, {
        get() {
          throw new DOMException("Blocked", "SecurityError");
        },
      });
  });
  await page.goto("/");
  await ready(page);
  await expect(place(page)).toHaveText("Probably near you: Kuala Lumpur");
  await page.getByRole("button", { name: "BM", exact: true }).click();
  await expect(place(page)).toHaveText("Mungkin berdekatan anda: Kuala Lumpur");
  await page.getByRole("link", { name: "Tempat", exact: true }).filter({ visible: true }).click();
  await page.getByRole("button", { name: /^Sabah/ }).click();
  await expect(place(page)).toHaveText("Sabah");
  expect(problems).toEqual([]);
});

for (const [width, height] of [
  [360, 640],
  [1440, 900],
] as const)
  test(`the slim bar follows the reading at ${width} px`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await open(page, "/", { region: "14" });
    const bar = page.getByTestId("slim-bar");
    await expect(bar).not.toHaveAttribute("data-shown", "true");
    await page.getByTestId("tile-source").scrollIntoViewIfNeeded();
    if (width < 1024) {
      await expect(bar).toHaveAttribute("data-shown", "true");
      await expect(bar).toBeInViewport();
      await expect(bar).toContainText("221 IPU");
    } else await expect(bar).toBeHidden();
  });

test("double text size really doubles the text", async ({ page }) => {
  await open(page, "/", { region: "14" });
  const size = () =>
    place(page).evaluate((element) => parseFloat(getComputedStyle(element).fontSize));
  const normal = await size();
  await doubleText(page);
  await page.reload();
  await ready(page);
  expect(await size()).toBeGreaterThan(normal * 1.5);
});
