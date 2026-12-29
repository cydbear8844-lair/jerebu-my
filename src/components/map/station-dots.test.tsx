// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MAP_INK } from "@/lib/map-colors";
import { RING_MS, StationDots } from "./station-dots";

const { context } = vi.hoisted(() => ({
  context: { map: null as object | null, isLoaded: true, styleLoads: 1 },
}));
vi.mock("@/components/ui/map", () => ({ useMap: () => ({ ...context }) }));

type Data = { features: { properties: Record<string, unknown> }[] };
type Layer = { id: string; filter?: unknown; paint: Record<string, unknown> };
let layers: Layer[];
let sources: Record<string, Data>;
let drawn: boolean;
const map = {
  style: {} as object | null,
  getSource: (id: string) => sources[id] && { setData: (data: Data) => void (sources[id] = data) },
  addSource: (id: string, { data }: { data: Data }) => void (sources[id] = data),
  removeSource: (id: string) => void delete sources[id],
  isSourceLoaded: () => drawn,
  getLayer: (id: string) => layers.find((layer) => layer.id === id),
  addLayer: (layer: Layer) => void layers.push({ ...layer, paint: { ...layer.paint } }),
  removeLayer: (id: string) => void (layers = layers.filter((layer) => layer.id !== id)),
  setFilter(id: string, filter: unknown) {
    this.getLayer(id)!.filter = filter;
  },
  setPaintProperty(id: string, key: string, value: unknown) {
    this.getLayer(id)!.paint[key] = value;
  },
};
const layer = (id: string) => map.getLayer(id)!;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const ringing = () => Number(layer("station-rings").paint["circle-stroke-opacity"]);
/** How often a ring grows from nothing, and for how long, over `ms`. */
function watch(ms: number) {
  let starts = 0;
  let shown = 0;
  let before = ringing();
  for (let time = 0; time < ms; time += 20) {
    wait(20);
    const now = ringing();
    if (now > before) starts++;
    if (now > 0) shown += 20;
    before = now;
  }
  return { starts, shown };
}

const STATIONS = [
  ["klang", "selangor"],
  ["cheras", "kuala-lumpur"],
  ["muar", "johor"],
  ["kangar", "perlis"],
].map(([id, regionId]) => ({
  id,
  regionId,
  name: id,
  coordinates: [101, 3] as [number, number],
}));
const FRESH = new Set(["klang", "cheras", "muar"]);
const dots = (props: Partial<Parameters<typeof StationDots>[0]> = {}) => (
  <StationDots stations={STATIONS} fresh={FRESH} ring={null} theme="light" {...props} />
);
const shown = () =>
  Object.values(sources)[0].features.map(({ properties }) => [properties.id, properties.current]);

beforeEach(() => {
  vi.useFakeTimers({ toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance"] });
  localStorage.clear();
  layers = [];
  sources = {};
  drawn = true;
  map.style = {};
  context.map = map;
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("marks every station, and which of them has a current reading", () => {
  const view = render(dots());
  expect(shown()).toEqual([
    ["klang", true],
    ["cheras", true],
    ["muar", true],
    ["kangar", false],
  ]);
  view.rerender(dots({ hiddenIds: new Set(["johor", "perlis"]) }));
  expect(shown().map(([id]) => id)).toEqual(["klang", "cheras"]);
  view.unmount();
  expect([layers, sources]).toEqual([[], {}]);
});

it("is filled in ink with a current reading, and hollow without one, in each theme", () => {
  const view = render(dots());
  for (const theme of ["light", "dark"] as const) {
    view.rerender(dots({ theme }));
    const { paint } = layer("station-dots");
    const [, , filled, hollow] = paint["circle-color"] as string[];
    const [, , edge, ring] = paint["circle-stroke-color"] as string[];
    expect([filled, ring]).toEqual([MAP_INK[theme], MAP_INK[theme]]);
    expect(edge).toBe(hollow);
    expect(hollow).not.toBe(filled);
  }
});

it("rings twice around the stations that are named, once for each key", () => {
  const ring = { ids: new Set(["klang", "kangar"]), key: "opened" };
  const view = render(dots({ ring }));
  const first = watch(RING_MS + 200);
  expect(first.starts).toBe(2);
  expect(first.shown).toBeGreaterThan(RING_MS - 100);
  expect(first.shown).toBeLessThanOrEqual(RING_MS + 40);
  // Kangar has no current reading, so it never rings.
  expect(JSON.stringify(layer("station-rings").filter)).toContain('"current"');
  expect(JSON.stringify(layer("station-rings").filter)).toContain('"klang"');
  view.rerender(dots({ ring: { ...ring, ids: new Set(ring.ids) } }));
  expect(watch(5000)).toEqual({ starts: 0, shown: 0 });
  view.rerender(dots({ ring: { ids: new Set(["muar"]), key: "13:00" } }));
  expect(watch(RING_MS + 200).starts).toBe(2);
  expect(JSON.stringify(layer("station-rings").filter)).not.toContain('"klang"');
});

it("waits with the ring until the dots are on the map", () => {
  drawn = false;
  render(dots({ ring: { ids: FRESH, key: "opened" } }));
  expect(watch(1000)).toEqual({ starts: 0, shown: 0 });
  drawn = true;
  expect(watch(RING_MS + 200).starts).toBe(2);
});

it("does not ring while movement is paused, nor afterwards for the same key", () => {
  localStorage.setItem("jerebu-motion", "paused");
  const ring = { ids: FRESH, key: "opened" };
  render(dots({ ring }));
  expect(watch(2000)).toEqual({ starts: 0, shown: 0 });
  act(() => {
    localStorage.setItem("jerebu-motion", "moving");
    window.dispatchEvent(new StorageEvent("storage", { key: "jerebu-motion" }));
  });
  expect(watch(2000)).toEqual({ starts: 0, shown: 0 });
});

it("stops at once when the ring is taken away", () => {
  const view = render(dots({ ring: { ids: FRESH, key: "opened" } }));
  wait(300);
  expect(ringing()).toBeGreaterThan(0);
  view.rerender(dots());
  expect(ringing()).toBe(0);
  view.rerender(dots({ ring: { ids: FRESH, key: "opened" } }));
  expect(watch(2000)).toEqual({ starts: 0, shown: 0 });
});

it("raises the dots of a lifted region with it, and those of the enclaves of Selangor", () => {
  const view = render(dots({ liftedId: "selangor" }));
  const raised = () => JSON.stringify(layer("station-dots-lifted").filter);
  const resting = () => JSON.stringify(layer("station-dots").filter);
  for (const id of ["selangor", "kuala-lumpur", "putrajaya"]) expect(raised()).toContain(id);
  expect(resting()).toBe(`["!",${raised()}]`);
  // While the region sinks back, its dots still belong to it.
  view.rerender(dots({ liftedId: null }));
  expect(raised()).toContain("selangor");
  view.rerender(dots({ liftedId: "johor" }));
  expect(raised()).toContain("johor");
  expect(raised()).not.toContain("selangor");
});

it("does nothing while the map has no style", () => {
  map.style = null;
  const view = render(dots({ ring: { ids: FRESH, key: "opened" } }));
  expect(() => wait(200)).not.toThrow();
  expect(() => view.unmount()).not.toThrow();
});
