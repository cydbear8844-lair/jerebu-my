import {
  doubleText,
  expect,
  listRow,
  mapCanvas,
  mapName,
  mapNames,
  mapReady,
  openMap,
  ready,
  regionPanel,
  sidewaysScroll,
  store,
  test,
  type Page,
} from "./helpers";

const overlap = (a: Box, b: Box) =>
  a.x < b.x + b.width && a.x + a.width > b.x && a.y < b.y + b.height && a.y + a.height > b.y;
type Box = { x: number; y: number; width: number; height: number };
const stations = (page: Page) =>
  page.getByTestId("map-shell").getByRole("button", { name: /^Demo station \/ / });

for (const [width, height] of [
  [1440, 900],
  [390, 844],
]) {
  test(`a region opened from the map is framed like its own address at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    // Where Sabah's two stations are on screen stands in for the view of the map.
    const places = async () => {
      await expect(stations(page)).toHaveCount(2);
      const boxes = await Promise.all([0, 1].map((i) => stations(page).nth(i).boundingBox()));
      return boxes.flatMap((box) => [Math.round(box!.x), Math.round(box!.y)]);
    };
    await openMap(page, "/map#region=sabah");
    await expect(regionPanel(page)).toBeVisible();
    const direct = await places();
    await page.goto("about:blank");
    await openMap(page);
    await mapName(page, "Sabah").click();
    await expect(page).toHaveURL("/map#region=sabah");
    await mapReady(page);
    await expect
      .poll(async () => Math.max(...(await places()).map((at, i) => Math.abs(at - direct[i]))))
      .toBeLessThanOrEqual(1);
  });
}

for (const [width, height] of [
  [1440, 900],
  [390, 844],
])
  test(`two stations at one place are moved apart before a press opens one at ${width}`, async ({
    page,
  }) => {
    await page.setViewportSize({ width, height });
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openMap(page, "/map#region=selangor");
    const mark = (letter: string) =>
      page.getByRole("button", { name: `Demo station / Selangor ${letter}`, exact: true });
    // With the mouse, because a click on an element waits until nothing else covers it.
    const press = async (letter: string) => {
      const box = (await mark(letter).boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, box.y + box.height / 2);
    };
    const entries = await page.evaluate(() => history.length);
    await press("A");
    await mapReady(page);
    await expect(page).toHaveURL("/map#region=selangor");
    await expect(regionPanel(page)).toBeVisible();
    expect(await page.evaluate(() => history.length)).toBe(entries);

    const inTheFreePart = async () => {
      const marks = (await Promise.all(["A", "B"].map((letter) => mark(letter).boundingBox()))).map(
        (box) => box!,
      );
      expect(overlap(marks[0], marks[1]), "one mark over the other").toBe(false);
      const stage = (await page.getByTestId("map-stage").boundingBox())!;
      const others = page
        .locator("[data-testid=map-stage] :is(button, select):visible")
        .or(page.getByRole("navigation", { name: "Main navigation" }))
        .or(regionPanel(page))
        .or(page.locator(".map-credit"));
      for (const box of marks) {
        expect(box.x).toBeGreaterThan(stage.x);
        expect(box.x + box.width).toBeLessThan(stage.x + stage.width);
        expect(box.y).toBeGreaterThan(stage.y);
        for (const other of await others.all()) {
          const name = (await other.getAttribute("aria-label")) ?? (await other.innerText());
          if (/^Demo station/.test(name)) continue;
          expect(overlap(box, (await other.boundingBox())!), `a mark and ${name}`).toBe(false);
        }
      }
    };
    await inTheFreePart();
    if (width < height) {
      await page.setViewportSize({ width: height, height: width });
      await mapReady(page);
      await inTheFreePart();
      await page.setViewportSize({ width, height });
      await mapReady(page);
      await inTheFreePart();
    }
    await press("A");
    await expect(page).toHaveURL("/station/demo-selangor-a");
  });

for (const [width, height] of [
  [1440, 900],
  [390, 844],
])
  for (const reducedMotion of ["no-preference", "reduce"] as const)
    test(`a press on a mark never opens the region below it at ${width} with ${reducedMotion} motion`, async ({
      page,
    }) => {
      await page.setViewportSize({ width, height });
      await page.emulateMedia({ reducedMotion });
      await openMap(page, "/map#region=putrajaya");
      const mark = (letter: string) =>
        page.getByRole("button", { name: `Demo station / Putrajaya ${letter}`, exact: true });
      const middle = async (letter: string) => {
        const box = (await mark(letter).boundingBox())!;
        return { x: box.x + box.width / 2, y: box.y + box.height / 2 };
      };
      const gap = async () => {
        const [a, b] = [await middle("A"), await middle("B")];
        return Math.hypot(a.x - b.x, a.y - b.y);
      };
      // The map is ready a moment before its regions are drawn, and until then they take no press.
      const drawn = async () => {
        const { x, y } = await middle("B");
        await expect(async () => {
          await page.mouse.move(x + 31, y + 23);
          await page.mouse.move(x + 30, y + 22);
          await expect(page.locator(".maplibregl-canvas").first()).toHaveCSS("cursor", "pointer", {
            timeout: 250,
          });
        }).toPass();
      };
      const press = async (right: number, below: number) => {
        await drawn();
        const { x, y } = await middle("B");
        await page.mouse.click(x + right, y + below);
      };

      // Beside the mark, on this side of it, lies Selangor.
      await press(30, 22);
      await expect(page).toHaveURL("/map#region=selangor");
      await page.goto("about:blank");
      await openMap(page, "/map#region=putrajaya");

      // Still on the mark, and over Selangor too.
      const entries = await page.evaluate(() => history.length);
      expect(await gap()).toBeLessThan(44);
      await press(19, 14);
      await expect.poll(gap).toBeGreaterThan(44);
      await mapReady(page);
      await expect(page).toHaveURL("/map#region=putrajaya");
      await expect(regionPanel(page)).toContainText("Putrajaya");
      expect(await page.evaluate(() => history.length)).toBe(entries);

      await mark("A").focus();
      await page.keyboard.press("Enter");
      await expect(page).toHaveURL("/station/demo-putrajaya-a");
      await page.goBack();
      await expect(page).toHaveURL("/map#region=putrajaya");
    });

test("the map can be moved by a mark, which then opens nothing", async ({ page }) => {
  await openMap(page, "/map#region=putrajaya");
  const places = () =>
    Promise.all([0, 1].map(async (i) => (await stations(page).nth(i).boundingBox())!));
  const before = await places();
  const from = { x: before[1].x + before[1].width / 2, y: before[1].y + before[1].height / 2 };
  await page.mouse.move(from.x, from.y);
  await page.mouse.down();
  await page.mouse.move(from.x - 120, from.y + 60, { steps: 8 });
  // Held still, so that the map does not glide on.
  await page.waitForTimeout(400);
  await page.mouse.up();
  await mapReady(page);
  const after = await places();
  for (const i of [0, 1]) {
    expect(Math.abs(after[i].x - before[i].x + 120)).toBeLessThanOrEqual(6);
    expect(Math.abs(after[i].y - before[i].y - 60)).toBeLessThanOrEqual(6);
  }
  await expect(page).toHaveURL("/map#region=putrajaya");
  await expect(regionPanel(page)).toContainText("Putrajaya");
});

test("a region name does not cover its stations", async ({ page }) => {
  for (const [slug, name] of [
    ["sabah", "Sabah"],
    ["johor", "Johor"],
    ["perlis", "Perlis"],
  ]) {
    await page.goto("about:blank");
    await openMap(page, `/map#region=${slug}`);
    await expect(mapName(page, name)).toBeVisible();
    await expect(stations(page)).toHaveCount(2);
    for (const marker of await stations(page).all())
      expect(
        overlap((await mapName(page, name).boundingBox())!, (await marker.boundingBox())!),
        name,
      ).toBe(false);
  }
});

