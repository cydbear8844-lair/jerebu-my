// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { summarizeRegion } from "@/lib/domain";
import { REGIONS } from "@/lib/regions";
import { MapRegionLabels } from "./map-region-labels";

const { context } = vi.hoisted(() => ({ context: { map: null as object | null } }));
vi.mock("./ui/map", () => ({
  useMap: () => ({ map: context.map, isLoaded: Boolean(context.map) }),
}));
beforeEach(() => {
  localStorage.clear();
  context.map = null;
});
afterEach(cleanup);

const summaries = REGIONS.map(({ id }) => ({
  ...summarizeRegion(id, [], [], "2026-09-21T04:00:00Z"),
  value: id === "perak" ? 133 : 40,
}));
const names = (props: Partial<Parameters<typeof MapRegionLabels>[0]> = {}) => (
  <MapRegionLabels
    activeId="perak"
    summaries={summaries}
    geography={{ type: "FeatureCollection", features: [] }}
    {...props}
  />
);
const plate = (name: RegExp) => screen.getByRole("button", { name, hidden: true });

it("says on the plate of the visitor's region that the place is a guess", () => {
  render(names({ marked: { regionId: "perak", guess: true } }));
  const name = plate(/^Probably near you: Perak, 133 IPU, Unhealthy$/);
  expect(name).toHaveTextContent("Probably near you:Perak133");
  expect(name).toHaveAttribute("data-marked", "true");
  expect(plate(/^Johor/)).not.toHaveAttribute("data-marked");
});

it("marks a chosen region without calling it a guess", () => {
  render(names({ marked: { regionId: "perak", guess: false } }));
  expect(plate(/^Perak, 133 IPU, Unhealthy$/)).toHaveAttribute("data-marked", "true");
});

it("says it in Malay", () => {
  localStorage.setItem("jerebu-language", "bm");
  render(names({ marked: { regionId: "perak", guess: true } }));
  expect(plate(/^Mungkin berdekatan anda: Perak, 133 IPU/)).toBeInTheDocument();
});

it("holds every name back for the time of its region while the map opens", () => {
  const { container, rerender } = render(names({ arriving: "waiting", delays: { perak: 300 } }));
  const layer = container.querySelector(".map-label-layer")!;
  expect(layer).toHaveAttribute("data-arriving", "waiting");
  expect(plate(/^Perak/).style.getPropertyValue("--delay")).toBe("300ms");
  expect(
    container
      .querySelector<SVGElement>("[data-leader-id=perak]")!
      .style.getPropertyValue("--delay"),
  ).toBe("300ms");
  rerender(names());
  expect(layer).not.toHaveAttribute("data-arriving");
});

