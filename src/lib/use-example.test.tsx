// @vitest-environment jsdom
import { act, cleanup, fireEvent, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { hoursBefore, KL_READINGS, NOON, testSnapshot } from "@/components/test-snapshots";
import { readingFor, type HomePlace, type PlaceReading } from "./place";
import { useExample } from "./use-example";

const kl: HomePlace = { kind: "region", regionId: "kuala-lumpur", how: "guess" };
const perak: HomePlace = { kind: "region", regionId: "perak", how: "browsing" };
const reading = readingFor(kl, testSnapshot("live", KL_READINGS));

type Props = { place: HomePlace; reading: PlaceReading; retrievedAt: string };
const NOW: Props = { place: kl, reading, retrievedAt: NOON };
const start = () => renderHook((props: Props) => useExample(props), { initialProps: NOW });

let visibility = "visible";
beforeEach(() => {
  vi.useFakeTimers();
  visibility = "visible";
  vi.spyOn(document, "visibilityState", "get").mockImplementation(
    () => visibility as DocumentVisibilityState,
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("shows nothing until a level is chosen, and ends when it is told to", () => {
  const { result } = start();
  expect(result.current.level).toBeNull();
  act(() => result.current.show("hazardous"));
  expect(result.current.level).toBe("hazardous");
  act(() => result.current.end());
  expect(result.current.level).toBeNull();
});

it("ends on Escape, unless something else has used the key", () => {
  const { result } = start();
  act(() => result.current.show("good"));
  fireEvent.keyDown(document.body, { key: "Tab" });
  const used = new KeyboardEvent("keydown", { key: "Escape", bubbles: true, cancelable: true });
  used.preventDefault();
  act(() => void document.body.dispatchEvent(used));
  expect(result.current.level).toBe("good");
  fireEvent.keyDown(document.body, { key: "Escape" });
  expect(result.current.level).toBeNull();
});

it("ends for good when the place changes", () => {
  const { result, rerender } = start();
  act(() => result.current.show("good"));
  rerender({ ...NOW, place: perak });
  expect(result.current.level).toBeNull();
  rerender(NOW);
  expect(result.current.level).toBeNull();
});

it("ends on new readings, and on another reading of the place", () => {
  const { result, rerender } = start();
  act(() => result.current.show("good"));
  rerender({ ...NOW, retrievedAt: hoursBefore(-1) });
  expect(result.current.level).toBeNull();

  act(() => result.current.show("good"));
  rerender({ ...NOW, retrievedAt: hoursBefore(-1), reading: { ...reading, value: null } });
  expect(result.current.level).toBeNull();
});

it("goes on while the same reading is only judged again a minute later", () => {
  const { result, rerender } = start();
  act(() => result.current.show("good"));
  rerender({ ...NOW, reading: { ...reading } });
  expect(result.current.level).toBe("good");
});

it("ends when the tab is hidden", () => {
  const { result } = start();
  act(() => result.current.show("good"));
  fireEvent(document, new Event("visibilitychange"));
  expect(result.current.level).toBe("good");
  visibility = "hidden";
  fireEvent(document, new Event("visibilitychange"));
  expect(result.current.level).toBeNull();
});

it("ends 30 seconds after the last choice, also when that was the same level again", () => {
  const { result } = start();
  act(() => result.current.show("good"));
  act(() => void vi.advanceTimersByTime(29_000));
  act(() => result.current.show("good"));
  act(() => void vi.advanceTimersByTime(29_000));
  expect(result.current.level).toBe("good");
  act(() => void vi.advanceTimersByTime(1_000));
  expect(result.current.level).toBeNull();
});

it("keeps `end` the same function, for those who watch something", () => {
  const { result } = start();
  const { end } = result.current;
  act(() => result.current.show("good"));
  expect(result.current.end).toBe(end);
});
