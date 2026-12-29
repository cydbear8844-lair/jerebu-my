// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { ENTRANCE_MS } from "@/lib/map-opening";
import type { HomePlace } from "@/lib/place";
import { MapOpening, useMapOpening } from "./map-opening";
import { RING_MS } from "./station-dots";

const { context } = vi.hoisted(() => ({
  context: { map: null as object | null, isLoaded: true, styleLoads: 1 },
}));
vi.mock("@/components/ui/map", () => ({ useMap: () => ({ ...context }) }));

const PERAK: HomePlace = { kind: "region", regionId: "perak", how: "guess" };
let drawn: boolean;
let reduced: boolean;
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
const step = () => screen.getByTestId("step").textContent;
const mark = () => screen.getByTestId("mark").textContent;

type Props = {
  home?: HomePlace;
  starting?: boolean;
  covered?: boolean;
  regionId?: string;
  elsewhere?: boolean;
};
function Opening({
  home = PERAK,
  starting = true,
  covered = false,
  regionId,
  elsewhere = false,
}: Props) {
  const opening = useMapOpening({ home, starting, covered, regionId, elsewhere });
  return (
    <>
      <output data-testid="step">{opening.step}</output>
      <output data-testid="entrance">{String(opening.plan.entrance)}</output>
      <output data-testid="mark">{opening.markedId ?? "none"}</output>
      <button onClick={opening.land}>Land</button>
      <button onClick={opening.unmark}>All Malaysia</button>
      <MapOpening opening={opening} />
    </>
  );
}

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["requestAnimationFrame", "cancelAnimationFrame", "setTimeout", "clearTimeout"],
  });
  sessionStorage.clear();
  localStorage.clear();
  drawn = true;
  reduced = false;
  vi.stubGlobal("matchMedia", () => ({
    matches: reduced,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
  context.map = { style: {}, isSourceLoaded: () => drawn };
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("waits for the map, then plays the entrance, the rings and the flight, and marks the region", () => {
  drawn = false;
  const view = render(<Opening starting={false} />);
  expect(step()).toBe("loading");
  view.rerender(<Opening />);
  wait(500);
  expect(step()).toBe("waiting");
  drawn = true;
  wait(20);
  expect(step()).toBe("entrance");
  wait(ENTRANCE_MS);
  expect(step()).toBe("ring");
  wait(RING_MS);
  expect(step()).toBe("flight");
  expect(mark()).toBe("none");
  // The flight ends when the map says so.
  act(() => screen.getByText("Land").click());
  expect([step(), mark()]).toEqual(["done", "perak"]);
});

it("waits under the drawing from Home, then goes on with the rings, without the entrance", () => {
  const view = render(<Opening covered />);
  wait(2000);
  expect([step(), screen.getByTestId("entrance").textContent]).toEqual(["waiting", "false"]);
  view.rerender(<Opening />);
  wait(20);
  expect(step()).toBe("ring");
  wait(RING_MS);
  expect(step()).toBe("flight");
});

it("ends after the rings when Home shows Malaysia", () => {
  render(<Opening home={{ kind: "malaysia" }} />);
  wait(20);
  wait(ENTRANCE_MS);
  wait(RING_MS);
  expect([step(), mark()]).toEqual(["done", "none"]);
});

describe.each(["pointerdown", "wheel", "keydown", "touchstart"])("a %s", (type) => {
  const touch = () => fireEvent(document.body, new Event(type, { bubbles: true }));

  it.each([
    ["the entrance", 20],
    ["the rings", 20 + ENTRANCE_MS + 10],
    ["the flight", 20 + ENTRANCE_MS + RING_MS + 40],
  ])("stops %s, and nothing follows", (_, ms) => {
    render(<Opening />);
    for (let gone = 0; gone < ms; gone += 20) wait(20);
    expect(step()).not.toBe("done");
    touch();
    expect(step()).toBe("done");
    wait(6000);
    expect([step(), mark()]).toEqual(["done", "none"]);
  });

  it("before the map has started leaves out the opening", () => {
    const view = render(<Opening starting={false} />);
    touch();
    view.rerender(<Opening />);
    expect(step()).toBe("done");
  });
});

it("is heard where something else keeps the press for itself", () => {
  render(<Opening />);
  wait(20);
  const button = screen.getByText("Land");
  button.addEventListener("pointerdown", (event) => event.stopPropagation());
  fireEvent.pointerDown(button);
  expect(step()).toBe("done");
});

it("plays once until the tab is closed, also where the first map had no opening", () => {
  render(<Opening regionId="johor" />);
  expect(step()).toBe("done");
  cleanup();
  render(<Opening />);
  expect(step()).toBe("done");
});

it("is left out with reduced motion or while movement is paused", () => {
  reduced = true;
  render(<Opening />);
  expect(step()).toBe("done");
  cleanup();
  reduced = false;
  sessionStorage.clear();
  localStorage.setItem("jerebu-motion", "paused");
  render(<Opening />);
  expect(step()).toBe("done");
});

it("does not play on a map without a place to go to", () => {
  function Small() {
    return <output data-testid="step">{useMapOpening({ starting: true }).step}</output>;
  }
  render(<Small />);
  expect(step()).toBe("done");
  expect({ ...sessionStorage }).toEqual({});
});

describe("the mark on the visitor's region", () => {
  const marked = () => {
    const view = render(<Opening />);
    wait(20);
    wait(ENTRANCE_MS);
    wait(RING_MS);
    act(() => screen.getByText("Land").click());
    expect(mark()).toBe("perak");
    return view;
  };

  it("goes when the visitor looks elsewhere, and does not come back", () => {
    const view = marked();
    view.rerender(<Opening elsewhere />);
    expect(mark()).toBe("none");
    view.rerender(<Opening />);
    expect(mark()).toBe("none");
  });

  it("goes with a press on another view", () => {
    marked();
    act(() => screen.getByText("All Malaysia").click());
    expect(mark()).toBe("none");
  });
});
