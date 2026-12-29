// @vitest-environment jsdom
import { act, cleanup, createEvent, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { Suspense, useState } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SnapshotGate } from "@/components/snapshot-gate";
import { hoursBefore, KL_READINGS, testSnapshot } from "@/components/test-snapshots";
import type { HomePlace } from "@/lib/place";
import { PlaceSwiper } from "./place-swiper";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

/** jsdom has no PointerEvent, and without one the coordinates would be lost. */
class TestPointerEvent extends MouseEvent {
  pointerType: string;
  isPrimary: boolean;
  constructor(type: string, init: PointerEventInit) {
    super(type, init);
    this.pointerType = init.pointerType ?? "";
    this.isPrimary = init.isPrimary ?? false;
  }
}

const PLACES: HomePlace[] = [
  { kind: "region", regionId: "kuala-lumpur", how: "guess" },
  { kind: "station", regionId: "selangor", stationId: "klang", how: "browsing" },
  { kind: "region", regionId: "perak", how: "browsing" },
];
const pressed = vi.fn();
const changed = vi.fn();

async function open(places = PLACES, snapshot = testSnapshot("live", KL_READINGS)) {
  const promise = Promise.resolve(snapshot);
  function Harness() {
    const [index, setIndex] = useState(0);
    return (
      <PlaceSwiper
        places={places}
        index={index}
        onChange={(next) => {
          changed(next);
          setIndex(next);
        }}
      >
        <button onClick={pressed}>Inside</button>
        <input type="range" aria-label="Slider" onClick={pressed} />
      </PlaceSwiper>
    );
  }
  await act(async () => {
    render(
      <Suspense>
        <SnapshotGate promise={promise}>
          <Harness />
        </SnapshotGate>
      </Suspense>,
    );
  });
}
const inside = () => screen.getByRole("button", { name: "Inside" });
const button = (name: string | RegExp) => screen.getByRole("button", { name });
const at = (clientX: number, clientY: number, pointerType = "touch") => ({
  clientX,
  clientY,
  pointerType,
  isPrimary: true,
  bubbles: true,
});
function drag(from: [number, number], to: [number, number], pointerType = "touch") {
  fireEvent.pointerDown(inside(), at(...from, pointerType));
  fireEvent.pointerMove(inside(), at(...to, pointerType));
  fireEvent.pointerUp(inside(), at(...to, pointerType));
}

