import {
  expect,
  test as base,
  type BrowserContext,
  type Locator,
  type Page,
} from "@playwright/test";

export { expect };
export type { Locator, Page };

/**
 * Stops every request that would leave this computer and records it. The wind of the live site is
 * recorded too, because a demo server would pass that request on to the real service.
 */
export async function guard(context: BrowserContext, baseURL: string, demo = true) {
  const outside: string[] = [];
  const own = new URL(baseURL).origin;
  await context.route(
    (url) =>
      (url.protocol.startsWith("http") && url.origin !== own) ||
      (demo && url.pathname === "/api/wind" && url.searchParams.get("source") === "open-meteo"),
    async (route) => {
      outside.push(route.request().url());
      await route.abort();
    },
  );
  return outside;
}

/** Every page of a test is guarded, and the test fails when a page asked for an outside address. */
export const test = base.extend<{ demo: boolean; outsideRequests: string[] }>({
  demo: [true, { option: true }],
  outsideRequests: [
    async ({ context, baseURL, demo }, use) => {
      const outside = await guard(context, baseURL!, demo);
      await use(outside);
      expect(outside, "requests to outside addresses").toEqual([]);
    },
    { auto: true },
  ],
});

export type Stored = {
  language?: "en" | "bm";
  theme?: "auto" | "light" | "dark";
  /** A place as the site writes it, or any other text. */
  place?: { kind: string; regionId: string; stationId?: string } | string;
  saved?: string[] | string;
  /** The one pause for everything that moves by itself. */
  motion?: "paused" | "moving";
};

const text = (value: unknown) => (typeof value === "string" ? value : JSON.stringify(value));

/** Writes preferences as an earlier visit left them, from a page that runs none of the site's code. */
export async function store(page: Page, { language, theme, place, saved, motion }: Stored) {
  const entries = Object.entries({
    "jerebu-language": language,
    "jerebu-theme": theme,
    "jerebu-place": place && text(place),
    "jerebu-saved": saved && text(saved),
    "jerebu-motion": motion,
  }).filter((entry): entry is [string, string] => Boolean(entry[1]));
  if (!entries.length) return;
  await page.goto("/online.txt");
  await page.evaluate((items) => {
    for (const [key, value] of items) localStorage.setItem(key, value);
  }, entries);
}

/** The region that Cloudflare would report, as its ISO number. Only a demo server listens to it. */
export async function guessRegion(page: Page, code: string | null) {
  await page.setExtraHTTPHeaders(code === null ? {} : { "x-jerebu-test-region": code });
}

/** Doubles the size of all text, as a browser setting does, before the first paint. */
export async function doubleText(page: Page) {
  await page.addInitScript(() => {
    const sheet = new CSSStyleSheet();
    sheet.replaceSync("html { font-size: 200% !important }");
    document.adoptedStyleSheets = [sheet];
  });
}

/**
 * What an earlier visit to the map leaves: air quality alone, and its opening already seen unless
 * the test asks for it. Later choices of the test stay, and a page without storage has none of it.
 */
export async function seenBefore(page: Page, opening = false) {
  await page.addInitScript((unseen) => {
    try {
      localStorage["jerebu-wind"] ??= JSON.stringify({
        mode: "air",
        source: "demo",
        pattern: "varied",
        opacity: 0.8,
        shading: false,
        quality: "balanced",
      });
      if (!unseen) sessionStorage["jerebu-map-opening"] ??= "seen";
    } catch {
      // Storage is blocked, or this is not a page of the site.
    }
  }, opening);
}

/** Resolves once the readings are on the page and the page answers to presses. */
export async function ready(page: Page) {
  await expect(page.getByTestId("loading-place")).toHaveCount(0);
  // The server's copy of the page, hidden until React has put it in its place.
  await expect(page.locator('div[hidden][id^="S:"]')).toHaveCount(0);
  await expect(page.locator("html")).not.toHaveAttribute("data-place");
  await expect(page.getByRole("main")).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}

export async function open(
  page: Page,
  path: string,
  {
    region = null,
    fresh = false,
    opening = false,
    ...stored
  }: Stored & {
    region?: string | null;
    /** The first visit of all. */
    fresh?: boolean;
    /** The map has not been opened in this tab, and shows air quality alone. */
    opening?: boolean;
  } = {},
) {
  if (!fresh) await seenBefore(page, opening);
  await store(page, stored);
  await guessRegion(page, region);
  const response = await page.goto(path);
  await ready(page);
  return response;
}

