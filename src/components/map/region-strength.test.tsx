// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { FADED, type Strengths } from "@/lib/region-strength";
import { RegionStrength } from "./region-strength";

const { context } = vi.hoisted(() => ({
  context: { map: null as object | null, isLoaded: true, styleLoads: 1 },
}));
vi.mock("@/components/ui/map", () => ({ useMap: () => ({ ...context }) }));

/** What the map has been told about each region, which goes with its style. */
let state: Strengths;
let map: { style: object | null };
const reduce = (reduced: boolean) =>
  vi.stubGlobal("matchMedia", () => ({
    matches: reduced,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  }));
const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));

beforeEach(() => {
  vi.useFakeTimers({
    toFake: ["requestAnimationFrame", "cancelAnimationFrame", "performance", "setTimeout"],
  });
  reduce(false);
  state = {};
  map = {
    style: {},
    getSource: () => ({}),
    setFeatureState: ({ id }: { id: string }, { show }: { show: number }) => {
      state[id] = show;
    },
  } as never;
  Object.assign(context, { map, isLoaded: true, styleLoads: 1 });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

const FULL = { perak: 1, johor: 1 };
const LIT = { perak: 1, johor: FADED };

it("paints the first strengths at once, and later ones on the way there", () => {
  const view = render(<RegionStrength target={FULL} />);
  expect(state).toEqual(FULL);
  view.rerender(<RegionStrength target={LIT} />);
  wait(70);
  expect(state.johor).toBeLessThan(1);
  expect(state.johor).toBeGreaterThan(FADED);
  expect(state.perak).toBe(1);
  wait(100);
  expect(state).toEqual(LIT);
});

it("goes on from where it is when the choice changes on the way", () => {
  const view = render(<RegionStrength target={FULL} />);
  view.rerender(<RegionStrength target={LIT} />);
  wait(50);
  const middle = state.johor;
  view.rerender(<RegionStrength target={FULL} />);
  expect(state.johor).toBe(middle);
  wait(200);
  expect(state).toEqual(FULL);
});

it("shows the end at once with reduced motion", () => {
  reduce(true);
  const view = render(<RegionStrength target={FULL} />);
  view.rerender(<RegionStrength target={LIT} />);
  expect(state).toEqual(LIT);
});

it("writes every region again once a lost map is back, also after a change in between", () => {
  const view = render(<RegionStrength target={FULL} />);
  map.style = null;
  state = {};
  view.rerender(<RegionStrength target={LIT} />);
  wait(200);
  expect(state).toEqual({});
  map.style = {};
  context.styleLoads = 2;
  view.rerender(<RegionStrength target={LIT} />);
  expect(state).toEqual(LIT);
});

it("holds each region back for its own time when the map opens", () => {
  const view = render(<RegionStrength target={{ perak: 0, johor: 0 }} />);
  expect(state).toEqual({ perak: 0, johor: 0 });
  view.rerender(
    <RegionStrength target={FULL} durationMs={400} delays={{ perak: 0, johor: 800 }} />,
  );
  wait(300);
  expect(state.perak).toBeGreaterThan(0.5);
  expect(state.johor).toBe(0);
  wait(120);
  expect(state).toEqual({ perak: 1, johor: 0 });
  wait(600);
  expect(state.johor).toBeGreaterThan(0);
  expect(state.johor).toBeLessThan(1);
  wait(220);
  expect(state).toEqual(FULL);
});

it("brings every region to its end shortly when the opening is stopped", () => {
  const view = render(<RegionStrength target={{ perak: 0, johor: 0 }} />);
  view.rerender(
    <RegionStrength target={FULL} durationMs={400} delays={{ perak: 0, johor: 800 }} />,
  );
  wait(200);
  view.rerender(<RegionStrength target={FULL} />);
  wait(160);
  expect(state).toEqual(FULL);
});
