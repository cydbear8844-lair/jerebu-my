// @vitest-environment jsdom
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  waitFor,
  within,
} from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { startTransition } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, onTestFinished, vi } from "vitest";
import { AppShell } from "@/components/shell/app-shell";
import {
  hoursBefore,
  KL_READINGS,
  testSnapshot,
  type TestReading,
} from "@/components/test-snapshots";
import { useStoredPlace } from "@/lib/place";
import { siteReachable } from "@/lib/reachable";
import { REGIONS } from "@/lib/regions";
import type { Snapshot } from "@/lib/types";
import { HomeScreen } from "./home-screen";

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn() } }));
vi.mock("next/navigation", () => ({ usePathname: () => "/", useRouter: () => router }));
vi.mock("@/lib/reachable", () => ({ siteReachable: vi.fn() }));

const page = (snapshot: Snapshot, promise: Promise<Snapshot>, guess: string | null) => (
  <AppShell promise={promise} guess={guess} mode={snapshot.mode}>
    <HomeScreen />
  </AppShell>
);
async function open(snapshot: Snapshot, guess: string | null = "kuala-lumpur") {
  const promise = Promise.resolve(snapshot);
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(page(snapshot, promise, guess));
  });
  return {
    unmount: view.unmount,
    /** New readings arrive as from a refresh, which keeps the page up meanwhile. */
    async refresh(next: Snapshot) {
      const arrived = Promise.resolve(next);
      await act(async () => startTransition(() => view.rerender(page(next, arrived, guess))));
    },
  };
}
const heading = () => screen.getByRole("heading", { level: 1 });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const store = (value: string) => localStorage.setItem("jerebu-place", value);
const stored = () => localStorage.getItem("jerebu-place");
const tiles = () =>
  screen.getAllByTestId(/^tile-/).map((tile) => tile.getAttribute("data-testid")!.slice(5));

/** Rough outline of Malaysia, for the check that a position is inside it. */
const boundary = {
  type: "FeatureCollection",
  features: [
    {
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [99, 0],
            [120, 0],
            [120, 8],
            [99, 8],
            [99, 0],
          ],
        ],
      },
    },
  ],
};
let answers: { success: PositionCallback; error: PositionErrorCallback }[];
const found = (longitude: number, latitude: number, request = answers.length - 1) =>
  act(async () =>
    answers[request].success({
      coords: { longitude, latitude, accuracy: 20 },
    } as GeolocationPosition),
  );
const refused = (code: number) =>
  act(async () => answers.at(-1)!.error({ code } as GeolocationPositionError));
const allow = (query: () => Promise<{ state: string }>) =>
  Object.defineProperty(navigator, "permissions", { configurable: true, value: { query } });
const NEAR_KLANG: [number, number] = [101.5123, 3.3117];
const LOCATE = "Use my exact location";
const sky = () => screen.getByTestId("landscape").getAttribute("data-level");
const unavailable = (message: string, change: Partial<Snapshot> = {}) =>
  testSnapshot("live", [], { status: "unavailable", message, ...change });