/** The map has drawn its regions, ended its opening, stands still and has placed its names. */
export async function mapReady(page: Page) {
  const shell = page.getByTestId("map-shell");
  // The provider set has shorter waits, but its map draws no faster.
  await expect(shell).toHaveAttribute("data-map-loaded", "true", { timeout: 15000 });
  await expect(shell).toHaveAttribute("data-opening", "done", { timeout: 15000 });
  await expect(shell).toHaveAttribute("data-camera-state", "idle");
  // The names get their last places one frame after the camera stops.
  await page.evaluate(
    () => new Promise((done) => requestAnimationFrame(() => requestAnimationFrame(done))),
  );
  await expect(shell).toHaveAttribute("data-camera-state", "idle");
}

export async function openMap(page: Page, path = "/map", options: Parameters<typeof open>[2] = {}) {
  await open(page, path, options);
  await mapReady(page);
}

/** The map itself. The wind keeps a second canvas, which is not shown. */
export const mapCanvas = (page: Page) =>
  page.getByRole("region", { name: /^(Map of Malaysia's regions|Region map: )/ });

/** The names on the map that can be seen. All of them, or that of one region. */
export const mapNames = (page: Page) =>
  page.getByRole("group", { name: "Regions on the map" }).getByRole("button");
export const mapName = (page: Page, name: string) =>
  page
    .getByRole("group", { name: "Regions on the map" })
    .getByRole("button", { name: new RegExp(`^${name}(,|$)`) });

/** Keeps the picture of the map until a test reads it. The browser may empty it before that. */
export async function keepMapPicture(page: Page) {
  await page.addInitScript(() => {
    const original = HTMLCanvasElement.prototype.getContext;
    HTMLCanvasElement.prototype.getContext = function (
      this: HTMLCanvasElement,
      ...args: Parameters<typeof original>
    ) {
      if (String(args[0]).startsWith("webgl"))
        args[1] = { ...(args[1] as WebGLContextAttributes), preserveDrawingBuffer: true };
      return original.apply(this, args);
    } as typeof original;
  });
}

/** The colour that the map itself paints at a point of its box, as #rrggbb. Needs keepMapPicture. */
export const colourAt = (page: Page, x: number, y: number) =>
  mapCanvas(page).evaluate(
    (canvas: HTMLCanvasElement, at) => {
      const copy = document.createElement("canvas");
      copy.width = copy.height = 1;
      const context = copy.getContext("2d")!;
      const scale = canvas.width / canvas.clientWidth;
      context.drawImage(canvas, -Math.round(at[0] * scale), -Math.round(at[1] * scale));
      const [r, g, b] = context.getImageData(0, 0, 1, 1).data;
      return "#" + [r, g, b].map((part) => part.toString(16).padStart(2, "0")).join("");
    },
    [x, y],
  );

/** The middle of a region in the box of the map, which the line to its name starts from. */
export const middleOf = (page: Page, regionId: string) =>
  page
    .locator(`[data-testid="map-leader"][data-leader-id="${regionId}"]`)
    .evaluate((line) => ["x1", "y1"].map((name) => Number(line.getAttribute(name))));

/**
 * The colour of a region. The stations of the demo lie in its middle, so it is taken just below
 * them, which is inside every region that a test asks for: at 0 it is the colour of their dot.
 */
export async function paintedAt(page: Page, regionId: string, below = 5) {
  const [x, y] = await middleOf(page, regionId);
  return colourAt(page, x, y + below);
}

export async function loseContext(page: Page) {
  await mapCanvas(page).evaluate(async (canvas: HTMLCanvasElement) => {
    const gl = canvas.getContext("webgl2") ?? canvas.getContext("webgl");
    const extension = gl?.getExtension("WEBGL_lose_context");
    if (!extension) throw new Error("Real WebGL context-loss extension unavailable");
    Object.assign(window, { restoreReviewContext: () => extension.restoreContext() });
    await new Promise<void>((resolve) => {
      canvas.addEventListener("webglcontextlost", () => resolve(), { once: true });
      extension.loseContext();
    });
  });
}
export async function restoreContext(page: Page) {
  await mapCanvas(page).evaluate(async (canvas) => {
    await new Promise<void>((resolve) => {
      canvas.addEventListener(
        "webglcontextrestored",
        () => requestAnimationFrame(() => requestAnimationFrame(() => resolve())),
        { once: true },
      );
      (window as unknown as { restoreReviewContext: () => void }).restoreReviewContext();
    });
  });
}

export const regionPanel = (page: Page) => page.getByTestId("region-panel");

/** The row of a region in the list on the map, which it opens first if it is closed. */
export async function listRow(page: Page, name: string) {
  const list = page.getByTestId("list-panel");
  if (!(await list.isVisible()))
    await page.getByRole("button", { name: "List", exact: true }).click();
  return list.getByRole("button", { name: new RegExp(`^${name}\\b`) });
}

/** Opens a region from the list, by keyboard, and waits for its panel and the map. */
export async function openRegion(page: Page, name: string) {
  await (await listRow(page, name)).press("Enter");
  await expect(regionPanel(page).getByRole("heading", { name, exact: true })).toBeVisible();
  await expect(page.getByTestId("list-panel")).toHaveCount(0);
  await expect(page.getByTestId("map-shell")).toHaveAttribute("data-camera-state", "idle");
}

/** The latest hour of the demo readings. */
export const LATEST = "2026-09-21T04:00:00.000Z";
/** The hour that the map shows is on its main element. */
export const mapPage = (page: Page) => page.getByRole("main");
export const nearMeCard = (page: Page) => page.getByRole("region", { name: "Near me result" });
export const nearMeStation = (page: Page) => page.getByRole("img", { name: /^Nearest station: / });

/** Presses Near me and waits until the map stands still at the result. */
export async function nearMe(page: Page) {
  await page.getByRole("button", { name: "Near me", exact: true }).click();
  await expect(page.getByRole("button", { name: "Near me", exact: true })).toHaveAttribute(
    "data-location-phase",
    "settled",
  );
}

export type Frame = { theme: string | null; scheme: string; sky: string; text: string };

/**
 * Records what a visitor sees on each animation frame from the start of the next page load: the
 * theme, the ground colour, and the text of the page that is not hidden.
 */
export async function recordFrames(page: Page) {
  await page.addInitScript(() => {
    const frames: { theme: string | null; scheme: string; sky: string; text: string }[] = [];
    (window as unknown as { jerebuFrames: typeof frames }).jerebuFrames = frames;
    // Text for screen readers only sits in a box of one pixel.
    const tiny = (element: Element | null): boolean =>
      Boolean(element && element !== document.body) &&
      ((element!.clientWidth === 1 && element!.clientHeight === 1) || tiny(element!.parentElement));
    const shown = (element: Element) =>
      element.checkVisibility({ visibilityProperty: true, opacityProperty: true }) &&
      !element.closest("script, style, noscript") &&
      !tiny(element);
    const sample = () => {
      if (document.body) {
        const words: string[] = [];
        const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
        for (let node = walker.nextNode(); node; node = walker.nextNode())
          if (node.textContent?.trim() && shown(node.parentElement!))
            words.push(node.textContent.trim());
        frames.push({
          theme: document.documentElement.getAttribute("data-theme"),
          scheme: getComputedStyle(document.documentElement).colorScheme,
          sky: getComputedStyle(document.body).backgroundColor,
          text: words.join(" | "),
        });
      }
      requestAnimationFrame(sample);
    };
    requestAnimationFrame(sample);
  });
}

export function framesOf(page: Page): Promise<Frame[]> {
  return page.evaluate(() => (window as unknown as { jerebuFrames: Frame[] }).jerebuFrames);
}

/** A drag by one finger. Playwright has no swipe, so this sends the events that a finger causes. */
export async function swipe(page: Page, testId: string, across: number, from = 0.5) {
  await page.getByTestId(testId).evaluate(
    (element, [distance, start]) => {
      const box = element.getBoundingClientRect();
      const y = box.top + Math.min(40, box.height / 2);
      const x = innerWidth * start;
      const send = (type: string, clientX: number) =>
        element.dispatchEvent(
          new PointerEvent(type, {
            bubbles: true,
            cancelable: true,
            pointerType: "touch",
            isPrimary: true,
            pointerId: 7,
            clientX,
            clientY: y,
          }),
        );
      send("pointerdown", x);
      send("pointermove", x + distance / 2);
      send("pointerup", x + distance);
    },
    [across, from] as const,
  );
}

/** A drag by a finger that the browser itself turns into a scroll or an event. Only for Chromium. */
export async function touchDrag(
  page: Page,
  from: { x: number; y: number },
  dx: number,
  dy: number,
) {
  const session = await page.context().newCDPSession(page);
  const send = (type: "touchStart" | "touchMove" | "touchEnd", part = 0) =>
    session.send("Input.dispatchTouchEvent", {
      type,
      touchPoints: type === "touchEnd" ? [] : [{ x: from.x + dx * part, y: from.y + dy * part }],
    });
  await send("touchStart");
  for (let step = 1; step <= 10; step++) await send("touchMove", step / 10);
  await send("touchEnd");
  await session.detach();
}

/** How far the page can be scrolled sideways. It should be nothing. */
/** Every box of the page that an example of a level must leave where it is, and as large as it is. */
export const stillBoxes = (page: Page) =>
  page.evaluate(async () => {
    // What comes in or slides to its place has got there. What never ends is in the sky.
    // Something else can start meanwhile, such as the arrow of the wind that has just loaded.
    for (;;) {
      const ending = document
        .getAnimations()
        .filter(
          ({ effect, playState }) =>
            playState === "running" && effect?.getComputedTiming().endTime !== Infinity,
        );
      if (!ending.length) break;
      await Promise.allSettled(ending.map(({ finished }) => finished));
    }
    return [...document.querySelectorAll("body *")]
      .filter(
        (element) =>
          !element.closest(
            ".reading-example, .reading-room, .level-back, .sky-scene, script, style, #recharts_measurement_span",
          ),
      )
      .map((element) => {
        const { x, y, width, height } = element.getBoundingClientRect();
        const box = [x, y, width, height].map((side) => side.toFixed(1));
        return `${element.tagName}.${element.getAttribute("class")} ${box}`;
      });
  });

/** Whether the lines of an example have room between what is above and below them. */
export const exampleFits = (page: Page) =>
  page.evaluate(() =>
    [...document.querySelectorAll(".reading-example")].every((lines) => {
      const own = lines.getBoundingClientRect();
      const room = lines.parentElement!.getBoundingClientRect();
      return own.top >= room.top - 0.5 && own.bottom <= room.bottom + 0.5;
    }),
  );

export function sidewaysScroll(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth - innerWidth);
}

/**
 * Text that a visitor cannot read whole: a word broken over two lines, out of the window, cut off by
 * its box, or under other text. Text in a box that scrolls may lie outside it.
 */
export function textProblems(page: Page, within: "body" | "footer" = "body") {
  return page.evaluate((scope) => {
    type Word = { element: Element; word: string; box: DOMRect };
    const found = new Set<string>();
    const words: Word[] = [];
    const style = (element: Element) => getComputedStyle(element);
    const ancestors = (element: Element) => {
      const list: Element[] = [];
      for (let at: Element | null = element; at && at !== document.body; at = at.parentElement)
        list.push(at);
      return list;
    };
    const walker = document.createTreeWalker(
      document.querySelector(scope)!,
      NodeFilter.SHOW_TEXT,
    ) as TreeWalker;
    for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text) {
      const element = node.parentElement!;
      if (
        !node.data.trim() ||
        element.closest("script, style, noscript, option") ||
        !element.checkVisibility({ opacityProperty: true, visibilityProperty: true }) ||
        ancestors(element).some((at) => at.clientWidth === 1 && at.clientHeight === 1)
      )
        continue;
      const above = ancestors(element);
      const scrolls = above.some((at) => /auto|scroll/.test(style(at).overflow));
      const floats = above.some((at) => /fixed|sticky/.test(style(at).position));
      // A break after a hyphen, a dash or a slash is a good one.
      for (const match of node.data.matchAll(/[^\s\-\u2013/]+/g)) {
        const range = document.createRange();
        range.setStart(node, match.index);
        range.setEnd(node, match.index + match[0].length);
        const boxes = [...range.getClientRects()].filter(({ width }) => width > 0.5);
        // An address is one long word, which has to break somewhere.
        const long = match[0].length > 30;
        if (!long && new Set(boxes.map(({ top }) => Math.round(top))).size > 1)
          found.add(`broken: ${match[0]}`);
        for (const box of boxes) {
          if (!scrolls && (box.left < -1 || box.right > innerWidth + 1))
            found.add(`outside the window: ${match[0]}`);
          if (!scrolls)
            for (const at of above) {
              const { overflowX, overflowY } = style(at);
              if (!/hidden|clip/.test(overflowX + overflowY)) continue;
              const edge = at.getBoundingClientRect();
              const slack = box.height * 0.3;
              if (
                (overflowX !== "visible" &&
                  (box.left < edge.left - 1.5 || box.right > edge.right + 1.5)) ||
                (overflowY !== "visible" &&
                  (box.top < edge.top - slack || box.bottom > edge.bottom + slack))
              )
                found.add(`cut: ${match[0]}`);
            }
          if (!floats && !scrolls) words.push({ element, word: match[0], box });
        }
      }
    }
    words.forEach((one, index) => {
      for (const other of words.slice(index + 1)) {
        if (one.element === other.element) continue;
        const across =
          Math.min(one.box.right, other.box.right) - Math.max(one.box.left, other.box.left);
        const down =
          Math.min(one.box.bottom, other.box.bottom) - Math.max(one.box.top, other.box.top);
        if (across > 2 && down > Math.min(one.box.height, other.box.height) * 0.35)
          found.add(`one over the other: ${one.word} / ${other.word}`);
      }
    });
    return [...found];
  }, within);
}

type Ink = {
  /** Which line of which text, or which edge. */
  key: string;
  /** The words, for the message. */
  what: string;
  colour: [number, number, number, number];
  /** What WCAG asks for: 4.5, or 3 for large text and for the edge of a control. */
  least: number;
  /** Where to look at the ground, in pixels of the window. Nothing while it cannot be seen whole. */
  area: { x: number; y: number; width: number; height: number } | null;
};

/** The text that contrastFaults leaves out. All other text that shows has to be measured. */
const NOT_MEASURED = [
  // WCAG asks nothing of a control that cannot be used at the moment.
  ":disabled",
  '[aria-disabled="true"]',
  // Here the library of the chart finds out how wide a text is, far above the page.
  "#recharts_measurement_span",
  // Not drawn on the page. The chosen option is measured as the text of its select.
  "script",
  "style",
  "noscript",
  "option",
];

/** Finds the text and the edges of controls that show, and where each can be measured now. */
function collectInks([scope, leftOut, centre]: [string, string, string | null]): Ink[] {
  const nodes = ((window as unknown as { jerebuNodes?: Node[] }).jerebuNodes ??= []);
  const keyOf = (node: Node) => {
    if (!nodes.includes(node)) nodes.push(node);
    return nodes.indexOf(node);
  };
  const rgba = (colour: string): [number, number, number, number] => {
    const parts = (colour.match(/[\d.]+/g) ?? []).map(Number);
    return [parts[0], parts[1], parts[2], parts[3] ?? 1];
  };
  const opacity = (element: Element) => {
    let all = 1;
    for (let at: Element | null = element; at; at = at.parentElement)
      all *= Number(getComputedStyle(at).opacity);
    return all;
  };
  const seen = (element: Element) =>
    element.checkVisibility({ opacityProperty: true, visibilityProperty: true });
  // Text for screen readers only sits in a box of one pixel.
  const tiny = (element: Element | null): boolean =>
    Boolean(element && element !== document.body) &&
    ((element!.clientWidth === 1 && element!.clientHeight === 1) || tiny(element!.parentElement));
  const paints = (css: CSSStyleDeclaration) =>
    rgba(css.backgroundColor)[3] > 0 || css.backgroundImage !== "none";
  /** Whether something that lies over the text hides it. The empty ground of a wide link does not. */
  const covers = (element: Element, x: number, y: number) => {
    if (!seen(element)) return false;
    const css = getComputedStyle(element);
    if (element instanceof SVGElement)
      return element instanceof SVGGeometryElement && css.fill !== "none" && rgba(css.fill)[3] > 0;
    if (element.matches("img, canvas, video")) return true;
    const inside = [...element.getClientRects()].some(
      (box) => x >= box.left && x <= box.right && y >= box.top && y <= box.bottom,
    );
    if (inside && paints(css)) return true;
    return ["::before", "::after"].some((part) => {
      const own = getComputedStyle(element, part);
      return !inside && own.content !== "none" && own.content !== "normal" && paints(own);
    });
  };
  const inWindow = ({ left, right, top, bottom }: DOMRect) =>
    left >= 0 && top >= 0 && right <= innerWidth && bottom <= innerHeight;
  /** Whether a box that scrolls or hides what does not fit cuts it off. */
  const cut = (element: Element, box: DOMRect) => {
    for (let at = element.parentElement; at && at !== document.body; at = at.parentElement) {
      if (at.closest("svg") || getComputedStyle(at).overflow === "visible") continue;
      const edge = at.getBoundingClientRect();
      if (
        box.left < edge.left - 1 ||
        box.right > edge.right + 1 ||
        box.top < edge.top - 1 ||
        box.bottom > edge.bottom + 1
      )
        return true;
    }
    return false;
  };
  // What a bar covers in part is measured at another stop.
  const onTop = (element: Element, box: DOMRect, columns = [0, 0.5, 1]) => {
    const target = element.closest("svg") ?? element;
    return columns.every((across) =>
      [0, 0.5, 1].every((down) => {
        // The middle of a pixel, from the first one in the box to the last.
        const x = box.left + 0.5 + (box.width - 1) * across;
        const y = box.top + 0.5 + (box.height - 1) * down;
        for (const hit of document.elementsFromPoint(x, y)) {
          // At a round corner the first thing met can be what the element stands on.
          if (target.contains(hit) || hit.contains(target)) return true;
          if (covers(hit, x, y)) return false;
        }
        return false;
      }),
    );
  };
  /** The whole pixels in a box. One that it shares with a bar beside it can have the bar's colour. */
  const pixels = ({ left, top, right, bottom }: DOMRect) => {
    const [x, y] = [Math.ceil(left), Math.ceil(top)];
    const [width, height] = [Math.floor(right) - x, Math.floor(bottom) - y];
    return new DOMRect(x, y, Math.max(1, width), Math.max(1, height));
  };
  const inks: Ink[] = [];
  const add = (
    node: Node,
    part: number | string,
    element: Element,
    box: DOMRect,
    area: DOMRect,
    ink: Pick<Ink, "what" | "colour" | "least">,
    columns?: number[],
  ) => {
    const key = `${keyOf(node)}:${part}`;
    if (key === centre) {
      // The link past the navigation comes into the window with the focus, at the top of the page.
      scrollTo({ top: 0, behavior: "instant" });
      element.scrollIntoView({ block: "center", inline: "center", behavior: "instant" });
      if (element instanceof HTMLElement) element.focus({ preventScroll: true });
    }
    const { x, y, width, height } = area;
    const whole =
      key !== centre &&
      inWindow(box) &&
      inWindow(area) &&
      !cut(element, box) &&
      onTop(element, box, columns);
    inks.push({ ...ink, key, area: whole ? { x, y, width, height } : null });
  };
  const inkOf = (element: Element, words: string, fill?: string, through = 1) => {
    const css = getComputedStyle(element);
    const size = parseFloat(css.fontSize);
    const colour = rgba(fill ?? (element.closest("svg") ? css.fill : css.color));
    colour[3] *= opacity(element) * through;
    return {
      what: words.trim().replace(/\s+/g, " ").slice(0, 60),
      colour,
      least: size >= 24 || (size >= 18.66 && Number(css.fontWeight) >= 700) ? 3 : 4.5,
    };
  };
  // The map passes presses on through its names and its credit. They have to be found all the same.
  const reach = document.createElement("style");
  reach.textContent = "* { pointer-events: auto !important }";
  document.head.append(reach);

  const root = document.querySelector(scope)!;
  const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode() as Text | null; node; node = walker.nextNode() as Text) {
    const element = node.parentElement!;
    if (!node.data.trim() || element.closest(leftOut) || tiny(element) || !seen(element)) continue;
    const range = document.createRange();
    range.selectNodeContents(node);
    const ink = inkOf(element, node.data);
    [...range.getClientRects()]
      .filter((box) => box.width > 1)
      .forEach((box, line) => {
        // The box of a line is taller than its letters, and can reach over a border or out of a title.
        const area = pixels(
          new DOMRect(box.x, box.y + box.height * 0.12, box.width, box.height * 0.83),
        );
        add(node, line, element, area, area, ink);
      });
  }
  // What the browser itself writes in a field.
  const pen = document.createElement("canvas").getContext("2d")!;
  for (const field of root.querySelectorAll<HTMLInputElement | HTMLSelectElement>(
    "select, textarea, input:not([type=range], [type=checkbox], [type=radio])",
  )) {
    const empty = !(field instanceof HTMLSelectElement) && !field.value;
    const words =
      field instanceof HTMLSelectElement
        ? (field.selectedOptions[0]?.text ?? "")
        : field.value || field.placeholder;
    if (!words.trim() || field.closest(leftOut) || tiny(field) || !seen(field)) continue;
    const css = getComputedStyle(field);
    const hint = empty ? getComputedStyle(field, "::placeholder") : undefined;
    pen.font = `${css.fontWeight} ${css.fontSize} ${css.fontFamily}`;
    const box = field.getBoundingClientRect();
    const start = box.x + parseFloat(css.borderLeftWidth) + parseFloat(css.paddingLeft);
    const end = box.right - parseFloat(css.borderRightWidth) - parseFloat(css.paddingRight);
    const width = Math.min(end - start, pen.measureText(words).width);
    const height = parseFloat(css.fontSize);
    const area = pixels(new DOMRect(start, box.y + (box.height - height) / 2, width, height));
    add(
      field,
      "text",
      field,
      area,
      area,
      inkOf(field, words, hint?.color, Number(hint?.opacity ?? 1)),
    );
  }
  // The edge of a button: its border, or its own ground, against what lies just outside it.
  for (const element of root.querySelectorAll("button, a, select, input, summary")) {
    const css = getComputedStyle(element);
    const colour = rgba(css.borderTopColor);
    // A line on one side only divides two controls, or marks the current one beside other signs.
    const sides = [css.borderTopWidth, css.borderLeftWidth].every((width) => parseFloat(width));
    if (element.closest(leftOut) || !sides || !colour[3]) continue;
    if (tiny(element) || !seen(element)) continue;
    colour[3] *= opacity(element);
    const box = element.getBoundingClientRect();
    const words = element.getAttribute("aria-label") ?? element.textContent ?? "";
    const what = `edge of "${words.trim().slice(0, 40)}"`;
    const outside = pixels(new DOMRect(box.left + box.width / 2 - 4, box.top - 4, 8, 3));
    // The corners of a round button do not belong to it.
    add(element, "edge", element, box, outside, { what, colour, least: 3 }, [0.4, 0.5, 0.6]);
  }
  reach.remove();
  return inks;
}

