// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { useEffect, useState, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { summarizeRegion } from "@/lib/domain";
import type { Theme } from "@/lib/levels";
import { MAP_COLORS, regionFill } from "@/lib/map-colors";
import { FADED } from "@/lib/region-strength";
import type { HomePlace } from "@/lib/place";
import { useNearMe } from "@/lib/use-near-me";
import type { Opening } from "./map/map-opening";
import type { WindController } from "./wind/controls";
import { MalaysiaMap } from "./malaysia-map";
import { NearMeButton, NearMeCard, type NearMeController } from "./near-me";
import { KL_READINGS, testSnapshot } from "./test-snapshots";

type Paint = Record<string, unknown>;
type Layer = {
  data: { features: { properties: { regionId: string; level: string } }[] };
  fillPaint: Paint | false;
  linePaint: Paint;
  interactive?: boolean;
};

const captured = vi.hoisted(() => ({
  layers: {} as Record<string, Layer>,
  mounts: 0,
  showValues: false,
  strengths: {} as Record<string, number>,
  delays: undefined as Record<string, number> | undefined,
  opening: null as Opening | null,
  names: {} as { arriving?: string; marked?: object },
  hidden: [] as string[],
  lifted: null as string | null,
  card: undefined as ReactNode,
  dots: null as null | { stations: { id: string }[]; hiddenIds?: Set<string>; ring: unknown },
  map: null as object | null,
  fails: false,
  push: vi.fn(),
  gestures: null as null | { cooperativeGestures: boolean; locale: Record<string, string> },
}));
vi.mock("next/navigation", () => ({ useRouter: () => ({ push: captured.push }) }));
vi.mock("next/dynamic", () => ({ default: () => () => null }));
vi.mock("./ui/map", () => ({
  Map: ({
    children,
    cooperativeGestures,
    locale,
  }: {
    children: ReactNode;
    cooperativeGestures: boolean;
    locale: Record<string, string>;
  }) => {
    if (captured.fails) throw new Error("no WebGL");
    useEffect(() => {
      captured.mounts++;
    }, []);
    captured.gestures = { cooperativeGestures, locale };
    return <div>{children}</div>;
  },
  MapGeoJSON: ({ id, ...layer }: Layer & { id: string }) => {
    captured.layers[id] = layer;
    return null;
  },
  MapMarker: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  MarkerContent: ({ children }: { children: ReactNode }) => <div>{children}</div>,
  useMap: () => ({ map: captured.map, isLoaded: captured.map !== null }),
}));
vi.mock("./map/region-strength", () => ({
  RegionStrength: ({ target, delays }: Record<"target" | "delays", Record<string, number>>) => {
    captured.strengths = target;
    captured.delays = delays;
    return null;
  },
}));
// The clock of the opening needs a map that draws. A test moves it on by hand.
vi.mock("./map/map-opening", async (original) => ({
  ...(await original<typeof import("./map/map-opening")>()),
  MapOpening: ({ opening }: { opening: Opening }) => {
    captured.opening = opening;
    return null;
  },
}));
vi.mock("./map/region-lift", () => ({
  RegionLift: ({ regionId }: { regionId: string | null }) => {
    captured.lifted = regionId;
    return null;
  },
  FingerLift: () => <i data-testid="finger-lift" />,
}));
vi.mock("./map/station-dots", () => ({
  StationDots: (props: NonNullable<typeof captured.dots>) => {
    captured.dots = props;
    return null;
  },
}));
vi.mock("./map-region-labels", () => ({
  MapRegionLabels: ({
    showValues,
    hiddenIds,
    card,
    arriving,
    marked,
  }: {
    showValues: boolean;
    hiddenIds: Set<string>;
    card?: ReactNode;
    arriving?: string;
    marked?: object;
  }) => {
    captured.names = { arriving, marked };
    captured.showValues = showValues;
    captured.hidden = [...hiddenIds];
    captured.card = card;
    return <span data-testid="region-labels" />;
  },
}));
const geography = JSON.parse(readFileSync("public/data/malaysia-regions.geojson", "utf8"));
beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  captured.layers = {};
  captured.opening = null;
  captured.mounts = 0;
  captured.showValues = false;
  captured.map = null;
  captured.dots = null;
  captured.fails = false;
  vi.stubGlobal("fetch", vi.fn().mockResolvedValue({ ok: true, json: async () => geography }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

const FAILED = <p>Coordinates only</p>;
/** What a region is painted with, read from the paint and data the map was given. */
function fills() {
  const { data, fillPaint } = captured.layers.regions;
  const paint = (fillPaint as Paint)["fill-color"];
  if (typeof paint === "string")
    return Object.fromEntries(data.features.map(({ properties }) => [properties.regionId, paint]));
  // From the ground at no strength to the region's own colour at full strength.
  const [, , strength, none, ground, full, color] = paint as unknown[];
  expect([strength, none, full]).toEqual([["coalesce", ["feature-state", "show"], 1], 0, 1]);
  expect([MAP_COLORS.light.ground, MAP_COLORS.dark.ground]).toContain(ground);
  return Object.fromEntries(
    data.features.map(({ properties: { regionId, level } }) => {
      const [, , ...pairs] = color as unknown[];
      const at = pairs.indexOf(level);
      return [regionId, at < 0 ? pairs.at(-1) : pairs[at + 1]];
    }),
  );
}
const ready = () => waitFor(() => expect(captured.layers.regions.data.features).toHaveLength(16));
const summary = (regionId: string, value: number | null) => ({
  ...summarizeRegion(regionId, [], [], "2026-09-21T04:00:00Z"),
  value,
});

describe.each(["light", "dark"] as Theme[])("in the %s theme", (theme) => {
  it.each(["MY_IPU", "WAQI_AQI"])(
    "colours %s levels in the air and combined modes, and none in wind only",
    async (scale) => {
      const map = (mode: "air" | "wind" | "combined") => (
        <MalaysiaMap
          theme={theme}
          fallback={FAILED}
          summaries={[summary("selangor", 75), summary("labuan", 0)]}
          indexScale={scale}
          wind={{ preferences: { mode } } as WindController}
        />
      );
      const view = render(map("air"));
      await ready();
      for (const mode of ["air", "combined"] as const) {
        view.rerender(map(mode));
        expect(fills()).toMatchObject({
          selangor: regionFill("moderate", theme, mode),
          labuan: regionFill("good", theme, mode),
          sabah: regionFill("none", theme, mode),
        });
        expect(captured.showValues).toBe(true);
      }
      view.rerender(map("wind"));
      expect(new Set(Object.values(fills()))).toEqual(new Set([MAP_COLORS[theme].windLand]));
      expect(captured.showValues).toBe(false);
    },
  );
});

it("has the dots of all stations in the views of the country, and none where nothing explains them", async () => {
  const stations = [
    { id: "klang", regionId: "selangor", name: "Klang", coordinates: [101, 3] as [number, number] },
  ];
  const ring = { ids: new Set(["klang"]), key: "opened" };
  const map = (props: object) => (
    <MalaysiaMap
      theme="light"
      fallback={FAILED}
      summaries={[summary("selangor", 75), summary("labuan", 0)]}
      dots={{ stations, fresh: new Set(["klang"]), ring }}
      {...props}
    />
  );
  const view = render(map({}));
  await ready();
  expect(captured.dots).toMatchObject({ stations, ring });
  view.rerender(map({ lit: "good" }));
  expect(captured.dots!.hiddenIds).toContain("selangor");
  view.rerender(map({ regionId: "selangor" }));
  expect(captured.dots!.stations).toEqual([]);
  view.rerender(map({ wind: { preferences: { mode: "wind" } } as WindController }));
  expect(captured.dots!.stations).toEqual([]);
  view.rerender(map({ wind: { preferences: { mode: "combined" } } as WindController }));
  expect(captured.dots!.stations).toEqual(stations);
});

describe("the opening", () => {
  const GUESS: HomePlace = { kind: "region", regionId: "selangor", how: "guess" };
  const stations = [
    { id: "klang", regionId: "selangor", name: "Klang", coordinates: [101, 3] as [number, number] },
  ];
  const map = (props: object = {}) => (
    <MalaysiaMap
      theme="light"
      fallback={FAILED}
      summaries={[summary("selangor", 75), summary("sabah", 20)]}
      home={GUESS}
      dots={{ stations, fresh: new Set(["klang"]), ring: null }}
      onHover={() => {}}
      onSelect={() => {}}
      {...props}
    />
  );
  const go = (step: Opening["step"]) => act(() => captured.opening!.go(step));
  const shell = () => screen.getByTestId("map-shell").getAttribute("data-opening");
  const outlined = () =>
    captured.layers.selected.data.features.map(({ properties }) => properties.regionId);

  it("starts with the ground alone, without dots, and does not take the pointer yet", async () => {
    render(map());
    await ready();
    expect(shell()).toBe("playing");
    expect(new Set(Object.values(captured.strengths))).toEqual(new Set([0]));
    expect(Object.keys(captured.strengths)).toHaveLength(16);
    expect(captured.dots!.stations).toEqual([]);
    expect(captured.names.arriving).toBe("waiting");
    expect(captured.layers.regions.interactive).toBe(false);
  });

  it("brings the regions with their names, then the dots with their ring", async () => {
    render(map());
    await ready();
    go("entrance");
    expect(captured.strengths.selangor).toBe(1);
    expect(captured.delays!.perlis).toBeLessThan(captured.delays!.johor);
    expect(captured.names.arriving).toBe("coming");
    expect(captured.dots!.stations).toEqual([]);
    go("ring");
    expect(captured.delays).toBeUndefined();
    expect(captured.names.arriving).toBeUndefined();
    expect(captured.dots).toMatchObject({
      stations,
      ring: { key: "opened", ids: new Set(["klang"]) },
    });
    go("flight");
    expect(captured.dots!.ring).toBeNull();
    expect(shell()).toBe("playing");
  });

  it("ends with the visitor's region outlined and named as a guess, but not open or lifted", async () => {
    const view = render(map());
    await ready();
    go("flight");
    expect(outlined()).toEqual([]);
    act(() => captured.opening!.land());
    expect(shell()).toBe("done");
    expect(outlined()).toEqual(["selangor"]);
    expect(captured.names.marked).toEqual({ regionId: "selangor", guess: true });
    expect(captured.lifted).toBeNull();
    expect(new Set(Object.values(captured.strengths))).toEqual(new Set([1]));
    expect(captured.layers.regions.interactive).toBe(true);
    // Its name stays while the colour key fades the region.
    view.rerender(map({ lit: "good" }));
    expect(captured.hidden).not.toContain("selangor");
    view.rerender(map({ highlightedId: "sabah" }));
    expect(outlined()).toEqual(["sabah"]);
    view.rerender(map());
    expect(outlined()).toEqual([]);
    expect(captured.names.marked).toBeUndefined();
  });

  it("does not call a chosen region a guess", async () => {
    render(map({ home: { ...GUESS, how: "chosen" } }));
    await ready();
    go("flight");
    act(() => captured.opening!.land());
    expect(captured.names.marked).toEqual({ regionId: "selangor", guess: false });
  });

  it("lets a new reading ring as well", async () => {
    const ring = { ids: new Set(["klang"]), key: "2026-09-21T05:00:00Z" };
    render(map({ dots: { stations, fresh: new Set(["klang"]), ring } }));
    await ready();
    go("ring");
    expect(captured.dots!.ring).toBe(ring);
  });

  it("is not there on a map without a place to go to", async () => {
    render(map({ home: undefined }));
    await ready();
    expect(shell()).toBe("done");
    expect(captured.strengths.selangor).toBe(1);
    expect(captured.layers.regions.interactive).toBe(true);
  });
});

it("fades the regions at other levels, with their names, except the one that is open", async () => {
  const map = (props: object) => (
    <MalaysiaMap
      theme="light"
      fallback={FAILED}
      summaries={[summary("selangor", 75), summary("labuan", 0), summary("sabah", 20)]}
      {...props}
    />
  );
  const view = render(map({}));
  await ready();
  expect(new Set(Object.values(captured.strengths))).toEqual(new Set([1]));
  expect(captured.hidden).toEqual([]);
  view.rerender(map({ lit: "good" }));
  expect(captured.strengths).toMatchObject({ labuan: 1, sabah: 1, selangor: FADED, johor: FADED });
  expect(captured.hidden).toHaveLength(14);
  expect(captured.hidden).not.toContain("labuan");
  view.rerender(map({ lit: "good", regionId: "selangor", highlightedId: "selangor" }));
  expect(captured.strengths.selangor).toBe(FADED);
  expect(captured.hidden).toHaveLength(13);
  expect(captured.hidden).not.toContain("selangor");
  // A region that is pointed at shows in full, and with its name.
  view.rerender(map({ lit: "good", highlightedId: "johor" }));
  expect(captured.strengths.johor).toBe(1);
  expect(captured.hidden).not.toContain("johor");
});

it("lifts the region that is pointed at and gives its name the card, but not an open one", async () => {
  const map = (props: object) => (
    <MalaysiaMap theme="light" fallback={FAILED} summaries={[]} onHover={vi.fn()} {...props} />
  );
  const view = render(map({}));
  await ready();
  expect(captured.lifted).toBeNull();
  view.rerender(map({ highlightedId: "johor", card: "A card" }));
  expect(captured.lifted).toBe("johor");
  expect(captured.card).toBe("A card");
  screen.getByTestId("finger-lift");
  view.rerender(map({ regionId: "johor", highlightedId: "johor" }));
  expect(captured.lifted).toBeNull();
});

it("changes the theme on the same map", async () => {
  const summaries = [summary("selangor", 75)];
  const map = (theme: Theme) => (
    <MalaysiaMap theme={theme} fallback={FAILED} summaries={summaries} regionId="selangor" />
  );
  const view = render(map("light"));
  await ready();
  const { data } = captured.layers.regions;
  expect(captured.layers.selected.linePaint["line-color"]).toBe(MAP_COLORS.light.selected);
  view.rerender(map("dark"));
  expect(fills().selangor).toBe(regionFill("moderate", "dark", "air"));
  expect(captured.layers.regions.linePaint["line-color"]).toBe(MAP_COLORS.dark.outline);
  expect(captured.layers.selected.linePaint["line-color"]).toBe(MAP_COLORS.dark.selected);
  // The same shapes: only the paint is new.
  expect(captured.layers.regions.data).toBe(data);
  expect(captured.mounts).toBe(1);
});

it.each([
  { width: 1440, panel: [360, 500], room: { right: 360, bottom: 0 } },
  { width: 1024, panel: [360, 400], room: { right: 360, bottom: 0 } },
  { width: 390, panel: [374, 220], room: { right: 0, bottom: 220 } },
  { width: 390, panel: null, room: { right: 0, bottom: 0 } },
])(
  "fits a region beside or above its panel $panel at $width px, and again on reset",
  async (given) => {
    const { width, panel, room } = given;
    vi.stubGlobal("innerWidth", width);
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const container = document.createElement("div");
    Object.defineProperty(container, "clientWidth", { value: width });
    const fitBounds = vi.fn();
    captured.map = {
      getContainer: () => container,
      fitBounds,
      stop: vi.fn(),
      resize: vi.fn(),
      on: vi.fn(),
      off: vi.fn(),
      once: vi.fn(),
      touchZoomRotate: { disableRotation: vi.fn() },
      keyboard: { disableRotation: vi.fn() },
    };
    render(
      <>
        {panel && (
          <aside
            data-map-panel
            ref={(element) => {
              if (!element) return;
              Object.defineProperty(element, "offsetWidth", { value: panel[0] });
              Object.defineProperty(element, "offsetHeight", { value: panel[1] });
            }}
          />
        )}
        <MalaysiaMap theme="light" fallback={FAILED} summaries={[]} regionId="sabah" />
      </>,
    );
    await waitFor(() => expect(fitBounds).toHaveBeenCalledTimes(1));
    const entry = fitBounds.mock.calls[0];
    const { padding } = entry[1];
    expect(padding.right).toBeGreaterThan(room.right);
    expect(padding.right).toBeLessThan(room.right + 130);
    expect(padding.bottom).toBeGreaterThan(room.bottom);
    expect(padding.bottom).toBeLessThan(room.bottom + 130);
    fireEvent.click(screen.getByRole("button", { name: "Reset view" }));
    const reset = fitBounds.mock.lastCall!;
    expect(reset[0]).toEqual(entry[0]);
    expect(reset[1].padding).toEqual(entry[1].padding);
    expect(reset[1].maxZoom).toBe(entry[1].maxZoom);
    expect(reset[1]).toMatchObject({ bearing: 0, pitch: 0, duration: 0 });
  },
);

describe("the whole country", () => {
  const WIDE = 1440;
  const PANEL = 360;
  let listeners: Record<string, ((event: object) => void)[]>;
  let fitBounds: ReturnType<typeof vi.fn>;
  let easeTo: ReturnType<typeof vi.fn>;
  let jumpTo: ReturnType<typeof vi.fn>;
  let width: number;
  let measured: (() => void)[];
  const location = { state: { phase: "locating", intent: 1 } } as NearMeController;

  const PUTRAJAYA: HomePlace = { kind: "region", regionId: "putrajaya", how: "guess" };
  type View = {
    panel?: "list" | "region" | "near-me";
    regionId?: string;
    home?: HomePlace;
    location?: NearMeController;
  };
  const emit = (name: string) => act(() => listeners[name].forEach((listener) => listener({})));
  const page = ({ panel, regionId, home, location: nearMe }: View) => (
    <>
      {(panel === "list" || panel === "region") && <aside data-map-panel />}
      {panel === "near-me" && <NearMeCard controller={location} />}
      <MalaysiaMap
        theme="light"
        fallback={FAILED}
        summaries={[]}
        panel={panel}
        regionId={regionId}
        home={home}
        location={nearMe}
      />
    </>
  );
  async function open(view: View = {}, reduced = false) {
    vi.stubGlobal("matchMedia", () => ({
      matches: reduced,
      addEventListener() {},
      removeEventListener() {},
    }));
    const { rerender } = render(page(view));
    await waitFor(() => expect(fitBounds).toHaveBeenCalled());
    const first = fitBounds.mock.calls[0];
    fitBounds.mockClear();
    return { first, show: (next: View) => rerender(page(next)) };
  }
  const right = () => fitBounds.mock.lastCall![1].padding.right;
  /** Whether the opening is over, and the region that it has marked. */
  const over = () => [
    screen.getByTestId("map-shell").getAttribute("data-opening"),
    (captured.names.marked as { regionId: string } | undefined)?.regionId,
  ];
  const press = (name: string) => fireEvent.click(screen.getByRole("button", { name }));
  /** Gives the map another width, as a turned phone does. */
  const turn = (to: number) => {
    width = to;
    act(() => measured.forEach((observer) => observer()));
  };

  beforeEach(() => {
    sessionStorage.clear();
    listeners = {};
    width = WIDE;
    measured = [];
    fitBounds = vi.fn();
    easeTo = vi.fn();
    jumpTo = vi.fn();
    vi.stubGlobal(
      "ResizeObserver",
      class {
        constructor(private callback: () => void) {}
        observe() {
          measured.push(this.callback);
        }
        disconnect() {
          measured = measured.filter((observer) => observer !== this.callback);
        }
      },
    );
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(PANEL);
    const container = document.createElement("div");
    Object.defineProperty(container, "clientWidth", { get: () => width });
    Object.defineProperty(container, "clientHeight", { value: 600 });
    captured.map = {
      style: {},
      getContainer: () => container,
      fitBounds,
      easeTo,
      jumpTo,
      zoomIn: vi.fn(),
      stop: vi.fn(),
      resize: () => listeners.resize?.forEach((listener) => listener({})),
      on: (name: string, listener: (event: object) => void) =>
        (listeners[name] ??= []).push(listener),
      off: vi.fn(),
      once: vi.fn(),
      getCenter: () => ({ toArray: () => [109, 4], distanceTo: () => 0 }),
      getZoom: () => 5,
      getPadding: () => ({}),
      touchZoomRotate: { disableRotation: vi.fn() },
      keyboard: { disableRotation: vi.fn() },
    };
  });
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("stays clear of the card of Near me", async () => {
    await open({ panel: "near-me" });
    press("All Malaysia");
    expect(right()).toBeGreaterThan(PANEL);
  });

  it("flies to the visitor's region with its neighbours, and marks it on arrival", async () => {
    const { first } = await open({ home: PUTRAJAYA });
    act(() => captured.opening!.go("flight"));
    const [bounds, options] = fitBounds.mock.lastCall!;
    const [[west, south], [east, north]] = bounds as [[number, number], [number, number]];
    expect([east - west, north - south].map((part) => part.toFixed(2))).toEqual(["3.20", "3.20"]);
    expect((west + east) / 2).toBeCloseTo(101.69, 1);
    expect(options).toMatchObject({ duration: 1700, padding: first[1].padding });
    expect(over()).toEqual(["playing", undefined]);
    emit("moveend");
    expect(over()).toEqual(["done", "putrajaya"]);
    press("Zoom in");
    expect(over()).toEqual(["done", "putrajaya"]);
    press("Peninsular Malaysia");
    expect(over()).toEqual(["done", undefined]);
  });

  it("stops where it is when the visitor touches the page during the flight", async () => {
    await open({ home: PUTRAJAYA });
    act(() => captured.opening!.go("flight"));
    const { stop } = captured.map as { stop: ReturnType<typeof vi.fn> };
    stop.mockClear();
    fireEvent.pointerDown(document.body);
    expect(stop).toHaveBeenCalled();
    expect(over()).toEqual(["done", undefined]);
  });

  it("loses the mark to the card of Near me", async () => {
    const { show } = await open({ home: PUTRAJAYA });
    act(() => captured.opening!.go("flight"));
    emit("moveend");
    expect(over()).toEqual(["done", "putrajaya"]);
    show({ home: PUTRAJAYA, location });
    expect(over()).toEqual(["done", undefined]);
  });

  it("goes beside the list, and back when it closes", async () => {
    const { first, show } = await open();
    expect(first[1].padding.right).toBeLessThan(130);
    show({ panel: "list" });
    expect(right()).toBeGreaterThan(PANEL);
    expect(fitBounds.mock.lastCall![1].duration).toBeGreaterThan(0);
    show({});
    expect(fitBounds).toHaveBeenCalledTimes(2);
    expect(fitBounds.mock.lastCall![0]).toEqual(first[0]);
    expect(right()).toBe(first[1].padding.right);
  });

  it("jumps with reduced motion", async () => {
    const { show } = await open({}, true);
    show({ panel: "list" });
    expect(fitBounds.mock.lastCall![1].duration).toBe(0);
  });

  it.each([
    ["dragged it", () => listeners.movestart.forEach((on) => on({ originalEvent: {} }))],
    ["zoomed in", () => press("Zoom in")],
    ["asked for the peninsula", () => press("Peninsular Malaysia")],
  ])("stays where it is when the visitor has %s", async (_, move) => {
    const { show } = await open();
    move();
    fitBounds.mockClear();
    show({ panel: "list" });
    show({});
    turn(390);
    turn(WIDE);
    expect(fitBounds).not.toHaveBeenCalled();
    press("All Malaysia");
    show({ panel: "list" });
    expect(right()).toBeGreaterThan(PANEL);
  });

  it("is whole again after a region chosen from the list is closed", async () => {
    const { first, show } = await open();
    show({ panel: "list" });
    show({ panel: "region", regionId: "sabah" });
    show({});
    expect(easeTo).not.toHaveBeenCalled();
    expect(fitBounds.mock.lastCall![0]).toEqual(first[0]);
    expect(right()).toBe(first[1].padding.right);
  });

  it.each([undefined, "sabah"])(
    "is fitted again to another width, with %s open",
    async (regionId) => {
      const { first } = await open({ regionId, panel: regionId ? "region" : undefined });
      turn(390);
      expect(fitBounds.mock.lastCall![0]).toEqual(first[0]);
      expect(right()).not.toBe(first[1].padding.right);
      expect(jumpTo).not.toHaveBeenCalled();
    },
  );

  it.each([undefined, "sabah"])(
    "keeps the middle of a moved view in the free part of another width, with %s open",
    async (regionId) => {
      await open({ regionId, panel: regionId ? "region" : undefined });
      press("Zoom in");
      fitBounds.mockClear();
      turn(390);
      expect(fitBounds).not.toHaveBeenCalled();
      expect(jumpTo).toHaveBeenCalledOnce();
      expect(Object.keys(jumpTo.mock.lastCall![0])).toEqual(["padding"]);
      expect(jumpTo.mock.lastCall![0].padding.right).toBeLessThan(100);
      press("Reset view");
      turn(844);
      expect(fitBounds).toHaveBeenCalledTimes(2);
    },
  );

  it("comes back from a region to the view the visitor had moved to, on a turned phone too", async () => {
    const { show } = await open();
    press("Zoom in");
    show({ panel: "region", regionId: "sabah" });
    turn(390);
    fitBounds.mockClear();
    show({});
    expect(easeTo.mock.lastCall![0]).toMatchObject({ center: [109, 4], zoom: 5 });
    expect(easeTo.mock.lastCall![0].padding.right).toBeLessThan(100);
    turn(844);
    expect(fitBounds).not.toHaveBeenCalled();
  });

  it("does not move for Near me itself, but takes the place of a card or list that goes", async () => {
    const { show } = await open();
    show({ panel: "near-me" });
    show({});
    expect(fitBounds).not.toHaveBeenCalled();
    show({ panel: "list" });
    show({ panel: "near-me" });
    expect(fitBounds).toHaveBeenCalledTimes(1);
    show({});
    expect(right()).toBeLessThan(130);
  });

  describe.each([
    ["with reduced motion", true],
    ["with normal motion", false],
  ])("after Near me found a station, %s", (_, reduced) => {
    const snapshot = testSnapshot("demo", KL_READINGS);
    /** Near me itself, in the page: only the map is a double. */
    function Page({ panel: given, regionId, listFirst = false }: View & { listFirst?: boolean }) {
      const controller = useNearMe(snapshot);
      const [listed, setListed] = useState(listFirst);
      const panel = listed ? "list" : given;
      const near = controller.state.phase !== "idle";
      return (
        <>
          <NearMeButton controller={controller} onBeforeLocate={() => setListed(false)} />
          {panel ? <aside data-map-panel /> : <NearMeCard controller={controller} />}
          <MalaysiaMap
            theme="light"
            fallback={FAILED}
            summaries={[]}
            location={controller}
            panel={panel ?? (near ? "near-me" : undefined)}
            regionId={regionId}
          />
        </>
      );
    }
    let flight: unknown[];
    /** The page once the map has flown to the station. */
    async function found(listFirst = false) {
      let moving = false;
      const emit = (name: string, event: object) =>
        [...(listeners[name] ?? [])].forEach((listener) => listener(event));
      Object.assign(captured.map!, {
        off: (name: string, listener: (event: object) => void) => {
          listeners[name] = (listeners[name] ?? []).filter((other) => other !== listener);
        },
        isMoving: () => moving,
      });
      // As in MapLibre: a move without a duration starts and ends inside the call.
      fitBounds.mockImplementation((_bounds, { duration }, data) => {
        emit("movestart", { ...data });
        moving = duration > 0;
        if (!moving) emit("moveend", { ...data });
      });
      vi.stubGlobal("matchMedia", () => ({
        matches: reduced,
        addEventListener() {},
        removeEventListener() {},
      }));
      Object.defineProperty(navigator, "geolocation", {
        configurable: true,
        value: {
          getCurrentPosition: (success: PositionCallback) =>
            success({
              coords: { longitude: 101.69, latitude: 3.14, accuracy: 20 },
            } as GeolocationPosition),
        },
      });
      const { rerender } = render(<Page listFirst={listFirst} />);
      await waitFor(() => expect(fitBounds).toHaveBeenCalled());
      fitBounds.mockClear();
      press("Near me");
      await waitFor(() => expect(fitBounds).toHaveBeenCalledOnce());
      if (moving) act(() => emit("moveend", {}));
      await waitFor(() => expect(screen.getByText(/Measured at/)).toBeTruthy());
      flight = fitBounds.mock.lastCall!;
      fitBounds.mockClear();
      return (next: View) => rerender(<Page {...next} />);
    }

    it("keeps the view when the list opens and closes", async () => {
      const show = await found();
      show({ panel: "list" });
      show({});
      expect(fitBounds).not.toHaveBeenCalled();
    });

    it("shows the same two places again at another width", async () => {
      await found();
      turn(390);
      expect(fitBounds).toHaveBeenCalledOnce();
      expect(fitBounds.mock.lastCall![0]).toEqual(flight[0]);
      expect(fitBounds.mock.lastCall![1].duration).toBe(0);
    });

    it("stays where the visitor has gone since, at another width", async () => {
      await found();
      Object.assign(captured.map!, { getZoom: () => 7 });
      turn(390);
      expect(fitBounds).not.toHaveBeenCalled();
      expect(jumpTo).toHaveBeenCalledOnce();
    });

    it("keeps the view when the card closes, with the list open before", async () => {
      await found(true);
      press("Dismiss location result");
      expect(screen.queryByText(/Measured at/)).toBeNull();
      expect(fitBounds).not.toHaveBeenCalled();
    });

    it("comes back to the view after a region", async () => {
      const show = await found();
      show({ panel: "region", regionId: "selangor" });
      fitBounds.mockClear();
      show({});
      expect(fitBounds).not.toHaveBeenCalled();
      expect(easeTo).toHaveBeenCalledOnce();
      expect(easeTo.mock.lastCall![0]).toMatchObject({ center: [109, 4], zoom: 5 });
    });
  });
});

describe("the stations of an open region", () => {
  /** How many pixels a degree takes. */
  let scale: number;
  let zoom: number;
  let easeTo: ReturnType<typeof vi.fn>;
  const at = (id: string, x: number, y: number) => ({
    id,
    name: id,
    regionId: "sabah",
    coordinates: [100 + x / 100, 5 - y / 100] as [number, number],
  });
  /** At 100 pixels a degree these are the middles of the marks: two that share a place, and one alone. */
  const STATIONS = [at("first", 200, 200), at("second", 203, 204), at("alone", 260, 200)];
  const press = (name: string, x: number, y: number, detail = 1) =>
    fireEvent.click(screen.getByRole("button", { name }), { clientX: x, clientY: y, detail });

  beforeEach(async () => {
    scale = 100;
    zoom = 7;
    easeTo = vi.fn();
    captured.push.mockClear();
    vi.stubGlobal("matchMedia", () => ({
      matches: true,
      addEventListener() {},
      removeEventListener() {},
    }));
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    const container = document.createElement("div");
    Object.defineProperty(container, "clientWidth", { value: 1440 });
    Object.defineProperty(container, "clientHeight", { value: 700 });
    captured.map = {
      getContainer: () => container,
      project: ([lng, lat]: [number, number]) => ({ x: (lng - 100) * scale, y: (5 - lat) * scale }),
      getZoom: () => zoom,
      getMaxZoom: () => 13,
      getPadding: () => ({}),
      getCenter: () => ({ toArray: () => [109, 4] }),
      easeTo,
      ...Object.fromEntries(
        ["fitBounds", "stop", "resize", "on", "off", "once"].map((name) => [name, vi.fn()]),
      ),
      touchZoomRotate: { disableRotation: vi.fn() },
      keyboard: { disableRotation: vi.fn() },
    };
    render(
      <MalaysiaMap
        theme="light"
        fallback={FAILED}
        summaries={[]}
        regionId="sabah"
        stations={STATIONS}
      />,
    );
    await ready();
  });

  it.each(["first", "second"])(
    "moves in on two that share a place when %s is pressed",
    async (name) => {
      press(name, 203, 204);
      expect(captured.push).not.toHaveBeenCalled();
      expect(easeTo).toHaveBeenCalledOnce();
      const [camera] = easeTo.mock.lastCall!;
      expect(camera.center[0]).toBeCloseTo(102.015);
      expect(camera.center[1]).toBeCloseTo(2.98);
      // They were 5 pixels apart, and a mark takes 44.
      expect(5 * 2 ** (camera.zoom - 7)).toBeGreaterThan(44);
      expect(camera.zoom).toBeLessThan(13);
      expect(camera).toMatchObject({ duration: 0, bearing: 0, pitch: 0 });
    },
  );

  it("opens one that has its place to itself", () => {
    press("alone", 262, 203);
    expect(easeTo).not.toHaveBeenCalled();
    expect(captured.push).toHaveBeenCalledExactlyOnceWith("/station/alone");
  });

  it("opens the one nearest to the press when the map cannot come closer", () => {
    zoom = 13;
    // The second mark lies over the first and takes every press on both.
    press("second", 199, 199);
    expect(captured.push).toHaveBeenLastCalledWith("/station/first");
    press("second", 205, 206);
    expect(captured.push).toHaveBeenLastCalledWith("/station/second");
    expect(easeTo).not.toHaveBeenCalled();
  });

  it("opens the one with the focus from the keyboard or a screen reader", () => {
    press("first", 0, 0, 0);
    expect(easeTo).not.toHaveBeenCalled();
    expect(captured.push).toHaveBeenCalledExactlyOnceWith("/station/first");
  });

  it.each([
    { what: "two that share a place", name: "second", x: 203, y: 204, detail: 1, closest: false },
    { what: "one alone", name: "alone", x: 262, y: 203, detail: 1, closest: false },
    { what: "one at the closest zoom", name: "second", x: 205, y: 206, detail: 1, closest: true },
    { what: "one from the keyboard", name: "first", x: 0, y: 0, detail: 0, closest: false },
  ])("keeps a press on $what from the map below", ({ name, x, y, detail, closest }) => {
    if (closest) zoom = 13;
    // MapLibre listens for clicks on an element around the marks.
    const below = vi.fn();
    document.body.addEventListener("click", below);
    press(name, x, y, detail);
    document.body.removeEventListener("click", below);
    expect(below).not.toHaveBeenCalled();
    expect(easeTo.mock.calls.length + captured.push.mock.calls.length).toBe(1);
  });

  it("goes to the closest zoom for two at the same place", () => {
    scale = 0;
    press("second", 0, 0);
    expect(easeTo.mock.lastCall![0].zoom).toBe(13);
  });
});

describe("the small map of one station", () => {
  const station = {
    id: "klang",
    name: "Klang",
    regionId: "selangor",
    coordinates: [101.4, 3] as [number, number],
  };

  it("marks the station without linking to the page it is on, and lets the page scroll", async () => {
    localStorage.setItem("jerebu-language", "bm");
    render(
      <MalaysiaMap
        theme="light"
        fallback={FAILED}
        summaries={[]}
        regionId="selangor"
        station={station}
      />,
    );
    expect(await screen.findByRole("img", { name: "Klang" })).toBeTruthy();
    expect(screen.queryByRole("button", { name: "Klang" })).toBeNull();
    // The region's label would cover the station.
    expect(screen.queryByTestId("region-labels")).toBeNull();
    expect(captured.gestures?.cooperativeGestures).toBe(true);
    expect(captured.gestures?.locale["CooperativeGesturesHandler.MobileHelpText"]).toBe(
      "Gunakan dua jari untuk menggerakkan peta",
    );
  });

  it.each(["light", "dark"] as Theme[])(
    "gives every region the same neutral fill in the %s theme, whatever the readings",
    async (theme) => {
      render(
        <MalaysiaMap
          theme={theme}
          fallback={FAILED}
          summaries={[summary("selangor", 0), summary("labuan", 125), summary("perlis", null)]}
          indexScale="WAQI_AQI"
          regionId="selangor"
          station={station}
        />,
      );
      await ready();
      expect(new Set(Object.values(fills()))).toEqual(new Set([MAP_COLORS[theme].stationLand]));
    },
  );

  it("shows the fallback it is given when the map cannot start", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    captured.fails = true;
    render(
      <MalaysiaMap
        theme="light"
        fallback={FAILED}
        summaries={[]}
        regionId="selangor"
        station={station}
      />,
    );
    expect(await screen.findByText("Coordinates only")).toBeTruthy();
    vi.restoreAllMocks();
  });
});