test("the worst readings stay visible on a phone", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await openMap(page);
  for (const [name, value] of [
    ["Putrajaya", "314"],
    ["Kuala Lumpur", "221"],
  ]) {
    await expect(mapName(page, name)).toContainText(value);
    // The browser counts in fractions, so that a whole plate can come out just under 1.
    await expect(mapName(page, name)).toBeInViewport({ ratio: 0.999 });
  }
});

/** The names that lie over the line from another region to its own name. */
async function coveredLines(page: Page) {
  const map = (await mapCanvas(page).boundingBox())!;
  const labels = await mapNames(page).evaluateAll((elements) =>
    elements.map((element) => {
      const { left, right, top, bottom } = element.getBoundingClientRect();
      return { id: element.getAttribute("data-label-id"), left, right, top, bottom };
    }),
  );
  const lines = await page.getByTestId("map-leader").evaluateAll((elements) =>
    elements
      .filter((line) => getComputedStyle(line).visibility === "visible")
      .map((line) => ({
        id: line.getAttribute("data-leader-id"),
        x1: Number(line.getAttribute("x1")),
        y1: Number(line.getAttribute("y1")),
        x2: Number(line.getAttribute("x2")),
        y2: Number(line.getAttribute("y2")),
      })),
  );
  expect(lines.length).toBeGreaterThan(0);
  return lines.flatMap((line) =>
    labels
      .filter(({ id }) => id !== line.id)
      .filter((box) =>
        // Short of the far end, which touches the line's own name.
        Array.from({ length: 40 }, (_, step) => step / 40).some((part) => {
          const x = map.x + line.x1 + (line.x2 - line.x1) * part;
          const y = map.y + line.y1 + (line.y2 - line.y1) * part;
          return x > box.left && x < box.right && y > box.top && y < box.bottom;
        }),
      )
      .map(({ id }) => `${id} covers the line to ${line.id}`),
  );
}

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
    for (const theme of ["light", "dark"] as const) {
      await openMap(page, "/map", { theme });
      await expect(page.locator("html")).toHaveAttribute("data-theme", theme);
      await expect(mapNames(page)).toHaveCount(16);
      expect(await coveredLines(page)).toEqual([]);
      expect(await sidewaysScroll(page)).toBeLessThanOrEqual(0);
    }
  });

