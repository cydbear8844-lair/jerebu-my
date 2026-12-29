import {
  expect,
  LATEST,
  listRow,
  mapCanvas,
  mapPage,
  mapReady,
  nearMe,
  nearMeCard,
  nearMeStation,
  open,
  openMap,
  openRegion,
  ready,
  regionPanel,
  sidewaysScroll,
  test,
  type Page,
} from "./helpers";
import os from "node:os";

test.use({ video: "retain-on-failure" });
let events: { kind: string; message: string }[] = [];

test.beforeEach(async ({ page, browser, browserName }, testInfo) => {
  events = [];
  page.on("pageerror", (error) => events.push({ kind: "pageerror", message: error.message }));
  page.on("console", (message) => {
    if (message.type() === "error") events.push({ kind: "console", message: message.text() });
  });
  page.on("requestfailed", (request) =>
    events.push({
      kind: "requestfailed",
      message: `${new URL(request.url()).pathname}: ${request.failure()?.errorText}`,
    }),
  );
  await testInfo.attach("environment", {
    body: JSON.stringify(
      {
        date: new Date().toISOString(),
        os: `${os.platform()} ${os.release()} ${os.arch()}`,
        engine: browserName,
        version: browser.version(),
        channel: testInfo.project.use.channel ?? "bundled engine",
        project: testInfo.project.name,
        viewport: page.viewportSize(),
        emulation: {
          isMobile: testInfo.project.use.isMobile ?? false,
          hasTouch: testInfo.project.use.hasTouch ?? false,
          deviceScaleFactor: testInfo.project.use.deviceScaleFactor ?? 1,
        },
        motion: testInfo.project.use.reducedMotion ?? "no-preference",
        dataMode: "demo",
        physicalDevice: false,
      },
      null,
      2,
    ),
    contentType: "application/json",
  });
  await page.addInitScript(() => {
    const contexts: WebGLRenderingContext[] = [];
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof original>
    ) {
      const result = original.apply(this, args);
      if ((args[0] === "webgl" || args[0] === "webgl2") && result)
        contexts.push(result as WebGLRenderingContext);
      return result;
    } as typeof original;
    Object.assign(window, { matrixContexts: contexts });
  });
});

test.afterEach(async ({}, testInfo) => {
  await testInfo.attach("browser-events", {
    body: JSON.stringify(events, null, 2),
    contentType: "application/json",
  });
});

/** From the map to a region's own page by keyboard, the way that every browser and phone has. */
async function visitRegion(page: Page, name: string) {
  await openRegion(page, name);
  await expect(regionPanel(page).getByRole("heading", { name, exact: true })).toBeFocused();
  await page.getByRole("link", { name: `See details of ${name}`, exact: true }).press("Enter");
  await expect(page).toHaveURL(`/region/${name.toLowerCase()}`);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText(name);
}

test("real WebGL, native geolocation grant, finite motion and region keyboard navigation", async ({
  page,
  context,
}, testInfo) => {
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 3, longitude: 101.5, accuracy: 25 });
  const errors: string[] = [];
  page.on("pageerror", (error) => errors.push(error.message));
  await openMap(page);
  await expect(page.getByText("Demo: simulated readings")).toBeVisible();
  const webgl = await page.evaluate(() => {
    const contexts = (window as unknown as { matrixContexts: WebGLRenderingContext[] })
      .matrixContexts;
    return contexts.map((gl) => ({
      renderer: gl.getParameter(gl.RENDERER),
      version: gl.getParameter(gl.VERSION),
      lost: gl.isContextLost(),
      width: gl.drawingBufferWidth,
      height: gl.drawingBufferHeight,
    }));
  });
  expect(webgl.length).toBeGreaterThan(0);
  expect(webgl.every((gl) => !gl.lost && gl.width > 0 && gl.height > 0)).toBe(true);
  await testInfo.attach("actual-webgl", {
    body: JSON.stringify(webgl, null, 2),
    contentType: "application/json",
  });
  expect(await page.evaluate(() => window.isSecureContext)).toBe(true);
  await nearMe(page);
  await expect(nearMeStation(page)).toBeVisible();
  const ring = page.getByTestId("near-me-ring");
  if (testInfo.project.use.reducedMotion === "reduce") {
    expect(await page.evaluate(() => matchMedia("(prefers-reduced-motion: reduce)").matches)).toBe(
      true,
    );
    expect(await ring.evaluate((element) => getComputedStyle(element).animationName)).toBe("none");
  }
  await expect
    .poll(() =>
      ring.evaluate(
        (element) =>
          element.getAnimations().filter((animation) => animation.playState === "running").length,
      ),
    )
    .toBe(0);
  await mapReady(page);
  await page.getByRole("button", { name: "Dismiss location result" }).click();
  await openRegion(page, "Putrajaya");
  await expect(mapCanvas(page)).toHaveCount(1);
  await page.getByRole("link", { name: "See details of Putrajaya", exact: true }).press("Enter");
  await expect(page).toHaveURL("/region/putrajaya");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Putrajaya");
  // WebKit reports a request that a reload cancels as an error of the page.
  await page.waitForLoadState("networkidle");
  await page.reload();
  await ready(page);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Putrajaya");
  expect(errors).toEqual([]);
});

