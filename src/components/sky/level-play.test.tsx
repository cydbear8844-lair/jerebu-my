// @vitest-environment jsdom
import { cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { useState } from "react";
import { afterEach, expect, it, vi } from "vitest";
import type { LevelId } from "@/lib/levels";
import { LevelPlay } from "./level-play";

const shown = vi.fn();
function Harness({ value = 221, scale = "MY_IPU" }: { value?: number; scale?: string }) {
  const [level, setLevel] = useState<LevelId | null>(null);
  const show = (next: LevelId) => {
    shown(next);
    setLevel(next);
  };
  return (
    <main>
      <h1 tabIndex={-1}>Kuala Lumpur</h1>
      <LevelPlay value={value} scale={scale} example={{ level, show, end: () => setLevel(null) }} />
    </main>
  );
}
const slider = () => screen.getByRole<HTMLInputElement>("slider");
const back = () => screen.queryByRole("button", { name: "Back to the reading" });
const chosen = () =>
  [...document.querySelectorAll("[data-chosen]")].map((step) => step.getAttribute("data-level"));
const move = (to: number) => fireEvent.change(slider(), { target: { value: String(to) } });

/** jsdom lays nothing out, and has no PointerEvent. */
function layOut(width: number) {
  vi.spyOn(slider(), "getBoundingClientRect").mockReturnValue(new DOMRect(0, 0, width, 44));
}
function touch(
  type: "pointerDown" | "pointerMove" | "pointerUp" | "pointerCancel",
  x: number,
  y = 20,
) {
  const event = createEvent[type](slider());
  Object.assign(event, { pointerType: "touch", isPrimary: true });
  Object.defineProperties(event, { clientX: { value: x }, clientY: { value: y } });
  fireEvent(slider(), event);
}

afterEach(() => {
  cleanup();
  shown.mockClear();
  vi.restoreAllMocks();
});

it("is a slider with a stop for each level, which starts at the reading's own", () => {
  render(<Harness />);
  expect(slider()).toHaveAccessibleName("See how each level looks");
  expect(screen.getByText("See how each level looks")).toBeVisible();
  expect(slider()).toHaveAttribute("min", "0");
  expect(slider()).toHaveAttribute("max", "4");
  expect(slider()).toHaveValue("3");
  expect(slider()).toHaveAttribute("aria-valuetext", "Very unhealthy, 201 to 300");
  expect(chosen()).toEqual([]);
  expect(back()).toBeNull();
});

it("has six stops on the WAQI scale", () => {
  render(<Harness value={125} scale="WAQI_AQI" />);
  expect(slider()).toHaveAttribute("max", "5");
  expect(slider()).toHaveValue("2");
});

it("shows the level it is moved to, and leaves the marker at the reading", () => {
  render(<Harness />);
  const at = () => screen.getByTestId("level-marker").getAttribute("style");
  const before = at();
  move(2);
  expect(shown).toHaveBeenLastCalledWith("unhealthy");
  expect(slider()).toHaveAttribute("aria-valuetext", "Unhealthy, 101 to 200, example");
  expect(slider()).toHaveAccessibleName("See how each level looks");
  expect(chosen()).toEqual(["unhealthy"]);
  expect(at()).toBe(before);
});

it("goes back with a button, which gives the focus to the slider", () => {
  render(<Harness />);
  move(0);
  back()!.focus();
  fireEvent.click(back()!);
  expect(back()).toBeNull();
  expect(slider()).toHaveFocus();
  expect(slider()).toHaveValue("3");
});

it("takes a tap on a step, also where the browser only moves the handle", () => {
  render(<Harness />);
  layOut(500);
  fireEvent.click(slider(), { clientX: 120, detail: 1 });
  expect(shown).toHaveBeenLastCalledWith("moderate");
  fireEvent.click(slider(), { clientX: 510, detail: 1 });
  expect(shown).toHaveBeenLastCalledWith("hazardous");
});

it("follows a finger across, and leaves one that scrolls the page alone", () => {
  render(<Harness />);
  layOut(500);
  touch("pointerDown", 320);
  touch("pointerMove", 322, 60);
  touch("pointerCancel", 322, 60);
  touch("pointerMove", 40);
  expect(shown).not.toHaveBeenCalled();

  touch("pointerDown", 320);
  touch("pointerMove", 280);
  expect(shown).toHaveBeenLastCalledWith("unhealthy");
  touch("pointerMove", 40, 90);
  expect(shown).toHaveBeenLastCalledWith("good");
  touch("pointerUp", 40, 90);
  touch("pointerMove", 480);
  expect(shown).toHaveBeenLastCalledWith("good");
});

it("waits to see where a finger goes, although the browser moves the slider at once", () => {
  render(<Harness />);
  layOut(500);
  touch("pointerDown", 120);
  move(1);
  expect(shown).not.toHaveBeenCalled();
  expect(slider()).toHaveValue("3");
  touch("pointerCancel", 120);
  fireEvent.change(slider());
  expect(shown).not.toHaveBeenCalled();
  move(1);
  expect(shown).toHaveBeenLastCalledWith("moderate");
});

it("gives the focus to the heading when the reading goes away under it", () => {
  function Going() {
    const [there, setThere] = useState(true);
    return (
      <main>
        <h1 tabIndex={-1}>Kuala Lumpur</h1>
        <button onClick={() => setThere(false)}>Go</button>
        {there && (
          <LevelPlay
            value={221}
            scale="MY_IPU"
            example={{ level: null, show: shown, end: () => {} }}
          />
        )}
      </main>
    );
  }
  render(<Going />);
  slider().focus();
  fireEvent.click(screen.getByRole("button", { name: "Go" }));
  return vi.waitFor(() => expect(screen.getByRole("heading", { level: 1 })).toHaveFocus());
});

it("shows nothing for a scale it does not know", () => {
  render(<Harness scale="unknown" />);
  expect(screen.queryByRole("slider")).toBeNull();
});