describe("the names on a map that moves", () => {
  let listeners: Record<string, ((event: object) => void)[]>;
  let shift: number;
  let canvas: HTMLElement;
  /** What the clock of the page shows, and how much of it each look at the land takes. */
  let clock: number;
  let lookTakes: number;
  const emit = (name: string, event = {}) => listeners[name]?.forEach((call) => call(event));
  /** The map has moved by 40px, and the names have had their frame to follow. */
  function move(event = {}) {
    shift += 40;
    emit("movestart", event);
    emit("move", event);
    vi.advanceTimersByTime(20);
  }
  const place = () => plate(/^Perak/).style.transform;

  beforeEach(() => {
    vi.useFakeTimers({
      toFake: ["requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout"],
    });
    vi.stubGlobal(
      "ResizeObserver",
      class {
        observe() {}
        disconnect() {}
      },
    );
    listeners = {};
    shift = 0;
    clock = 0;
    lookTakes = 0;
    vi.spyOn(performance, "now").mockImplementation(() => clock);
    const container = document.createElement("div");
    canvas = container.appendChild(document.createElement("div"));
    Object.defineProperty(container, "clientWidth", { value: 1440 });
    Object.defineProperty(container, "clientHeight", { value: 900 });
    context.map = {
      getContainer: () => container,
      getCanvasContainer: () => canvas,
      getZoom: () => 6,
      cameraForBounds: () => ({ zoom: 6 }),
      project: (at: [number, number] | { lng: number; lat: number }) => {
        const [lng, lat] = Array.isArray(at) ? at : [at.lng, at.lat];
        return { x: (lng - 99) * 60 + shift, y: (8 - lat) * 60 };
      },
      unproject: ([x, y]: [number, number]) => {
        clock += lookTakes;
        return { lng: (x - shift) / 60 + 99, lat: 8 - y / 60 };
      },
      on: (name: string, call: (event: object) => void) => (listeners[name] ??= []).push(call),
      off: (name: string, call: (event: object) => void) => {
        listeners[name] = (listeners[name] ?? []).filter((other) => other !== call);
      },
    };
    const land = JSON.parse(readFileSync("public/data/malaysia-regions.geojson", "utf8"));
    render(names({ geography: land }), { container: document.body.appendChild(container) });
    vi.advanceTimersByTime(20);
  });
  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
    vi.unstubAllGlobals();
    document.body.replaceChildren();
  });

  it("follows a map that moves by itself on every frame", () => {
    const places = new Set<string>();
    // As MapLibre does: it moves inside its own frame, and asks for the next one before it says so.
    requestAnimationFrame(function frame() {
      requestAnimationFrame(frame);
      shift += 5;
      emit("move");
    });
    for (let i = 0; i < 10; i++) {
      vi.advanceTimersByTime(16);
      places.add(place());
    }
    expect(places.size).toBeGreaterThan(7);
  });

  it("spends little of a slow phone's time on new places, and ends at the right ones", () => {
    vi.spyOn(HTMLElement.prototype, "offsetWidth", "get").mockReturnValue(86);
    vi.spyOn(HTMLElement.prototype, "offsetHeight", "get").mockReturnValue(26);
    lookTakes = 0.01;
    let searching = 0;
    const start = clock;
    const leader = screen
      .getAllByTestId("map-leader")
      .find((line) => line.getAttribute("data-leader-id") === "kuala-lumpur")!;
    const middle = REGIONS.find(({ id }) => id === "kuala-lumpur")!.center;
    for (let i = 0; i < 40; i++) {
      clock += 16;
      shift += 2;
      const before = clock;
      const from = plate(/^Sabah/).style.transform;
      emit("move");
      searching += clock - before;
      // Whether it was looked at anew or not, each name goes along with its region.
      expect(plate(/^Sabah/).style.transform).not.toBe(from);
      expect(Number(leader.getAttribute("x1"))).toBeCloseTo((middle[0] - 99) * 60 + shift);
    }
    expect(searching / (clock - start)).toBeLessThan(0.25);
    emit("moveend");
    vi.advanceTimersByTime(20);
    const all = () =>
      REGIONS.map(({ name }) => plate(new RegExp(`^${name}`)).style.transform).join();
    const ended = all();
    // The size of the map makes it start again from nothing.
    emit("resize");
    vi.advanceTimersByTime(20);
    expect(all()).toBe(ended);
  });

  it("gives the map a wheel and a drag that start on a name", () => {
    const got: MouseEvent[] = [];
    canvas.addEventListener("mousedown", (event) => got.push(event));
    canvas.addEventListener("mouseup", (event) => got.push(event));
    canvas.addEventListener("wheel", (event) => {
      got.push(event);
      event.preventDefault();
    });
    const name = plate(/^Perak/);
    // False says that the page may not scroll as well.
    expect(fireEvent.wheel(name, { deltaY: -120, clientX: 30, ctrlKey: true })).toBe(false);
    expect(fireEvent.mouseDown(name, { clientX: 31, buttons: 1 })).toBe(true);
    // Without the end of a drag the map would take the release for a press on the name.
    expect(fireEvent.mouseUp(name, { clientX: 90 })).toBe(true);
    expect(got).toHaveLength(3);
    expect(got[0]).toMatchObject({ deltaY: -120, clientX: 30, ctrlKey: true });
    expect(got[1]).toMatchObject({ clientX: 31, buttons: 1 });
    expect(got[2]).toMatchObject({ type: "mouseup", clientX: 90 });
  });

  it("keeps the names where they are until the press is over", () => {
    const before = place();
    expect(before).toMatch(/^translate/);
    move();
    const after = place();
    expect(after).not.toBe(before);
    fireEvent.pointerDown(plate(/^Perak/));
    move();
    expect(place()).toBe(after);
    fireEvent.click(plate(/^Perak/));
    vi.advanceTimersByTime(20);
    expect(place()).not.toBe(after);
  });

  it("lets them follow when the visitor drags the map, and after a press without a click", () => {
    fireEvent.pointerDown(plate(/^Perak/));
    const before = place();
    move({ originalEvent: {} });
    const dragged = place();
    expect(dragged).not.toBe(before);
    fireEvent.pointerDown(plate(/^Perak/));
    move();
    expect(place()).toBe(dragged);
    vi.advanceTimersByTime(1100);
    expect(place()).not.toBe(dragged);
  });
});
