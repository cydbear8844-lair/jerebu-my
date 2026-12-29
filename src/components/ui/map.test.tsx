// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { Map, MapGeoJSON } from "./map";

type Source = { data: unknown; setData(data: unknown): void };
type Layer = { id: string; paint: Record<string, unknown> };
type Style = { sources: Record<string, Source>; layers: Record<string, Layer> };

/** Loses and restores its style as MapLibre does with the WebGL context. */
class FakeMap {
  static last: FakeMap;
  listeners: Record<string, Set<() => void>> = {};
  style: Style | null = { sources: {}, layers: {} };
  saved: Style | null = null;
  constructor() {
    FakeMap.last = this;
  }
  on = (name: string, listener: () => void) => {
    (this.listeners[name] ??= new Set()).add(listener);
  };
  off = (name: string, listener: () => void) => {
    this.listeners[name]?.delete(listener);
  };
  fire(name: string) {
    act(() => this.listeners[name]?.forEach((listener) => listener()));
  }
  addSource = (id: string, { data }: { data: unknown }) => {
    if (this.style!.sources[id]) throw new Error(`Source "${id}" already exists.`);
    const source: Source = { data, setData: (next) => void (source.data = next) };
    this.style!.sources[id] = source;
  };
  addLayer = (layer: Layer) => void (this.style!.layers[layer.id] = structuredClone(layer));
  getSource = (id: string) => this.style?.sources[id];
  getLayer = (id: string) => this.style?.layers[id];
  setPaintProperty = (id: string, key: string, value: unknown) =>
    void (this.style!.layers[id].paint[key] = value);
  removeLayer = (id: string) => void delete this.style!.layers[id];
  removeSource = (id: string) => void delete this.style!.sources[id];
  remove = () => {};
  lose() {
    this.saved = this.style;
    this.style = null;
    this.fire("webglcontextlost");
  }
  restore() {
    this.style = this.saved;
    this.fire("webglcontextrestored");
    this.fire("style.load");
  }
}
vi.mock("maplibre-gl", () => ({
  getWorkerUrl: () => "worker",
  get Map() {
    return FakeMap;
  },
}));

beforeEach(() => {
  vi.stubGlobal("matchMedia", () => ({
    matches: false,
    addEventListener: () => {},
    removeEventListener: () => {},
  }));
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("shows the data and paint that changed while the WebGL context was lost", () => {
  const shapes = (name: string) =>
    ({ type: "FeatureCollection", features: [], name }) as unknown as GeoJSON.FeatureCollection;
  const [earlier, later] = [shapes("earlier"), shapes("later")];
  const map = (data: GeoJSON.FeatureCollection, color: string) => (
    <Map blank theme="light">
      <MapGeoJSON
        id="regions"
        data={data}
        fillPaint={{ "fill-color": color }}
        linePaint={{ "line-color": color }}
      />
    </Map>
  );
  const view = render(map(earlier, "white"));
  const fake = FakeMap.last;
  fake.fire("load");
  fake.fire("style.load");
  const shown = () => ({
    data: fake.getSource("geojson-source-regions")?.data,
    fill: fake.getLayer("geojson-fill-regions")?.paint["fill-color"],
    line: fake.getLayer("geojson-line-regions")?.paint["line-color"],
  });
  expect(shown()).toEqual({ data: earlier, fill: "white", line: "white" });

  fake.lose();
  view.rerender(map(later, "black"));
  fake.restore();
  expect(shown()).toEqual({ data: later, fill: "black", line: "black" });

  view.unmount();
  expect(Object.values(fake.listeners).every((listeners) => listeners.size === 0)).toBe(true);
});
