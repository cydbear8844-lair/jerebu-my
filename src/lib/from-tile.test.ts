// @vitest-environment jsdom
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { cameFromTile, leaveFromTile, leftHome } from "./from-tile";

let reduced: boolean;
beforeEach(() => {
  reduced = false;
  localStorage.clear();
  vi.stubGlobal("matchMedia", () => ({ matches: reduced }));
  Object.assign(document, { startViewTransition: vi.fn() });
});
afterEach(() => {
  leftHome();
  vi.unstubAllGlobals();
  Reflect.deleteProperty(document, "startViewTransition");
});

it("tells the map page that the visitor pressed the tile, until Home is gone", () => {
  expect(cameFromTile()).toBe(false);
  leaveFromTile();
  // React may draw the page more than once before it shows it.
  expect([cameFromTile(), cameFromTile()]).toEqual([true, true]);
  leftHome();
  expect(cameFromTile()).toBe(false);
});

it("still does when the visitor paused what moves by itself, because this answers a press", () => {
  localStorage.setItem("jerebu-motion", "paused");
  leaveFromTile();
  expect(cameFromTile()).toBe(true);
});

it.each([
  ["the device asks for less movement", () => (reduced = true)],
  [
    "the browser has no page transitions",
    () => Reflect.deleteProperty(document, "startViewTransition"),
  ],
])("says nothing when %s", (_, prepare) => {
  prepare();
  leaveFromTile();
  expect(cameFromTile()).toBe(false);
});