const TERRITORIES = ["kuala-lumpur", "putrajaya", "labuan"];
const BORNEO = /^(Sabah|Sarawak|Labuan)/;
const peninsula = (page: Page) => mapNames(page).filter({ hasNotText: BORNEO });

/** Small and large phones, short and tall, and one desktop. */
const SIZES = [
  [320, 568],
  [320, 700],
  [320, 844],
  [344, 740],
  [344, 882],
  [360, 640],
  [360, 740],
  [360, 780],
  [375, 667],
  [375, 812],
  [390, 844],
  [393, 852],
  [412, 732],
  [412, 780],
  [412, 915],
  [430, 932],
  [480, 844],
  [1440, 900],
];
const WORDS = {
  en: { group: "Regions on the map", none: "No data", whole: "All Malaysia" },
  bm: { group: "Wilayah pada peta", none: "Tiada data", whole: "Seluruh Malaysia" },
};

for (const language of ["en", "bm"] as const)
  for (const without of ["", " with no reading in the territories", " with no reading at all"])
    test(`the peninsula view names its 13 regions from 320 to 480 and at 1440 in ${language}${without}`, async ({
      page,
    }) => {
      test.setTimeout(90_000);
      const words = WORDS[language];
      await page.emulateMedia({ reducedMotion: "reduce" });
      if (without)
        await page.route("**/api/overview?at=*", async (route) => {
          const answer = await (await route.fetch()).json();
          for (const summary of answer.summaries)
            if (without.endsWith("at all") || TERRITORIES.includes(summary.regionId))
              summary.value = null;
          await route.fulfill({ json: answer });
        });
      await openMap(page, "/map", { language });
      const names = page.getByRole("group", { name: words.group }).getByRole("button");
      if (without) {
        await page.getByRole("slider", { name: /^(Observation time|Masa pemerhatian)$/ }).focus();
        await page.keyboard.press("ArrowLeft");
        await expect(names.filter({ hasText: words.none })).not.toHaveCount(0);
      }
      const stage = page.getByTestId("map-stage");
      const sabah = names.filter({ hasText: /^Sabah/ });
      for (const [width, height] of SIZES) {
        await page.setViewportSize({ width, height });
        await page.getByRole("button", { name: words.whole, exact: true }).click();
        await expect(sabah).toHaveCount(1);
        await page
          .getByRole("button", { name: /^(Peninsular Malaysia|Semenanjung Malaysia)$/ })
          .click();
        // The whole country shows the same 13, so wait until it has gone.
        await expect(sabah).toHaveCount(0);
        await mapReady(page);
        const at = `${width}x${height}`;
        await expect(names.filter({ hasNotText: BORNEO }), at).toHaveCount(13);
        // A territory shows its reading, or that it has none.
        for (const territory of ["Kuala Lumpur", "Putrajaya"])
          await expect(names.filter({ hasText: territory }), at).toHaveText(
            new RegExp(`^${territory}${without ? words.none : "\\d+"}$`),
          );
        const boxes = (elements: (HTMLElement | SVGElement)[]) =>
          elements.map((element) => {
            const { x, y, width, height } = element.getBoundingClientRect();
            const sizes = [element, ...element.querySelectorAll("small")]
              .filter((part) => part.checkVisibility())
              .map((part) => parseFloat(getComputedStyle(part).fontSize));
            return { name: element.textContent, x, y, width, height, text: Math.min(...sizes) };
          });
        const shown = await names.evaluateAll(boxes);
        const tools = (
          await Promise.all(
            [stage.getByRole("combobox"), stage.getByRole("button")].map((found) =>
              found.evaluateAll(boxes),
            ),
          )
        )
          .flat()
          .filter(({ name }) => !shown.some((label) => label.name === name));
        expect(tools.length, at).toBeGreaterThan(6);
        expect(Math.min(...shown.map(({ text }) => text)), at).toBeGreaterThanOrEqual(13);
        expect(
          shown.flatMap((label, index) =>
            [...shown.slice(index + 1), ...tools]
              .filter((other) => overlap(label, other))
              .map((other) => `${label.name} / ${other.name}`),
          ),
          at,
        ).toEqual([]);
      }
    });