/**
 * Measures the contrast of all text on the page, and of the edges of its controls, from its pixels.
 * It hides the text, takes a picture of what is behind it, and compares each colour with the least
 * suitable pixel. Returns what falls short, and every text that shows but could not be measured, and
 * how many lines of text and edges it measured.
 */
export async function contrastFaults(page: Page, within = "body") {
  const low = new Set<string>();
  const done = new Set<string>();
  const waiting = new Map<string, string>();
  const hide = await page.addStyleTag({
    content:
      "*, ::placeholder { -webkit-text-fill-color: transparent !important; text-shadow: none !important; text-decoration-color: transparent !important; caret-color: transparent !important; outline-color: transparent !important } svg text { fill-opacity: 0 !important }",
  });
  const eyes = await page.context().newPage();
  const collect = (centre: string | null) =>
    page.evaluate(collectInks, [within, NOT_MEASURED.join(), centre] as [
      string,
      string,
      string | null,
    ]);
  /** Measures what can be seen whole now, and notes the rest. */
  const measure = async () => {
    // The slim bar and the first look at a tile may answer to the scroll.
    await page.evaluate(
      () => new Promise((next) => requestAnimationFrame(() => requestAnimationFrame(next))),
    );
    // The haze and the sun never finish.
    await page.evaluate(() =>
      Promise.all(
        document
          .getAnimations()
          .filter(({ effect }) => effect!.getComputedTiming().endTime !== Infinity)
          .map((animation) => animation.finished.catch(() => 0)),
      ),
    );
    const all = await collect(null);
    const inks = all.filter(({ area }) => area);
    for (const { key, what } of all) if (!done.has(key)) waiting.set(key, what);
    const picture = (await page.screenshot({ scale: "css" })).toString("base64");
    const results = await eyes.evaluate(
      async ([data, items]) => {
        const bytes = Uint8Array.from(atob(data), (letter) => letter.charCodeAt(0));
        const image = await createImageBitmap(new Blob([bytes], { type: "image/png" }));
        const canvas = document.createElement("canvas");
        canvas.width = image.width;
        canvas.height = image.height;
        const context = canvas.getContext("2d", { willReadFrequently: true })!;
        context.drawImage(image, 0, 0);
        const light = (channel: number) => {
          const part = channel / 255;
          return part <= 0.04045 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
        };
        const luminance = (r: number, g: number, b: number) =>
          0.2126 * light(r) + 0.7152 * light(g) + 0.0722 * light(b);
        return items.map(({ colour: [r, g, b, a], area }) => {
          let worst = 21;
          const { x, y, width, height } = area!;
          const { data: pixels } = context.getImageData(x, y, width, height);
          for (let i = 0; i < pixels.length; i += 4) {
            const [pr, pg, pb] = [pixels[i], pixels[i + 1], pixels[i + 2]];
            const mix = (ink: number, ground: number) => ink * a + ground * (1 - a);
            const ink = luminance(mix(r, pr), mix(g, pg), mix(b, pb));
            const ground = luminance(pr, pg, pb);
            worst = Math.min(
              worst,
              (Math.max(ink, ground) + 0.05) / (Math.min(ink, ground) + 0.05),
            );
          }
          return worst;
        });
      },
      [picture, inks] as const,
    );
    results.forEach((contrast, index) => {
      const { key, what, least } = inks[index];
      done.add(key);
      waiting.delete(key);
      if (contrast < least) low.add(`${contrast.toFixed(2)} of ${least}: ${what}`);
    });
  };
  const { step, stops } = await page.evaluate(() => {
    const step = Math.round(innerHeight * 0.75);
    const rest = document.documentElement.scrollHeight - innerHeight;
    return { step, stops: Math.ceil(rest / step) + 1 };
  });
  for (let stop = 0; stop < stops; stop++) {
    await page.evaluate((top) => scrollTo({ top, behavior: "instant" }), stop * step);
    await measure();
  }
  // What no stop showed whole, such as text in a box that scrolls, is brought to the middle.
  // Content that loads when it comes into view can add to the list.
  const tried = new Set<string>();
  const nextKey = () => [...waiting.keys()].find((key) => !tried.has(key));
  for (let key = nextKey(); key; key = nextKey()) {
    tried.add(key);
    await collect(key);
    await measure();
  }
  // Text that has left the page since, such as a loading line, can no longer be measured.
  const gone = await page.evaluate(
    (keys) => {
      const { jerebuNodes } = window as unknown as { jerebuNodes: Node[] };
      return keys.filter((key) => !jerebuNodes[parseInt(key)].isConnected);
    },
    [...waiting.keys()],
  );
  for (const key of gone) waiting.delete(key);
  await eyes.close();
  await hide.evaluate((element) => (element as Element).remove());
  await page.evaluate(() => {
    (document.activeElement as HTMLElement | null)?.blur();
    scrollTo({ top: 0, behavior: "instant" });
  });
  const missed = [...waiting.values()].map((what) => `not measured: ${what}`);
  return { faults: [...low, ...new Set(missed)], measured: done.size };
}

