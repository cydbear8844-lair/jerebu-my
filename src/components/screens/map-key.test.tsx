// @vitest-environment jsdom
import { cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { LevelId } from "@/lib/levels";
import { MapKey } from "./map-key";

// jsdom has no pointer events.
class PointerDouble extends MouseEvent {
  pointerType: string;
  constructor(type: string, init: PointerEventInit = {}) {
    super(type, init);
    this.pointerType = init.pointerType ?? "";
  }
}

const COUNTS: { level: LevelId; count: number }[] = [
  { level: "unhealthy", count: 5 },
  { level: "good", count: 1 },
  { level: "none", count: 2 },
];
const onPoint = vi.fn();
const onHold = vi.fn();
const show = (held: LevelId | null = null) =>
  render(
    <MapKey
      counts={COUNTS}
      scale="MY_IPU"
      mode="air"
      held={held}
      onPoint={onPoint}
      onHold={onHold}
    />,
  );
const buttons = (group = "Show regions by level") =>
  within(screen.getByRole("group", { name: group })).getAllByRole("button");
const names = (group?: string) => buttons(group).map((item) => item.textContent);

beforeEach(() => {
  vi.stubGlobal("PointerEvent", PointerDouble);
  Element.prototype.scrollIntoView = vi.fn();
  localStorage.clear();
  onPoint.mockReset();
  onHold.mockReset();
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("names each level with how many regions are at it", () => {
  show();
  expect(names()).toEqual(["Unhealthy 5 regions", "Good 1 region", "No data 2 regions"]);
  expect(screen.getByRole("button", { name: "Unhealthy 5 regions" })).toBeVisible();
});

it("says so in Malay", () => {
  localStorage.setItem("jerebu-language", "bm");
  show();
  expect(names("Tunjuk wilayah mengikut tahap")).toEqual([
    "Tidak Sihat 5 wilayah",
    "Baik 1 wilayah",
    "Tiada data 2 wilayah",
  ]);
});

it("holds a level with a press, and lets it go with a second one", () => {
  const view = show();
  const unhealthy = () => screen.getByRole("button", { name: /^Unhealthy/ });
  expect(unhealthy()).toHaveAttribute("aria-pressed", "false");
  fireEvent.click(unhealthy());
  expect(onHold).toHaveBeenLastCalledWith("unhealthy");
  view.unmount();
  show("unhealthy");
  expect(unhealthy()).toHaveAttribute("aria-pressed", "true");
  expect(screen.getByRole("button", { name: /^Good/ })).toHaveAttribute("aria-pressed", "false");
  onPoint.mockReset();
  fireEvent.click(unhealthy());
  expect(onHold).toHaveBeenLastCalledWith(null);
  // The mouse is still on the button, which must not keep the regions lit.
  expect(onPoint).toHaveBeenLastCalledWith(null);
});

it("lights a level up under a mouse, and not under a finger, which never leaves", () => {
  show();
  const [unhealthy] = buttons();
  fireEvent.pointerEnter(unhealthy, { pointerType: "touch" });
  expect(onPoint).not.toHaveBeenCalled();
  fireEvent.pointerEnter(unhealthy, { pointerType: "mouse" });
  expect(onPoint).toHaveBeenLastCalledWith("unhealthy");
  fireEvent.pointerLeave(unhealthy, { pointerType: "mouse" });
  expect(onPoint).toHaveBeenLastCalledWith(null);
});