const PHONES = SIZES.filter(([width]) => width <= 480);
const VIEWS = {
  whole: /^(All Malaysia|Seluruh Malaysia)$/,
  peninsula: /^(Peninsular Malaysia|Semenanjung Malaysia)$/,
  borneo: /^Sabah & Sarawak$/,
};
const showView = async (page: Page, view: keyof typeof VIEWS) => {
  await page.getByRole("button", { name: VIEWS[view] }).click();
  await mapReady(page);
};
const closer = async (page: Page) => {
  await page.getByRole("button", { name: /^(Zoom in|Zum masuk)$/ }).click();
  await mapReady(page);
};

for (const language of ["en", "bm"] as const)
  test(`one press closer than the peninsula view every state in view shows its value in ${language}`, async ({
    page,
  }) => {
    test.setTimeout(90_000);
    const words = WORDS[language];
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openMap(page, "/map", { language });
    const names = page.getByRole("group", { name: words.group }).getByRole("button");
    const read = () =>
      names.evaluateAll((elements) =>
        elements.map((element) => (element as HTMLElement).innerText.replace(/\s+/g, " ")),
      );
    const value = new RegExp(` (\\d+|${words.none})$`);
    for (const [width, height] of PHONES) {
      await page.setViewportSize({ width, height });
      await showView(page, "peninsula");
      await closer(page);
      const shown = await read();
      expect(shown.length, `${width}x${height}`).toBeGreaterThan(4);
      expect(
        shown.filter((text) => !value.test(text)),
        `${width}x${height}`,
      ).toEqual([]);
    }
  });

/**
 * Finds by the hits themselves how far a press reaches around each name, and whom it would open.
 * `slack` is how many pixels nearer another name may be.
 */