test("touch-capable replay controls, pause, latest, panel focus and viewport rotation", async ({
  page,
  isMobile,
}) => {
  await openMap(page);
  const slider = page.getByRole("slider", { name: "Observation time" });
  const latest = await slider.inputValue();
  if (isMobile) {
    await slider.scrollIntoViewIfNeeded();
    const bounds = await slider.boundingBox();
    expect(bounds).not.toBeNull();
    await page.touchscreen.tap(bounds!.x + bounds!.width * 0.4, bounds!.y + bounds!.height / 2);
    await expect(slider).not.toHaveValue(latest);
  }
  await slider.press("ArrowLeft");
  await expect(mapPage(page)).not.toHaveAttribute("data-snapshot-at", LATEST);
  await page.getByRole("combobox", { name: "Playback speed" }).selectOption("0.5");
  await page.getByRole("button", { name: "Play hourly observations" }).click();
  await page.getByRole("button", { name: "Pause playback" }).click();
  await expect(page.getByRole("button", { name: "Play hourly observations" })).toBeVisible();
  await page.getByRole("button", { name: "Latest available", exact: true }).click();
  await expect(slider).toHaveValue(latest);
  if (isMobile) {
    const list = page.getByRole("button", { name: "List", exact: true });
    await list.tap();
    await expect(page.getByTestId("list-panel")).toBeVisible();
    await (await listRow(page, "Labuan")).press("Enter");
    await expect(regionPanel(page)).toBeVisible();
    await expect(page.getByRole("heading", { name: "Labuan", exact: true })).toBeFocused();
    await page.keyboard.press("Escape");
    await expect(regionPanel(page)).toHaveCount(0);
    // The row went with the list, so the focus returns to the button that opens it.
    await expect(list).toBeFocused();
  }
  for (const viewport of [
    { width: 844, height: 390 },
    { width: 1024, height: 768 },
    { width: 390, height: 844 },
  ]) {
    await page.setViewportSize(viewport);
    await expect.poll(() => sidewaysScroll(page)).toBeLessThanOrEqual(0);
  }
});

test("WebGL context failure keeps accessible list navigation", async ({ page }) => {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof original>
    ) {
      if (String(args[0]).includes("webgl")) return null;
      return original.apply(this, args);
    } as typeof original;
  });
  await open(page, "/map");
  await expect(page.getByTestId("map-status")).toHaveText(
    "The map isn't available here. Choose a region from the list.",
  );
  await expect(page.getByTestId("list-panel").getByRole("listitem")).toHaveCount(16);
  await (await listRow(page, "Labuan")).press("Enter");
  await expect(page.getByRole("heading", { level: 2, name: "Labuan" })).toBeFocused();
  await page.getByRole("link", { name: "See details of Labuan", exact: true }).press("Enter");
  await expect(page).toHaveURL("/region/labuan");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Labuan");
});

test("offline replay keeps last committed snapshot and permits retry", async ({
  page,
  context,
}) => {
  await openMap(page);
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", LATEST);
  await context.setOffline(true);
  await page.getByRole("slider", { name: "Observation time" }).press("ArrowLeft");
  await expect(
    page
      .getByRole("region", { name: "Observation timeline" })
      .getByRole("status")
      .filter({ hasText: /previous snapshot remains displayed/i }),
  ).toBeVisible();
  await expect(mapPage(page)).toHaveAttribute("data-snapshot-at", LATEST);
  await context.setOffline(false);
  await page.getByRole("slider", { name: "Observation time" }).press("ArrowLeft");
  await expect(mapPage(page)).not.toHaveAttribute("data-snapshot-at", LATEST);
});

