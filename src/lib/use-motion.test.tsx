// @vitest-environment jsdom
import { act, cleanup, render, renderHook, screen, fireEvent } from "@testing-library/react";
import { createElement } from "react";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { MotionButton } from "@/components/motion-button";
import { BEFORE_PAINT } from "@/components/shell/before-paint";
import { MOTION_KEY } from "./storage-keys";
import { motionStill, useMotion } from "./use-motion";

const wind = {
  mode: "wind",
  source: "demo",
  pattern: "varied",
  opacity: 0.8,
  shading: false,
  quality: "balanced",
};
const root = document.documentElement;
let reduce = false;
const listeners = new Set<() => void>();
function setReduced(next: boolean) {
  reduce = next;
  act(() => listeners.forEach((listener) => listener()));
}

beforeEach(() => {
  reduce = false;
  listeners.clear();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return reduce && query.includes("prefers-reduced-motion");
    },
    media: query,
    addEventListener: (_: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_: string, listener: () => void) => listeners.delete(listener),
  })) as unknown as typeof window.matchMedia;
  localStorage.clear();
  root.removeAttribute("data-motion");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetModules();
});

it("moves on the server and for a new visitor", () => {
  let seen: ReturnType<typeof useMotion> | undefined;
  function Probe() {
    seen = useMotion();
    return null;
  }
  renderToString(createElement(Probe));
  expect(seen).toMatchObject({ paused: false, reduced: false, still: false });
  expect(renderHook(() => useMotion()).result.current.still).toBe(false);
  expect(root.hasAttribute("data-motion")).toBe(false);
});

it("remembers the pause, marks the page and tells every component", () => {
  const { result } = renderHook(() => useMotion());
  const other = renderHook(() => useMotion());
  act(() => result.current.setPaused(true));
  expect(result.current).toMatchObject({ paused: true, still: true });
  expect(other.result.current.paused).toBe(true);
  expect(localStorage.getItem("jerebu-motion")).toBe("paused");
  expect(root.dataset.motion).toBe("still");
  expect(motionStill()).toBe(true);
  act(() => other.result.current.setPaused(false));
  expect(result.current.still).toBe(false);
  expect(localStorage.getItem("jerebu-motion")).toBe("moving");
  expect(root.hasAttribute("data-motion")).toBe(false);
  expect(motionStill()).toBe(false);
});

it("keeps a wind that was paused before this pause existed, until movement is started", () => {
  localStorage.setItem("jerebu-wind", JSON.stringify({ ...wind, paused: true }));
  const { result } = renderHook(() => useMotion());
  expect(result.current.paused).toBe(true);
  act(() => result.current.setPaused(false));
  expect(result.current.paused).toBe(false);
});

it.each(["{nope", "null", JSON.stringify(wind), JSON.stringify({ ...wind, paused: "yes" })])(
  "moves when the wind settings are %s",
  (settings) => {
    localStorage.setItem("jerebu-wind", settings);
    expect(renderHook(() => useMotion()).result.current.paused).toBe(false);
  },
);

it("holds the pause for the visit when storage is blocked", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const { useMotion: fresh, motionStill: still } = await import("./use-motion");
  const { result } = renderHook(() => fresh());
  act(() => result.current.setPaused(true));
  expect(localStorage.getItem(MOTION_KEY)).toBeNull();
  expect(renderHook(() => fresh()).result.current.paused).toBe(true);
  expect(still()).toBe(true);
});

it("is still with reduced motion, also when it is switched on during the visit", () => {
  const { result } = renderHook(() => useMotion());
  setReduced(true);
  expect(result.current).toMatchObject({ paused: false, reduced: true, still: true });
  expect(motionStill()).toBe(true);
  setReduced(false);
  expect(result.current.still).toBe(false);
});

it("marks a paused page before the first paint, and only then", () => {
  const run = () => new Function(BEFORE_PAINT)();
  run();
  expect(root.hasAttribute("data-motion")).toBe(false);
  localStorage.setItem("jerebu-wind", JSON.stringify({ ...wind, paused: true }));
  run();
  expect(root.dataset.motion).toBe("still");
  root.removeAttribute("data-motion");
  localStorage.setItem(MOTION_KEY, "moving");
  run();
  expect(root.hasAttribute("data-motion")).toBe(false);
  localStorage.setItem(MOTION_KEY, "paused");
  run();
  expect(root.dataset.motion).toBe("still");
});

it("has a button that says what a press does, and none when nothing moves", () => {
  render(<MotionButton className="map-button" />);
  fireEvent.click(screen.getByRole("button", { name: "Pause movement" }));
  fireEvent.click(screen.getByRole("button", { name: "Start movement" }));
  expect(screen.getByRole("button").getAttribute("aria-label")).toBe("Pause movement");
  setReduced(true);
  expect(screen.queryByRole("button")).toBeNull();
});
