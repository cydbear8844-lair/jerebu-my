// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LevelId } from "@/lib/levels";
import { FingerLift, RegionLift, type LiftShapes } from "./region-lift";

const { context } = vi.hoisted(() => ({
  context: { map: null as object | null, isLoaded: true, styleLoads: 1 },
}));
vi.mock("@/components/ui/map", () => ({ useMap: () => ({ ...context }) }));

type Listener = (event: object) => void;
/** What the map holds. The outlines belong to other components, which put them there. */
let layers: { id: string; paint: Record<string, unknown> }[];
let sources: Record<string, LiftShapes>;
let listeners: Record<string, Listener[]>;
const map = {
  style: {} as object | null,
  getSource: (id: string) =>
    sources[id] && { setData: (data: LiftShapes) => void (sources[id] = data) },
  addSource: (id: string, { data }: { data: LiftShapes }) => void (sources[id] = data),
  removeSource: (id: string) => void delete sources[id],
  getLayer: (id: string) => layers.find((layer) => layer.id === id),
  addLayer: (layer: (typeof layers)[number], before?: string) => {
    const at = layers.findIndex(({ id }) => id === before);
    layers.splice(at < 0 ? layers.length : at, 0, { ...layer, paint: { ...layer.paint } });
  },
  removeLayer: (id: string) => void (layers = layers.filter((layer) => layer.id !== id)),
  setPaintProperty(id: string, key: string, value: unknown) {
    this.getLayer(id)!.paint[key] = value;
  },
  on: (type: string, ...rest: (string | Listener)[]) =>
    void (listeners[type] ??= []).push(rest.at(-1) as Listener),
  off: (type: string, ...rest: (string | Listener)[]) =>
    void (listeners[type] = listeners[type].filter((item) => item !== rest.at(-1))),
};
const reduce = (reduced: boolean) =>
  vi.stubGlobal("matchMedia", () => ({
    matches: reduced,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

const SHAPES: LiftShapes = {
  type: "FeatureCollection",
  features: (
    [
      ["kuala-lumpur", "very-unhealthy"],
      ["johor", "good"],
      ["selangor", "unhealthy"],
      ["putrajaya", "hazardous"],
    ] as [string, LevelId][]
  ).map(([regionId, level]) => ({
    type: "Feature",
    properties: { regionId, level },
    geometry: { type: "Point", coordinates: [0, 0] },
  })),
};
const STRENGTHS = { "kuala-lumpur": 0.6, johor: 0.6, selangor: 1, putrajaya: 0.6 };
const lift = (regionId: string | null) => (
  <RegionLift
    features={SHAPES}
    regionId={regionId}
    strengths={STRENGTHS}
    theme="light"
    mode="air"
  />
);
const lifted = () =>
  Object.values(sources)[0].features.map(({ properties }) => [
    properties.regionId,
    properties.show,
  ]);
const layer = (id: string) => layers.find((item) => item.id === id)!.paint;
const heights = () =>
  [
    layer("region-lift-top")["fill-translate"],
    ...["casing", "selected"].map((id) => layer(`geojson-line-${id}`)["line-translate"]),
  ].map((move) => (move as number[] | undefined)?.[1] ?? 0);

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout"],
  });
  reduce(false);
  sources = {};
  listeners = {};
  layers = ["geojson-line-regions", "geojson-line-casing", "geojson-line-selected"].map((id) => ({
    id,
    paint: {},
  }));
  map.style = {};
  Object.assign(context, { map, isLoaded: true, styleLoads: 1 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("lies between the regions and the outline of the one that is pointed at", () => {
  render(lift(null));
  expect(layers.map(({ id }) => id)).toEqual([
    "geojson-line-regions",
    "region-lift-edge",
    "region-lift-top",
    "geojson-line-casing",
    "geojson-line-selected",
  ]);
  expect(lifted()).toEqual([]);
});

it("lifts a region with its outline, over an edge that stays, and puts it back", () => {
  const view = render(lift(null));
  view.rerender(lift("johor"));
  expect(lifted()).toEqual([["johor", 1]]);
  expect(heights()).toEqual([0, 0, 0]);
  wait(20);
  expect(heights()).toEqual([-6, -6, -6]);
  expect(layer("region-lift-top")["fill-translate-transition"]).toMatchObject({ duration: 140 });
  expect(layer("region-lift-edge")["fill-translate"]).toBeUndefined();
  view.rerender(lift(null));
  expect(heights()).toEqual([0, 0, 0]);
  expect(lifted()).toEqual([["johor", 1]]);
  wait(150);
  expect(lifted()).toEqual([]);
});

it("starts from the ground again for the next region", () => {
  const view = render(lift("johor"));
  wait(20);
  view.rerender(lift("putrajaya"));
  expect(lifted()).toEqual([["putrajaya", 1]]);
  expect(heights()).toEqual([0, 0, 0]);
  expect(layer("region-lift-top")["fill-translate-transition"]).toMatchObject({ duration: 0 });
  wait(20);
  expect(heights()).toEqual([-6, -6, -6]);
});

it("brings the two enclaves along with Selangor, on top and as strong as they are now", () => {
  render(lift("selangor"));
  expect(lifted()).toEqual([
    ["selangor", 1],
    ["kuala-lumpur", 0.6],
    ["putrajaya", 0.6],
  ]);
});

it("does not move with reduced motion, and shows the region lifted at once", () => {
  reduce(true);
  const view = render(lift(null));
  view.rerender(lift("johor"));
  expect(heights()).toEqual([-6, -6, -6]);
  expect(layer("region-lift-top")["fill-translate-transition"]).toMatchObject({ duration: 0 });
  view.rerender(lift(null));
  wait(1);
  expect(lifted()).toEqual([]);
});

it("waits while the map has lost its style, and lifts the region once it is back", () => {
  const view = render(lift(null));
  map.style = null;
  view.rerender(lift("johor"));
  wait(200);
  map.style = {};
  context.styleLoads = 2;
  view.rerender(lift("johor"));
  wait(20);
  expect(lifted()).toEqual([["johor", 1]]);
  expect(heights()).toEqual([-6, -6, -6]);
});

it("takes its layers away with it", () => {
  render(lift("johor")).unmount();
  expect(layers.map(({ id }) => id)).not.toContain("region-lift-top");
  expect(sources).toEqual({});
});

it("lifts the region under a finger until the finger goes or moves the map", () => {
  const onPoint = vi.fn();
  const send = (type: string, event: object = {}) =>
    (listeners[type] ?? []).forEach((listener) => listener(event));
  const touch = (fingers = 1) =>
    send("touchstart", {
      points: Array.from({ length: fingers }),
      features: [{ properties: { regionId: "johor" } }],
    });
  render(<FingerLift onPoint={onPoint} />);
  for (const end of ["touchend", "touchcancel", "dragstart", "zoomstart"]) {
    onPoint.mockClear();
    touch();
    expect(onPoint).toHaveBeenLastCalledWith("johor");
    send(end);
    expect(onPoint).toHaveBeenLastCalledWith(null);
  }
  // A mouse that drags the map is still on its region.
  onPoint.mockClear();
  send("dragstart");
  touch(2);
  expect(onPoint).not.toHaveBeenCalled();
});
