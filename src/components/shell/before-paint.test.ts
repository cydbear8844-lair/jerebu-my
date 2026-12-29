// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { LANGUAGE_KEY, PLACE_KEY, THEME_KEY } from "@/lib/storage-keys";
import { useTheme } from "@/lib/use-theme";
import { BEFORE_PAINT } from "./before-paint";

function setDevice(dark: boolean) {
  window.matchMedia = ((query: string) => ({
    matches: dark && query.includes("dark"),
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
}

function run() {
  new Function(BEFORE_PAINT)();
}

const root = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  root.removeAttribute("data-theme");
  root.removeAttribute("data-place");
  root.removeAttribute("data-language");
  root.lang = "en";
  root.removeAttribute("data-level");
  root.removeAttribute("data-loaded");
  root.style.colorScheme = "";
  setDevice(false);
});
afterEach(() => {
  vi.useRealTimers();
  vi.restoreAllMocks();
});

it("uses a stored dark choice on a light device and sets color-scheme", () => {
  localStorage.setItem(THEME_KEY, "dark");
  run();
  expect(root.dataset.theme).toBe("dark");
  expect(root.style.colorScheme).toBe("dark");
});

it("uses a stored light choice on a dark device", () => {
  setDevice(true);
  localStorage.setItem(THEME_KEY, "light");
  run();
  expect(root.dataset.theme).toBe("light");
});

it("marks the page once it has loaded, after which a scroll may be smooth", () => {
  run();
  expect(root.hasAttribute("data-loaded")).toBe(false);
  window.dispatchEvent(new Event("load"));
  expect(root.hasAttribute("data-loaded")).toBe(true);
});

it.each([["auto"], [null], ["junk"], [""]])("follows the device when %j is stored", (stored) => {
  if (stored !== null) localStorage.setItem(THEME_KEY, stored);
  setDevice(true);
  run();
  expect(root.dataset.theme).toBe("dark");
  setDevice(false);
  run();
  expect(root.dataset.theme).toBe("light");
});

it("follows the device without an error when storage throws", () => {
  vi.spyOn(Storage.prototype, "getItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  setDevice(true);
  expect(run).not.toThrow();
  expect(root.dataset.theme).toBe("dark");
  expect(root.hasAttribute("data-place")).toBe(false);
});

it("still sets a theme when the device query is missing", () => {
  (window as { matchMedia?: unknown }).matchMedia = undefined;
  expect(run).not.toThrow();
  expect(root.dataset.theme).toBe("light");
});

it("marks a stored place and nothing else", () => {
  run();
  expect(root.hasAttribute("data-place")).toBe(false);
  localStorage.setItem(PLACE_KEY, JSON.stringify({ kind: "region", regionId: "selangor" }));
  run();
  expect(root.dataset.place).toBe("stored");
  expect(root.hasAttribute("data-level")).toBe(false);
});

it.each([
  ["{nope"],
  ["null"],
  ["[]"],
  ['"selangor"'],
  [JSON.stringify({ kind: "region" })],
  [JSON.stringify({ kind: "region", regionId: 4 })],
  [JSON.stringify({ kind: "elsewhere", regionId: "selangor" })],
])("does not mark a place for %s", (stored) => {
  localStorage.setItem(PLACE_KEY, stored);
  run();
  expect(root.hasAttribute("data-place")).toBe(false);
});

it.each(["region", "near-me", "station"])("marks a stored %s place", (kind) => {
  localStorage.setItem(PLACE_KEY, JSON.stringify({ kind, regionId: "johor", stationId: "x" }));
  run();
  expect(root.dataset.place).toBe("stored");
});

it("is plain, small and cannot end a script tag early", () => {
  expect(BEFORE_PAINT.toLowerCase()).not.toContain("</script");
  expect(BEFORE_PAINT).not.toContain("<!--");
  expect(BEFORE_PAINT.length).toBeLessThan(1000);
  expect(BEFORE_PAINT).not.toContain("selangor");
});

it.each([
  ["dark", false],
  ["light", true],
  ["auto", true],
  ["auto", false],
  ["junk", true],
  ["junk", false],
  [null, true],
  [null, false],
])("agrees with useTheme for %j on a dark=%s device", (stored, dark) => {
  setDevice(dark);
  if (stored !== null) localStorage.setItem(THEME_KEY, stored);
  run();
  const { result } = renderHook(() => useTheme());
  expect(result.current.theme).toBe(root.dataset.theme);
});

it("marks Malay as unread, because the page arrives in English", () => {
  localStorage.setItem(LANGUAGE_KEY, "bm");
  run();
  expect(root.dataset.language).toBe("unread");
  expect(root.lang).toBe("ms");
});

it.each(["en", "junk", null])("marks nothing when %j is the stored language", (language) => {
  if (language) localStorage.setItem(LANGUAGE_KEY, language);
  run();
  expect(root.hasAttribute("data-language")).toBe(false);
  expect(root.lang).toBe("en");
});

it("shows the English page after five seconds if nothing has read the language by then", () => {
  vi.useFakeTimers();
  localStorage.setItem(LANGUAGE_KEY, "bm");
  run();
  vi.advanceTimersByTime(4900);
  expect(root.dataset.language).toBe("unread");
  expect(root.lang).toBe("ms");
  vi.advanceTimersByTime(200);
  expect(root.hasAttribute("data-language")).toBe(false);
  expect(root.lang, "a screen reader has to read English as English").toBe("en");
  run();
  root.dataset.language = "read";
  vi.advanceTimersByTime(6000);
  expect(root.dataset.language).toBe("read");
  expect(root.lang).toBe("ms");
});