beforeEach(() => {
  vi.stubGlobal("PointerEvent", TestPointerEvent);
  localStorage.clear();
  pressed.mockClear();
  changed.mockClear();
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe("arrows and dots", () => {
  it("say where they lead and mark the place shown", async () => {
    await open();
    expect(button("Next place: Klang")).toBeVisible();
    expect(button("Kuala Lumpur")).toHaveAttribute("aria-current", "true");
    expect(button("Klang")).not.toHaveAttribute("aria-current");
    fireEvent.click(button("Next place: Klang"));
    expect(changed).toHaveBeenLastCalledWith(1);
    expect(button("Previous place: Kuala Lumpur")).toBeVisible();
    expect(button("Next place: Perak")).toBeVisible();
    expect(button("Klang")).toHaveAttribute("aria-current", "true");
    fireEvent.click(button("Perak"));
    expect(changed).toHaveBeenLastCalledWith(2);
  });

  it("keep the focus on an arrow that has reached the end, which then does nothing", async () => {
    await open(PLACES.slice(0, 2));
    const previous = button("Previous place");
    expect(previous).toHaveAttribute("aria-disabled", "true");
    fireEvent.click(previous);
    expect(changed).not.toHaveBeenCalled();
    const next = button("Next place: Klang");
    next.focus();
    fireEvent.click(next);
    expect(next).toHaveFocus();
    expect(next).toHaveAttribute("aria-disabled", "true");
    expect(next).not.toBeDisabled();
    fireEvent.click(next);
    expect(changed).toHaveBeenCalledTimes(1);
  });

  it("are left out for a single place", async () => {
    await open(PLACES.slice(0, 1));
    expect(screen.getAllByRole("button")).toEqual([inside()]);
  });

  it("speak Malay", async () => {
    localStorage.setItem("jerebu-language", "bm");
    await open();
    expect(button("Tempat sebelumnya")).toBeVisible();
    expect(button("Tempat seterusnya: Klang")).toBeVisible();
  });
});

describe("a sideways drag", () => {
  it.each(["touch", "pen"])("of 60 px by %s changes the place", async (type) => {
    await open();
    drag([200, 100], [140, 110], type);
    expect(changed).toHaveBeenLastCalledWith(1);
    drag([140, 100], [200, 100], type);
    expect(changed).toHaveBeenLastCalledWith(0);
  });

  it.each([
    ["is under 60 px", [200, 100], [141, 100], "touch"],
    ["is mostly vertical", [200, 100], [130, 190], "touch"],
    ["is made with a mouse", [200, 100], [100, 100], "mouse"],
    ["starts at the left edge", [23, 100], [123, 100], "touch"],
    ["starts at the right edge", [window.innerWidth - 23, 100], [600, 100], "touch"],
    ["goes past the first place", [200, 100], [300, 100], "touch"],
  ] as const)("does nothing when it %s", async (_, from, to, type) => {
    await open();
    if (from[0] < 24) fireEvent.click(button(/^Next/));
    changed.mockClear();
    drag([...from], [...to], type);
    expect(changed).not.toHaveBeenCalled();
  });

  it("does nothing when it starts on a slider, which a tap after a swipe still reaches", async () => {
    await open();
    const slider = screen.getByRole("slider");
    fireEvent.pointerDown(slider, at(200, 100));
    fireEvent.pointerUp(slider, at(100, 100));
    expect(changed).not.toHaveBeenCalled();
    drag([200, 100], [130, 100]);
    fireEvent.pointerDown(slider, at(200, 100));
    fireEvent.pointerUp(slider, at(200, 100));
    fireEvent.click(slider, { detail: 1 });
    expect(pressed).toHaveBeenCalledTimes(1);
  });

  it("is dropped when the browser takes over to scroll, or a second finger lands", async () => {
    await open();
    fireEvent.pointerDown(inside(), at(200, 100));
    fireEvent.pointerCancel(inside(), at(180, 100));
    fireEvent.pointerUp(inside(), at(100, 100));
    fireEvent.pointerDown(inside(), at(200, 100));
    fireEvent.pointerDown(inside(), { ...at(300, 100), isPrimary: false });
    fireEvent.pointerUp(inside(), at(100, 100));
    expect(changed).not.toHaveBeenCalled();
  });

  it("does not press the button it started on, while a tap or a key still does", async () => {
    await open();
    drag([200, 100], [130, 100], "pen");
    const click = createEvent.click(inside(), { detail: 1 });
    fireEvent(inside(), click);
    expect(pressed).not.toHaveBeenCalled();
    expect(click.defaultPrevented).toBe(true);
    drag([200, 100], [130, 100]);
    fireEvent.click(inside(), { detail: 0 });
    expect(pressed).toHaveBeenCalledTimes(1);
    drag([200, 100], [202, 101]);
    fireEvent.click(inside(), { detail: 1 });
    expect(pressed).toHaveBeenCalledTimes(2);
  });
});

describe("the announcement", () => {
  const said = () => screen.getByRole("status");

  it("gives place, level and value once per change, and nothing at first", async () => {
    await open();
    expect(said()).toBeEmptyDOMElement();
    fireEvent.click(button(/^Next/));
    expect(said()).toHaveTextContent(/^Klang\. Good, 33 AQI$/);
    fireEvent.click(button(/^Next/));
    expect(said()).toHaveTextContent(/^Perak\. No reading right now$/);
    fireEvent.click(button("Kuala Lumpur"));
    expect(said()).toHaveTextContent(/^Probably near you: Kuala Lumpur\. Moderate, 81 AQI$/);
    expect(screen.getAllByRole("status")).toHaveLength(1);
  });

  it("does not keep a reading that has grown too old", async () => {
    vi.useFakeTimers({ toFake: ["Date", "setInterval", "clearInterval"] });
    await open(PLACES, testSnapshot("live", [["Klang", "selangor", 33, hoursBefore(1.9)]]));
    fireEvent.click(button(/^Next/));
    expect(said()).toHaveTextContent(/^Klang\. Good, 33 AQI$/);
    act(() => vi.advanceTimersByTime(3 * 60_000));
    expect(said()).toHaveTextContent(/^Klang\. Good, 33 AQI$/);
    act(() => vi.advanceTimersByTime(7 * 60_000));
    expect(said()).toBeEmptyDOMElement();
  });

  it("does not keep a sentence in the other language", async () => {
    await open();
    fireEvent.click(button(/^Next/));
    act(() => {
      localStorage.setItem("jerebu-language", "bm");
      window.dispatchEvent(new Event("storage"));
    });
    expect(said()).toBeEmptyDOMElement();
    fireEvent.click(button(/^Tempat seterusnya/));
    expect(said()).toHaveTextContent(/^Perak\. Tiada bacaan buat masa ini$/);
  });
});