beforeEach(() => {
  // The position is kept for the visit, so a choice from the test before has to replace it.
  renderHook(() => useStoredPlace()).result.current.remember({ kind: "region", regionId: "johor" });
  cleanup();
  localStorage.clear();
  answers = [];
  Object.defineProperty(navigator, "geolocation", {
    configurable: true,
    value: { getCurrentPosition: vi.fn((success, error) => answers.push({ success, error })) },
  });
  allow(async () => ({ state: "prompt" }));
  router.refresh.mockReset();
  vi.mocked(siteReachable).mockReset().mockResolvedValue(true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) =>
      url.endsWith(".geojson")
        ? ({ ok: true, json: async () => boundary } as Response)
        : ({ ok: false } as Response),
    ),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("shows the guessed region's reading under a sky at its level", async () => {
  await open(testSnapshot("live", KL_READINGS));
  expect(
    screen.getByRole("heading", { level: 1, name: "Probably near you: Kuala Lumpur" }),
  ).toBeVisible();
  expect(sky()).toBe("moderate");
  expect(screen.getAllByRole("main")).toHaveLength(1);
  expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
});

it("shows the visitor's stored place in place of the guess", async () => {
  localStorage.setItem("jerebu-place", '{"kind":"region","regionId":"selangor"}');
  await open(testSnapshot("live", KL_READINGS));
  expect(screen.getByRole("heading", { level: 1, name: "Selangor" })).toBeVisible();
  expect(sky()).toBe("good");
});

it("shows the highest place in Malaysia without a guess", async () => {
  await open(testSnapshot("live", KL_READINGS), null);
  expect(
    screen.getByRole("heading", { level: 1, name: "Highest in Malaysia now: Kuala Lumpur" }),
  ).toBeVisible();
});

it("keeps the sky neutral when the place has only an old reading", async () => {
  await open(testSnapshot("live", [["Cheras", "kuala-lumpur", 181, hoursBefore(5)]]));
  expect(sky()).toBe("none");
});

it.each([
  [
    "en",
    "Live readings aren't available right now",
    "Too many requests were made in a short time. Wait a minute, then try again.",
    "Try again",
  ],
  [
    "bm",
    "Bacaan langsung tidak tersedia buat masa ini",
    "Terlalu banyak permintaan dibuat dalam masa singkat. Tunggu seminit, kemudian cuba lagi.",
    "Cuba lagi",
  ],
])("explains in plain words when live data is down, in %s", async (lang, title, reason, retry) => {
  localStorage.setItem("jerebu-language", lang);
  await open(unavailable("WAQI rate limit reached; try again later."));
  expect(screen.getByRole("heading", { level: 1, name: title })).toBeVisible();
  expect(screen.getByText(reason)).toBeVisible();
  expect(screen.getByRole("main")).not.toHaveTextContent(/demo|WAQI/i);
  expect(sky()).toBe("none");
  await act(async () => {
    fireEvent.click(screen.getByRole("button", { name: retry }));
  });
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("gives the focus to the place when another try brings the readings", async () => {
  const view = await open(unavailable("WAQI request failed."));
  button("Try again").focus();
  await act(async () => fireEvent.click(button("Try again")));
  await view.refresh(testSnapshot("live", KL_READINGS));
  expect(heading()).toHaveTextContent("Probably near you: Kuala Lumpur");
  expect(heading()).toHaveFocus();
});

it("shows the same state when the site is not configured", async () => {
  await open(
    unavailable("Set DATA_MODE=demo to view clearly labelled synthetic data.", {
      mode: "unconfigured",
      status: "configuration",
    }),
  );
  expect(
    screen.getByRole("heading", { name: "Live readings aren't available right now" }),
  ).toBeVisible();
  expect(screen.getByText("This site isn't connected to its source of readings.")).toBeVisible();
});

it("says when a retry is running and when it could not reach the site", async () => {
  let answer!: (reachable: boolean) => void;
  vi.mocked(siteReachable).mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  await open(unavailable("WAQI request failed."));
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(await screen.findByText("Getting the latest readings")).toBeVisible();
  await act(async () => answer(false));
  expect(
    screen.getByText("We couldn't reach the site. Check your connection and try again."),
  ).toBeVisible();
  expect(router.refresh).not.toHaveBeenCalled();
});

describe("a stored station", () => {
  it("shows that station's own reading", async () => {
    store('{"kind":"station","regionId":"selangor","stationId":"cheras"}');
    await open(testSnapshot("live", KL_READINGS));
    expect(heading()).toHaveTextContent(/^Cheras$/);
    expect(screen.getByTestId("reading-value")).toHaveTextContent("81 AQI");
    expect(screen.queryByText(/isn't in the current list/)).toBeNull();
  });

  it("gives way to its region, and says so, when it is missing from the list", async () => {
    store('{"kind":"station","regionId":"selangor","stationId":"gone"}');
    await open(testSnapshot("live", KL_READINGS));
    expect(heading()).toHaveTextContent(/^Selangor$/);
    expect(
      screen.getByText("The station you chose isn't in the current list, so this is its region."),
    ).toBeVisible();
    fireEvent.click(button(/^Next place/));
    expect(screen.queryByText(/isn't in the current list/)).toBeNull();
  });
});

it("says nothing by itself when a returning visitor's own place replaces the guess", async () => {
  const live = testSnapshot("live", KL_READINGS);
  // Marked as React marks it, so that the server's page has the readings in it.
  const promise = Object.assign(Promise.resolve(live), { status: "fulfilled", value: live });
  const container = document.body.appendChild(document.createElement("div"));
  container.innerHTML = renderToString(page(live, promise, "kuala-lumpur"));
  const status = container.querySelector(".place-swiper > [role=status]")!;
  expect(container.querySelector("main h1")).toHaveTextContent("Probably near you: Kuala Lumpur");
  store('{"kind":"region","regionId":"selangor"}');
  await act(async () => {
    render(page(live, promise, "kuala-lumpur"), { container, hydrate: true });
  });
  expect(heading()).toHaveTextContent(/^Selangor$/);
  expect(status).toBeInTheDocument();
  expect(status).toBeEmptyDOMElement();
  fireEvent.click(button(/^Next place/));
  expect(status).toHaveTextContent(/^Kuala Lumpur\. Moderate, 81 AQI$/);
});

it("ignores junk in storage", async () => {
  store('{"kind":"region","regionId":"atlantis"}');
  await open(testSnapshot("live", KL_READINGS));
  expect(heading()).toHaveTextContent("Probably near you: Kuala Lumpur");
});

describe("the tiles", () => {
  it("come in the order of the design for a place", async () => {
    await open(testSnapshot("live", KL_READINGS));
    expect(tiles()).toEqual(["advice", "around", "wind", "clearest", "malaysia", "source"]);
    expect(screen.getByRole("link", { name: "See Kuala Lumpur" })).toHaveAttribute(
      "href",
      "/region/kuala-lumpur",
    );
  });

  it("sum up Malaysia without a place: no around, wind or swiping, but two ways to choose", async () => {
    await open(testSnapshot("live", KL_READINGS), null);
    expect(tiles()).toEqual(["advice", "levels", "clearest", "malaysia", "source"]);
    expect(button(LOCATE)).toBeVisible();
    expect(screen.getByRole("link", { name: "Choose a place" })).toHaveAttribute("href", "/places");
    expect(screen.queryByRole("button", { name: /place:|Previous/ })).toBeNull();
  });

  it("start with the nearest regions when the place has no reading", async () => {
    store('{"kind":"region","regionId":"perak"}');
    await open(testSnapshot("live", KL_READINGS));
    expect(screen.getAllByText("No reading right now")[0]).toBeVisible();
    expect(tiles()[0]).toBe("around");
    expect(tiles()[1]).toBe("advice");
    expect(screen.getByRole("heading", { name: "Nearest regions with a reading" })).toBeVisible();
  });

  it.each(["kuala-lumpur", null])(
    "hold up when no region has a reading, with the guess %s",
    async (guess) => {
      await open(testSnapshot("live", [["Cheras", "kuala-lumpur", 81, hoursBefore(5)]]), guess);
      expect(within(screen.getByTestId("reading")).getByText("No reading right now")).toBeVisible();
      expect(tiles()).not.toContain("around");
      expect(tiles()[0]).toBe("advice");
      expect(screen.queryByRole("button", { name: /^Next/ })).toBeNull();
      expect(sky()).toBe("none");
    },
  );

  it("hand the focus to the place when a refresh button goes with the missing reading", async () => {
    const view = await open(testSnapshot("live", [["Klang", "selangor", 33]]));
    within(screen.getByTestId("reading")).getByRole("button").focus();
    await view.refresh(testSnapshot("live", KL_READINGS));
    expect(within(screen.getByTestId("reading")).queryByRole("button")).toBeNull();
    expect(heading()).toHaveFocus();
  });

  it("credit the sources as text beside the reading, and as links in the source tile", async () => {
    await open(testSnapshot("live", KL_READINGS));
    const name = "World Air Quality Index project";
    expect(screen.getByTestId("reading")).toHaveTextContent(`Data: ${name}`);
    expect(screen.getAllByRole("link", { name })).toHaveLength(1);
  });

  it("keep demo labelled first, without EPA advice or a refresh button", async () => {
    await open(testSnapshot("demo", KL_READINGS));
    expect(screen.getByRole("main").textContent).toMatch(/^Demo: simulated readings/);
    expect(screen.getByRole("main")).not.toHaveTextContent(/active outside/);
    expect(screen.queryByRole("button", { name: "Get the latest readings" })).toBeNull();
  });
});

describe("looking around", () => {
  it("shows saved and near places without storing them or changing the address", async () => {
    localStorage.setItem("jerebu-saved", '["klang","gone"]');
    const address = window.location.href;
    await open(testSnapshot("live", KL_READINGS));
    fireEvent.click(button("Next place: Klang"));
    expect(heading()).toHaveTextContent(/^Klang$/);
    expect(sky()).toBe("good");
    fireEvent.click(button("Next place: Selangor"));
    expect(heading()).toHaveTextContent(/^Selangor$/);
    expect(stored()).toBeNull();
    expect(window.location.href).toBe(address);
  });

  it("stays on the same place when the saved places change", async () => {
    const save = (ids: string[]) =>
      act(() => {
        localStorage.setItem("jerebu-saved", JSON.stringify(ids));
        window.dispatchEvent(new Event("jerebu-preferences"));
      });
    localStorage.setItem("jerebu-saved", '["klang"]');
    await open(testSnapshot("live", KL_READINGS));
    fireEvent.click(button("Klang"));
    save(["johor", "klang"]);
    expect(heading()).toHaveTextContent(/^Klang$/);
    expect(button("Previous place: Johor")).toBeVisible();
    save(["johor"]);
    expect(heading()).toHaveTextContent(/^Klang$/);
    fireEvent.click(button("Previous place: Johor"));
    expect(screen.queryByRole("button", { name: "Klang" })).toBeNull();
  });

  const said = () => document.querySelector(".place-swiper > [role=status]");
  const dots = () =>
    [...document.querySelectorAll(".place-dot")].map((dot) => dot.getAttribute("aria-label"));

  it("stays on a region whose readings grow too old, until the visitor leaves it", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    const slide = vi.fn();
    vi.stubGlobal("matchMedia", () => Object.assign(new EventTarget(), { matches: false }));
    Element.prototype.animate = slide;
    onTestFinished(() => void Reflect.deleteProperty(Element.prototype, "animate"));
    await open(
      testSnapshot("live", [
        ["Cheras", "kuala-lumpur", 81, hoursBefore(1)],
        ["Klang", "selangor", 33, hoursBefore(1.9)],
        ["Ipoh", "perak", 47, hoursBefore(1)],
      ]),
    );
    fireEvent.click(button("Next place: Selangor"));
    slide.mockClear();
    act(() => vi.advanceTimersByTime(10 * 60_000));
    expect(heading()).toHaveTextContent(/^Selangor$/);
    expect(within(screen.getByTestId("reading")).getByText("No reading right now")).toBeVisible();
    expect(screen.getByText(/^Last reading: 33 at/)).toBeVisible();
    expect(dots()).toEqual(["Kuala Lumpur", "Selangor", "Perak"]);
    expect(button("Selangor")).toHaveAttribute("aria-current", "true");
    expect(said()).toBeEmptyDOMElement();
    expect(slide).not.toHaveBeenCalled();
    fireEvent.click(button("Next place: Perak"));
    expect(heading()).toHaveTextContent(/^Perak$/);
    expect(said()).toHaveTextContent(/^Perak\. Good, 47 AQI$/);
    expect(slide).toHaveBeenCalledTimes(1);
    expect(dots()).toEqual(["Kuala Lumpur", "Perak"]);
  });

  it("stays on the same place when new readings bring nearer ones", async () => {
    const few: TestReading[] = [
      ["Cheras", "kuala-lumpur", 81],
      ["Alor Setar", "kedah", 55],
    ];
    const view = await open(testSnapshot("live", few));
    fireEvent.click(button("Next place: Kedah"));
    expect(said()).toHaveTextContent(/^Kedah\. Moderate, 55 AQI$/);
    const nearer = ["putrajaya", "selangor", "negeri-sembilan", "melaka", "pahang", "perak"];
    await view.refresh(
      testSnapshot("live", [
        few[0],
        ["Alor Setar", "kedah", 160],
        ...nearer.map((id): TestReading => [id, id, 40]),
      ]),
    );
    expect(heading()).toHaveTextContent(/^Kedah$/);
    expect(screen.getByTestId("reading-value")).toHaveTextContent("160 AQI");
    expect(said()).toBeEmptyDOMElement();
    expect(dots()).toHaveLength(6);
    expect(button("Kedah")).toHaveAttribute("aria-current", "true");
  });

  it("stays on a station that leaves the list, by its name and with the reason", async () => {
    localStorage.setItem("jerebu-saved", '["klang"]');
    const view = await open(testSnapshot("live", KL_READINGS));
    fireEvent.click(button("Next place: Klang"));
    await view.refresh(testSnapshot("live", KL_READINGS.slice(0, 3)));
    expect(heading()).toHaveTextContent(/^Klang$/);
    expect(button("Klang")).toHaveAttribute("aria-current", "true");
    expect(within(screen.getByTestId("reading")).getByText("No reading right now")).toBeVisible();
    expect(screen.getByText(/^This station isn't in the current list/)).toBeVisible();
    expect(screen.queryByRole("link", { name: "See Klang" })).toBeNull();
    fireEvent.click(button("Previous place: Kuala Lumpur"));
    expect(screen.queryByText(/^This station isn't in the current list/)).toBeNull();
    expect(screen.queryByRole("button", { name: /Klang/ })).toBeNull();
  });

  it("goes back to the current place when that changes", async () => {
    await open(testSnapshot("live", KL_READINGS));
    fireEvent.click(button("Selangor"));
    act(() => {
      store('{"kind":"region","regionId":"johor"}');
      window.dispatchEvent(new Event("storage"));
    });
    expect(heading()).toHaveTextContent(/^Johor$/);
  });
});

describe("the exact location", () => {
  it("is asked for only on a press, then shows the nearest station and stores its region", async () => {
    const address = window.location.href;
    await open(testSnapshot("live", KL_READINGS));
    expect(answers).toHaveLength(0);
    button(LOCATE).focus();
    fireEvent.click(button(LOCATE));
    expect(button("Finding your location")).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(button("Finding your location"));
    expect(answers).toHaveLength(1);
    await found(...NEAR_KLANG);
    expect(heading()).toHaveTextContent(/^Nearest station: Klang, (\d+|under 1) km away$/);
    expect(screen.getByText(/not a reading at your location/)).toBeVisible();
    expect(button(LOCATE)).toHaveFocus();
    expect(stored()).toBe('{"kind":"near-me","regionId":"selangor"}');
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/101\.5|3\.31/);
    expect(window.location.href).toBe(address);
  });

  it("stays while the tab is hidden, and on another page and back", async () => {
    // Not two hours old, because showing the tab checks the ages again.
    const live = testSnapshot("live", [["Klang", "selangor", 33, hoursBefore(1)]]);
    const view = await open(live);
    fireEvent.click(button(LOCATE));
    await found(...NEAR_KLANG);
    const hidden = vi.spyOn(document, "hidden", "get").mockReturnValue(true);
    act(() => {
      document.dispatchEvent(new Event("visibilitychange"));
    });
    hidden.mockRestore();
    expect(heading()).toHaveTextContent("Nearest station: Klang");
    view.unmount();
    await open(live);
    expect(heading()).toHaveTextContent("Nearest station: Klang");
    expect(answers).toHaveLength(1);
  });

  it("moves on to another station, or the last place, as readings go", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    // Klang's reading reaches the two-hour limit first.
    const readings = testSnapshot("live", [
      ["Klang", "selangor", 33, hoursBefore(1.9)],
      ["Cheras", "kuala-lumpur", 81, hoursBefore(1)],
    ]);
    await open(readings);
    fireEvent.click(button(LOCATE));
    await found(...NEAR_KLANG);
    expect(heading()).toHaveTextContent("Nearest station: Klang");
    act(() => vi.advanceTimersByTime(10 * 60_000));
    expect(heading()).toHaveTextContent("Nearest station: Cheras");
    act(() => vi.advanceTimersByTime(60 * 60_000));
    expect(heading()).toHaveTextContent(/^Last place: Selangor$/);
    expect(screen.getAllByText("No reading right now")[0]).toBeVisible();
  });

  it("leaves a visitor who looks at another place there when the nearest station changes", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    await open(
      testSnapshot("live", [
        ["Klang", "selangor", 33, hoursBefore(1.9)],
        ["Cheras", "kuala-lumpur", 81, hoursBefore(1)],
        ["Ipoh", "perak", 47, hoursBefore(1)],
      ]),
    );
    fireEvent.click(button(LOCATE));
    await found(...NEAR_KLANG);
    fireEvent.click(button("Perak"));
    act(() => vi.advanceTimersByTime(10 * 60_000));
    expect(heading()).toHaveTextContent(/^Perak$/);
    fireEvent.click(button("Cheras"));
    expect(heading()).toHaveTextContent("Nearest station: Cheras");
  });

  it("can be cancelled, with the focus back on the button and a late answer ignored", async () => {
    await open(testSnapshot("live", KL_READINGS));
    fireEvent.click(button(LOCATE));
    button("Cancel").focus();
    fireEvent.click(button("Cancel"));
    expect(button(LOCATE)).toHaveFocus();
    await found(...NEAR_KLANG);
    expect(heading()).toHaveTextContent("Probably near you: Kuala Lumpur");
    expect(stored()).toBeNull();
  });

  it("is dropped by looking around, so that a late answer does not pull the visitor back", async () => {
    await open(testSnapshot("live", KL_READINGS));
    fireEvent.click(button(LOCATE));
    fireEvent.click(button(/^Next place/));
    await found(...NEAR_KLANG);
    expect(heading()).toHaveTextContent(/^Selangor$/);
    expect(button(LOCATE)).toBeVisible();
    expect(stored()).toBeNull();
  });

  it("is dropped when another place is chosen meanwhile", async () => {
    await open(testSnapshot("live", KL_READINGS));
    fireEvent.click(button(LOCATE));
    act(() => {
      store('{"kind":"region","regionId":"johor"}');
      window.dispatchEvent(new Event("storage"));
    });
    await found(...NEAR_KLANG);
    expect(heading()).toHaveTextContent(/^Johor$/);
    expect(stored()).toContain('"region"');
  });

  it("comes back to the visitor's own station from another place", async () => {
    await open(testSnapshot("live", KL_READINGS));
    for (const next of [false, true]) {
      if (next) fireEvent.click(button(/^Next place/));
      fireEvent.click(button(LOCATE));
      await found(...NEAR_KLANG);
      expect(heading()).toHaveTextContent("Nearest station: Klang");
    }
  });

  const failures: [string, () => Promise<unknown>, string][] = [
    ["is refused", () => refused(1), "Your browser is blocking your location."],
    ["takes too long", () => refused(3), "Finding your location took too long."],
    ["cannot be found", () => refused(2), "Your location couldn't be found."],
    ["is outside Malaysia", () => found(-74, 40), "You seem to be outside Malaysia."],
  ];
  it.each(failures)("keeps the place and says why when it %s", async (_, answer, message) => {
    await open(testSnapshot("live", KL_READINGS));
    button(LOCATE).focus();
    fireEvent.click(button(LOCATE));
    await answer();
    expect(heading()).toHaveTextContent("Probably near you: Kuala Lumpur");
    const said = screen.getByText(new RegExp(message));
    expect(said).toBeVisible();
    expect(said.closest("[role=status]")).not.toBeNull();
    expect(said).not.toHaveTextContent(/map/);
    expect(screen.getByRole("link", { name: "Choose a place" })).toHaveAttribute("href", "/places");
    expect(button(LOCATE)).toHaveFocus();
    expect(stored()).toBeNull();
  });

  it("keeps the place when the boundary cannot be checked", async () => {
    vi.mocked(fetch).mockResolvedValue({ ok: false } as Response);
    await open(testSnapshot("live", KL_READINGS));
    fireEvent.click(button(LOCATE));
    await found(...NEAR_KLANG);
    expect(heading()).toHaveTextContent("Probably near you: Kuala Lumpur");
    expect(screen.getByText(/couldn't check whether you are in Malaysia/)).toBeVisible();
    expect(stored()).toBeNull();
  });

  it("explains itself in Malay", async () => {
    localStorage.setItem("jerebu-language", "bm");
    await open(testSnapshot("live", KL_READINGS));
    fireEvent.click(button("Gunakan lokasi tepat saya"));
    expect(button("Batal")).toBeVisible();
    await refused(1);
    expect(screen.getByText(/^Pelayar anda menyekat lokasi anda/)).toBeVisible();
    expect(screen.getByRole("link", { name: "Pilih tempat" })).toBeVisible();
  });
});

describe("the last place", () => {
  const last = '{"kind":"near-me","regionId":"selangor"}';

  it("moves to the nearest station by itself when the browser already allows it", async () => {
    allow(async () => ({ state: "granted" }));
    store(last);
    await open(testSnapshot("live", KL_READINGS));
    expect(heading()).toHaveTextContent(/^Last place: Selangor$/);
    await waitFor(() => expect(answers).toHaveLength(1));
    const { center } = REGIONS.find(({ id }) => id === "kuala-lumpur")!;
    await found(...center);
    expect(heading()).toHaveTextContent(/^Nearest station:/);
    expect(stored()).toBe('{"kind":"near-me","regionId":"kuala-lumpur"}');
    expect(document.body).toHaveFocus();
  });

  it("stays, without a message or the guess, when that fails", async () => {
    allow(async () => ({ state: "granted" }));
    store(last);
    await open(testSnapshot("live", KL_READINGS));
    await waitFor(() => expect(answers).toHaveLength(1));
    await refused(3);
    expect(heading()).toHaveTextContent(/^Last place: Selangor$/);
    expect(screen.queryByText(/took too long/)).toBeNull();
    expect(screen.queryByText(/Probably near you/)).toBeNull();
    expect(button(LOCATE)).toBeVisible();
  });

  it.each([
    ["is still to be asked for", async () => ({ state: "prompt" })],
    ["is denied", async () => ({ state: "denied" })],
    ["cannot be read", () => Promise.reject(new TypeError("unsupported"))],
  ])("does not ask by itself when the permission %s", async (_, query) => {
    allow(query);
    store(last);
    await open(testSnapshot("live", KL_READINGS));
    await act(async () => {});
    expect(answers).toHaveLength(0);
    expect(heading()).toHaveTextContent(/^Last place: Selangor$/);
  });

  it("does not ask by itself for a chosen place or a guess", async () => {
    allow(async () => ({ state: "granted" }));
    await open(testSnapshot("live", KL_READINGS));
    cleanup();
    store('{"kind":"region","regionId":"selangor"}');
    await open(testSnapshot("live", KL_READINGS));
    await act(async () => {});
    expect(answers).toHaveLength(0);
  });

  it("does not ask by itself once the visitor has moved to another place", async () => {
    let answer!: (status: { state: string }) => void;
    allow(() => new Promise((resolve) => (answer = resolve)));
    store(last);
    await open(testSnapshot("live", KL_READINGS));
    fireEvent.click(button(/^Next place/));
    await act(async () => answer({ state: "granted" }));
    expect(answers).toHaveLength(0);
  });
});

describe("the slim bar", () => {
  class Observer {
    static all: Observer[] = [];
    target?: Element;
    constructor(private callback: IntersectionObserverCallback) {
      Observer.all.push(this);
    }
    observe(target: Element) {
      this.target = target;
    }
    disconnect() {
      this.target = undefined;
    }
    report(isIntersecting: boolean, bottom: number) {
      const entry = { isIntersecting, target: this.target, boundingClientRect: { bottom } };
      this.callback([entry as unknown as IntersectionObserverEntry], this as never);
    }
  }
  const scrolled = (inView: boolean, bottom: number) =>
    act(() =>
      Observer.all
        .filter(({ target }) => target === screen.getByTestId("reading"))
        .forEach((observer) => observer.report(inView, bottom)),
    );

  it("repeats place, number and level once the reading has scrolled away above", async () => {
    vi.stubGlobal("IntersectionObserver", Observer);
    await open(testSnapshot("live", KL_READINGS));
    const bar = screen.getByTestId("slim-bar");
    // Only the name, which a narrow phone would otherwise cut off.
    expect(bar).toHaveTextContent(/^Kuala Lumpur/);
    expect(bar).toHaveTextContent("81 AQI");
    expect(bar).toHaveTextContent("Moderate");
    expect(bar).toHaveAttribute("aria-hidden", "true");
    expect(within(bar).queryByRole("button", { hidden: true })).toBeNull();
    expect(within(bar).queryByRole("link", { hidden: true })).toBeNull();
    expect(bar).not.toHaveAttribute("data-shown");
    scrolled(false, 900);
    expect(bar).not.toHaveAttribute("data-shown");
    scrolled(false, -20);
    expect(bar).toHaveAttribute("data-shown");
    scrolled(true, 200);
    expect(bar).not.toHaveAttribute("data-shown");
  });
});