const pressAreas = (page: Page, group: string, slack: number) =>
  page.getByRole("group", { name: group }).evaluate((layer, slack) => {
    const stage = layer.closest<HTMLElement>("[data-testid=map-stage]")!;
    stage.scrollIntoView({ block: "start", behavior: "instant" });
    const names = [...layer.querySelectorAll("button")].filter((name) =>
      name.checkVisibility({ visibilityProperty: true }),
    );
    const tools = [...stage.querySelectorAll("button, select")]
      .filter((tool) => !layer.contains(tool) && tool.checkVisibility())
      .map((tool) => tool.getBoundingClientRect());
    const boxes = names.map((name) => name.getBoundingClientRect());
    const away = (box: DOMRect, x: number, y: number) =>
      Math.hypot(
        Math.max(box.left - x, 0, x - box.right),
        Math.max(box.top - y, 0, y - box.bottom),
      );
    const hit = (x: number, y: number) => document.elementFromPoint(x, y)?.closest("button");
    const wrong: string[] = [];
    const areas = names.map((name, index) => {
      const box = boxes[index];
      const reach = (x: number, step: number) => {
        let y = Math.round((box.top + box.bottom) / 2) + 0.5;
        while (hit(x, y + step) === name) y += step;
        return y;
      };
      const heights = [box.left + 2, (box.left + box.right) / 2, box.right - 2].map(
        (x) => reach(x, 1) - reach(x, -1) + 1,
      );
      // A press takes a whole pixel, so what counts is how far the middle of that pixel is.
      for (let x = Math.floor(box.left) - 19.5; x < box.right + 20; x += 2)
        for (let y = Math.floor(box.top) - 19.5; y < box.bottom + 20; y++) {
          if (hit(x - 0.5, y - 0.5) !== name) continue;
          const nearer = boxes.findIndex(
            (other) => away(other, x, y) < away(box, x, y) - 0.01 - slack,
          );
          if (nearer >= 0) wrong.push(`${name.innerText} instead of ${names[nearer].innerText}`);
          if (tools.some((tool) => away(tool, x, y) === 0))
            wrong.push(`${name.innerText} on a tool`);
        }
      const free = [...boxes.filter((other) => other !== box), ...tools].every(
        (other) =>
          Math.max(other.left - box.right, box.left - other.right) > 18 ||
          Math.max(other.top - box.bottom, box.top - other.bottom) > 18,
      );
      const own = parseFloat(getComputedStyle(name, "::after").height);
      return { name: name.innerText, height: Math.min(...heights), own, free };
    });
    return { areas, wrong: [...new Set(wrong)] };
  }, slack);

for (const language of ["en", "bm"] as const)
  test(`every name on a phone can be pressed on at least 24 px, and never for a farther one, in ${language}`, async ({
    page,
    browserName,
  }) => {
    // Only Chromium gives a row of pixels to the area that its middle lies in. Firefox and Safari
    // round otherwise, so there a name can lose one row to a neighbour that is a little farther
    // away. The area that the site itself gives a name is checked in all three without this.
    const [row, farther] = browserName === "chromium" ? [0, 0] : [1, 2.5];
    test.setTimeout(120_000);
    await page.emulateMedia({ reducedMotion: "reduce" });
    await openMap(page, "/map", { language });
    let free = 0;
    for (const [width, height] of [
      [320, 568],
      [360, 640],
      [390, 844],
      [430, 932],
    ]) {
      await page.setViewportSize({ width, height });
      for (const view of ["whole", "peninsula", "borneo"] as const)
        for (const presses of [0, 1]) {
          await showView(page, view);
          if (presses) await closer(page);
          const at = `${view} + ${presses} at ${width}x${height}`;
          const { areas, wrong } = await pressAreas(page, WORDS[language].group, farther);
          expect(areas.length, at).toBeGreaterThan(0);
          expect(
            areas.filter((area) => area.own < 24 || area.height < 24 - row),
            at,
          ).toEqual([]);
          expect(wrong, at).toEqual([]);
          // With nothing beside it a name reaches as far as it did with its value.
          for (const area of areas.filter((area) => area.free)) {
            free++;
            expect(area.height, `${area.name} in ${at}`).toBeGreaterThanOrEqual(32 - row);
          }
        }
    }
    expect(free).toBeGreaterThan(20);
  });