/**
 * What is wrong with the controls that can be seen: no hand pointer, or no change under the mouse or
 * during a press, for one of each kind. Another colour of the text alone does not count. Browsers
 * draw the states of lists, sliders and boxes themselves.
 */
export async function controlFaults(page: Page, within: Page | Locator = page) {
  const faults: string[] = [];
  const kinds = new Set<string>();
  // The skip link lies outside the page until the keyboard reaches it.
  const controls = within.locator(
    'a[href]:not(.shell-skip), button, summary, select, label[for], label:has([type="checkbox"]), [type="checkbox"], [type="range"], [role="menuitemradio"]',
  );
  // The presses must not open anything.
  const block = await page.evaluateHandle(() => {
    const end = new AbortController();
    window.addEventListener(
      "click",
      (event) => {
        event.preventDefault();
        event.stopPropagation();
      },
      { capture: true, signal: end.signal },
    );
    return end;
  });
  const look = (control: Locator) =>
    control.evaluate((element) =>
      JSON.stringify(
        [element, ...element.querySelectorAll("*")].flatMap((part) =>
          [null, "::before"].map((pseudo) => {
            const style = getComputedStyle(part, pseudo);
            // A border or line without a colour of its own has that of the text.
            const own = (colour: string) => (colour === style.color ? "" : colour);
            return [
              style.backgroundColor,
              own(style.borderColor),
              style.borderWidth,
              style.textDecorationLine,
              style.textDecorationStyle,
              style.textDecorationThickness,
              style.transform,
              style.translate,
              style.scale,
            ];
          }),
        ),
      ),
    );
  /** Whether it looks different soon. The first look can come before the change has begun. */
  const changes = async (control: Locator, from: string) => {
    for (let tries = 0; tries < 10; tries++) {
      if ((await look(control)) !== from) return true;
      await page.waitForTimeout(30);
    }
    return false;
  };
  for (const control of await controls.all()) {
    if (!(await control.isVisible())) continue;
    const { kind, tag, cursor, off, skip } = await control.evaluate((element) => {
      const kindOf = (one: Element) =>
        [
          one.tagName,
          one.className,
          one.parentElement?.className,
          one.parentElement?.parentElement?.className,
        ].join("|");
      element.scrollIntoView({ block: "center", behavior: "instant" });
      const box = element.getBoundingClientRect();
      const top = document.elementFromPoint(box.x + box.width / 2, box.y + box.height / 2);
      const other = top?.closest("a, button");
      return {
        kind: kindOf(element),
        tag: element.tagName,
        cursor: getComputedStyle(element).cursor,
        off: element.matches(':disabled, [aria-disabled="true"]'),
        // Another one of the kind is measured in place of the present choice and of a covered mark.
        skip:
          element.matches('[aria-pressed="true"], [aria-checked="true"], [aria-current]') ||
          (!!other && other !== element && kindOf(other) === kindOf(element)),
      };
    });
    if (off ? !/^(not-allowed|progress)$/.test(cursor) : cursor !== "pointer")
      faults.push(`${kind}: the pointer is ${cursor}`);
    if (off || skip || kinds.has(kind)) continue;
    kinds.add(kind);
    if (tag === "LABEL" || tag === "INPUT") continue;
    // The mouse waits where there is no control: one that it points at can change the others.
    const free = await page.evaluate(() => {
      let y = 1;
      while (document.elementFromPoint(1, y)?.closest("a, button, select, input, summary")) y += 8;
      return y;
    });
    await page.mouse.move(1, free);
    const rest = await look(control);
    await control.hover();
    if (!(await changes(control, rest))) faults.push(`${kind}: no change under the mouse`);
    // A press on a list opens it, which the browser shows.
    if (tag === "SELECT") continue;
    // What changes under the mouse has to be over, or it would pass for a change by the press.
    await page.waitForTimeout(200);
    const under = await look(control);
    await page.mouse.down();
    if (!(await changes(control, under))) faults.push(`${kind}: no change during a press`);
    await page.mouse.up();
  }
  await block.evaluate((end) => end.abort());
  return { faults, kinds: kinds.size };
}

/** The pages of the site, for a check that has to hold on all of them. */
export const PAGES = [
  ["Home", "/"],
  ["Map", "/map"],
  ["Places", "/places"],
  ["a region", "/region/selangor"],
  ["a station", "/station/demo-selangor-a"],
  ["About", "/about"],
  ["Privacy", "/privacy"],
  ["Support", "/support"],
  ["not found", "/nowhere"],
] as const;

/** Opens About with a fault in its list of licences, so that the site's error screen takes over. */
export async function openErrorScreen(page: Page, options: Stored = {}) {
  await store(page, options);
  await page.addInitScript(() => {
    const map = Array.prototype.map;
    Array.prototype.map = function (this: unknown[][], ...rest: Parameters<typeof map>) {
      if (this[0]?.[0] === "mapcn · MIT") throw new Error("A fault made by the test");
      return map.apply(this, rest);
    } as typeof map;
  });
  await page.goto("/about");
  await expect(page.getByRole("button", { name: /^(Try again|Cuba lagi)$/ })).toBeVisible();
  await page.evaluate(() => document.fonts.ready.then(() => undefined));
}
