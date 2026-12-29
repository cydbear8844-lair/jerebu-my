// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { renderToString } from "react-dom/server";
import { createElement } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { useStoredPlace } from "./place";

const selangor = { kind: "region", regionId: "selangor" } as const;

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("is not ready on the server and has no place", () => {
  let seen: ReturnType<typeof useStoredPlace> | undefined;
  function Probe() {
    seen = useStoredPlace();
    return null;
  }
  renderToString(createElement(Probe));
  expect(seen).toMatchObject({ ready: false, stored: null });
});

it("is ready in the browser and reads the stored place", () => {
  localStorage.setItem("jerebu-place", JSON.stringify(selangor));
  const { result } = renderHook(() => useStoredPlace());
  expect(result.current.ready).toBe(true);
  expect(result.current.stored).toEqual(selangor);
});

it("ignores junk in storage", () => {
  localStorage.setItem("jerebu-place", "{nope");
  const { result } = renderHook(() => useStoredPlace());
  expect(result.current).toMatchObject({ ready: true, stored: null });
});

it("keeps a position for the visit, in memory only", () => {
  const { result, unmount } = renderHook(() => useStoredPlace());
  act(() => result.current.remember({ kind: "near-me", regionId: "johor" }, [103.7123, 1.5321]));
  expect(result.current.position).toEqual([103.7123, 1.5321]);
  expect(localStorage.getItem("jerebu-place")).toBe('{"kind":"near-me","regionId":"johor"}');
  expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toMatch(/103|1\.5/);
  unmount();
  expect(renderHook(() => useStoredPlace()).result.current.position).toEqual([103.7123, 1.5321]);
});

it("drops the position when another place is chosen, here or in another tab", () => {
  const { result } = renderHook(() => useStoredPlace());
  const locate = () =>
    act(() => result.current.remember({ kind: "near-me", regionId: "johor" }, [103.7, 1.5]));
  locate();
  act(() => result.current.remember(selangor));
  expect(result.current.position).toBeNull();
  locate();
  const elsewhere = (place: object) =>
    act(() => {
      localStorage.setItem("jerebu-place", JSON.stringify(place));
      window.dispatchEvent(new Event("storage"));
    });
  elsewhere(selangor);
  expect(result.current.position).toBeNull();
  // The other tab found a position of its own, which this one does not know.
  elsewhere({ kind: "near-me", regionId: "perak" });
  expect(result.current.stored).toEqual({ kind: "near-me", regionId: "perak" });
  expect(result.current.position).toBeNull();
});

it("keeps the same stored object while the stored text is unchanged", () => {
  localStorage.setItem("jerebu-place", JSON.stringify(selangor));
  const { result, rerender } = renderHook(() => useStoredPlace());
  const first = result.current.stored;
  rerender();
  act(() => {
    window.dispatchEvent(new Event("jerebu-preferences"));
  });
  expect(result.current.stored).toBe(first);
});

it("writes only the known keys, never coordinates or a guess", () => {
  const { result } = renderHook(() => useStoredPlace());
  act(() =>
    result.current.remember({
      kind: "near-me",
      regionId: "johor",
      latitude: 1.5,
      longitude: 103.7,
    } as never),
  );
  expect(JSON.parse(localStorage.getItem("jerebu-place")!)).toEqual({
    kind: "near-me",
    regionId: "johor",
  });
  expect(result.current.stored).toEqual({ kind: "near-me", regionId: "johor" });
});

it("refuses an unknown region", () => {
  const { result } = renderHook(() => useStoredPlace());
  act(() => result.current.remember({ kind: "region", regionId: "atlantis" }));
  expect(localStorage.getItem("jerebu-place")).toBeNull();
  expect(result.current.stored).toBeNull();
});

it("keeps two components in step", () => {
  const a = renderHook(() => useStoredPlace());
  const b = renderHook(() => useStoredPlace());
  act(() => a.result.current.remember(selangor));
  expect(b.result.current.stored).toEqual(selangor);
});

it("keeps a choice for the visit in every component when storage refuses writes", () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const a = renderHook(() => useStoredPlace());
  const b = renderHook(() => useStoredPlace());
  act(() => a.result.current.remember(selangor));
  expect(a.result.current.stored).toEqual(selangor);
  expect(b.result.current.stored).toEqual(selangor);
  act(() => a.result.current.remember({ kind: "near-me", regionId: "johor" }, [103.7, 1.5]));
  expect(b.result.current.position).toEqual([103.7, 1.5]);
});

it("lets storage win again after a later write succeeds", () => {
  const spy = vi.spyOn(Storage.prototype, "setItem").mockImplementationOnce(() => {
    throw new Error("blocked");
  });
  const { result } = renderHook(() => useStoredPlace());
  act(() => result.current.remember(selangor));
  expect(result.current.stored).toEqual(selangor);
  act(() => result.current.remember({ kind: "region", regionId: "johor" }));
  expect(spy).toHaveBeenCalledTimes(2);
  expect(result.current.stored).toEqual({ kind: "region", regionId: "johor" });
  expect(JSON.parse(localStorage.getItem("jerebu-place")!)).toEqual({
    kind: "region",
    regionId: "johor",
  });
});

it("works when storage cannot even be read", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const { result } = renderHook(() => useStoredPlace());
  expect(result.current).toMatchObject({ ready: true, stored: null });
  act(() => result.current.remember(selangor));
  expect(result.current.stored).toEqual(selangor);
});