test("a press just beside the letters opens that region, and between two names the nearer one", async ({
  page,
}) => {
  test.setTimeout(90_000);
  await page.emulateMedia({ reducedMotion: "reduce" });
  for (const [width, height] of [
    [320, 568],
    [390, 844],
  ]) {
    await page.setViewportSize({ width, height });
    const press = async (name: string, below: boolean) => {
      await openMap(page);
      await showView(page, "peninsula");
      await page
        .getByTestId("map-stage")
        .evaluate((stage) => stage.scrollIntoView({ block: "start", behavior: "instant" }));
      const box = (await mapName(page, name).boundingBox())!;
      await page.mouse.click(box.x + box.width / 2, below ? box.y + box.height + 2 : box.y - 2);
      await expect(regionPanel(page).getByRole("heading", { name, exact: true })).toBeVisible();
      return box;
    };
    // These two are the closest neighbours along the west coast.
    const upper = await press("Negeri Sembilan", true);
    const lower = await press("Melaka", false);
    const gap = lower.y - upper.y - upper.height;
    expect(gap).toBeGreaterThan(4);
    expect(gap).toBeLessThan(10);
    await press("Terengganu", true);
  }
});

test("pointing at a region outside the view hides no name", async ({ page }) => {
  await page.setViewportSize({ width: 1680, height: 1050 });
  await openMap(page);
  const edge = (name: string) =>
    mapName(page, name).evaluate((element) => getComputedStyle(element).borderColor);
  const plain = await edge("Sarawak");
  expect(await edge("Sabah")).toBe(plain);
  await (await listRow(page, "Sabah")).hover();
  await expect.poll(() => edge("Sabah"), "pointing at the row marks the name").not.toBe(plain);
  expect(await edge("Sarawak")).toBe(plain);
  await page.getByRole("button", { name: "Peninsular Malaysia", exact: true }).click();
  await expect(mapName(page, "Sabah")).toHaveCount(0);
  await mapReady(page);
  await expect(peninsula(page)).toHaveCount(13);
  const places = () =>
    peninsula(page).evaluateAll((names) =>
      names.map((name) => [name.textContent, name.getBoundingClientRect().x]),
    );
  const before = await places();
  await (await listRow(page, "Sabah")).hover();
  // Two frames, in which the map would place the names again.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  expect(await places()).toEqual(before);
});

test("the open list leaves all 16 names in sight on a wide map", async ({ page }) => {
  for (const width of [1024, 1440]) {
    await page.setViewportSize({ width, height: 900 });
    await openMap(page);
    await listRow(page, "Sabah");
    const list = (await page.getByTestId("list-panel").boundingBox())!;
    await expect(mapNames(page)).toHaveCount(16);
    for (const name of await mapNames(page).all())
      expect(
        overlap((await name.boundingBox())!, list),
        `${await name.textContent()} at ${width}`,
      ).toBe(false);
  }
});

test("the names on the map end in the same places when their font comes late", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 768 });
  await store(page, { language: "bm" });
  await doubleText(page);
  const names = page.getByRole("group", { name: "Wilayah pada peta" }).getByRole("button");
  const places = () =>
    names.evaluateAll((elements) =>
      elements.map((element) => {
        const { x, y } = element.getBoundingClientRect();
        return `${element.textContent} ${Math.round(x)} ${Math.round(y)}`;
      }),
    );
  await page.goto("/map");
  await ready(page);
  await mapReady(page);
  await expect(names).not.toHaveCount(0);
  // Another size and back makes the map place its names again, now with the font there.
  await page.setViewportSize({ width: 1100, height: 768 });
  await mapReady(page);
  await page.setViewportSize({ width: 1024, height: 768 });
  await mapReady(page);
  const settled = async () => {
    const seen = await places();
    await page.evaluate(
      () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
    );
    return JSON.stringify(seen) === JSON.stringify(await places());
  };
  await expect.poll(settled).toBe(true);
  const expected = await places();

  let release!: () => void;
  const released = new Promise<void>((resolve) => {
    release = resolve;
  });
  // Only the font of the names. The font of the buttons changes the tools on the map, and with that
  // the map places its names again by chance.
  await page.route("**/barlow-latin-600-*.woff2", async (route) => {
    await released;
    await route.continue();
  });
  await page.goto("/map", { waitUntil: "commit" });
  await mapReady(page);
  await expect(names).not.toHaveCount(0);
  expect(await places(), "with the stand-in font").not.toEqual(expected);
  release();
  await ready(page);
  await expect.poll(places).toEqual(expected);
});