test("native permission denial followed by granted retry", async ({
  page,
  context,
  browserName,
}, testInfo) => {
  await context.grantPermissions([]);
  await openMap(page);
  const permission = await page.evaluate(async () => ({
    secure: isSecureContext,
    state: (await navigator.permissions.query({ name: "geolocation" })).state,
  }));
  await testInfo.attach("native-permission", {
    body: JSON.stringify(permission),
    contentType: "application/json",
  });
  expect(permission.secure).toBe(true);
  expect(permission.state).toBe(browserName === "webkit" ? "prompt" : "denied");
  await page.getByRole("button", { name: "Near me", exact: true }).click();
  await expect(nearMeCard(page)).toContainText("permission denied");
  await context.grantPermissions(["geolocation"]);
  await context.setGeolocation({ latitude: 3, longitude: 101.5, accuracy: 25 });
  if (browserName === "webkit") {
    await testInfo.attach("webkit-permission-reload", {
      body: "WebKit retains native denial on the current page after the automation grant changes. Reload before retry; no geolocation callback is mocked.",
      contentType: "text/plain",
    });
    await page.reload();
    await ready(page);
    await mapReady(page);
  }
  await nearMe(page);
  await expect(nearMeStation(page)).toBeVisible();
});

test("map navigation keeps window listeners, markers and canvases bounded", async ({
  page,
}, testInfo) => {
  await page.addInitScript(() => {
    const listeners = new Map<string, Set<EventListenerOrEventListenerObject>>();
    const add = window.addEventListener.bind(window);
    const remove = window.removeEventListener.bind(window);
    window.addEventListener = ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | AddEventListenerOptions,
    ) => {
      const key = `${type}:${typeof options === "boolean" ? options : Boolean(options?.capture)}`;
      if (!listeners.has(key)) listeners.set(key, new Set());
      listeners.get(key)!.add(listener);
      add(type, listener, options);
    }) as typeof window.addEventListener;
    window.removeEventListener = ((
      type: string,
      listener: EventListenerOrEventListenerObject,
      options?: boolean | EventListenerOptions,
    ) => {
      const key = `${type}:${typeof options === "boolean" ? options : Boolean(options?.capture)}`;
      listeners.get(key)?.delete(listener);
      remove(type, listener, options);
    }) as typeof window.removeEventListener;
    Object.assign(window, {
      matrixListenerCounts: () =>
        Object.fromEntries([...listeners].map(([key, value]) => [key, value.size])),
    });
  });
  await openMap(page);
  const samples: { listeners: Record<string, number>; elements: number; canvases: number }[] = [];
  const listeners = () =>
    page.evaluate(() =>
      (
        window as unknown as { matrixListenerCounts: () => Record<string, number> }
      ).matrixListenerCounts(),
    );
  for (const name of ["Selangor", "Sabah", "Labuan", "Putrajaya"]) {
    await openRegion(page, name);
    await page.goBack();
    await expect(page).toHaveURL("/map");
    await expect(regionPanel(page)).toHaveCount(0);
    await mapReady(page);
    await page.getByRole("button", { name: "Near me", exact: true }).focus();
    await page.getByRole("heading", { level: 1 }).hover();
    if (samples.length > 0) await expect.poll(listeners).toEqual(samples[0].listeners);
    samples.push({
      listeners: await listeners(),
      // Everything on the map, with its markers.
      elements: await page.evaluate(
        () => document.querySelectorAll('[data-testid="map-shell"] *').length,
      ),
      canvases: await mapCanvas(page).count(),
    });
  }
  await testInfo.attach("lifecycle-counts", {
    body: JSON.stringify(samples, null, 2),
    contentType: "application/json",
  });
  for (const sample of samples) {
    expect(sample.canvases).toBe(1);
    expect(sample.elements).toBe(samples[0].elements);
    expect(sample.listeners).toEqual(samples[0].listeners);
  }
  await visitRegion(page, "Sabah");
  await page.goBack();
  await expect(regionPanel(page)).toBeVisible();
  await expect(mapCanvas(page)).toHaveCount(1);
});
