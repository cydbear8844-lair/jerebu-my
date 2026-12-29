// @vitest-environment jsdom
import { act, renderHook } from "@testing-library/react";
import { afterEach, expect, it, vi } from "vitest";
import { usePreferences } from "./preferences";

afterEach(() => {
  vi.restoreAllMocks();
  localStorage.clear();
});

it("keeps the language chosen for the visit when the browser refuses storage", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const refused = vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const { result } = renderHook(() => usePreferences());
  expect(result.current.lang).toBe("en");
  act(() => result.current.setLanguage("bm"));
  expect(result.current.lang).toBe("bm");
  refused.mockRestore();
  act(() => result.current.setLanguage("en"));
  expect(result.current.lang).toBe("en");
  expect(localStorage.length).toBe(1);
});
