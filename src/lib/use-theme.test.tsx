// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { createElement } from "react";
import { hydrateRoot } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { THEME_KEY } from "./storage-keys";
import { useTheme } from "./use-theme";

type Listener = () => void;
let dark = false;
let listeners = new Set<Listener>();

function installDevice() {
  listeners = new Set();
  window.matchMedia = ((query: string) => ({
    get matches() {
      return dark && query.includes("dark");
    },
    media: query,
    addEventListener: (_: string, fn: Listener) => listeners.add(fn),
    removeEventListener: (_: string, fn: Listener) => listeners.delete(fn),
  })) as unknown as typeof window.matchMedia;
}
function flipDevice(next: boolean) {
  dark = next;
  act(() => listeners.forEach((fn) => fn()));
}

const root = document.documentElement;

beforeEach(() => {
  dark = false;
  installDevice();
  localStorage.clear();
  root.removeAttribute("data-theme");
  root.style.colorScheme = "";
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.resetModules();
});

it("is auto and light on the server", () => {
  let seen: ReturnType<typeof useTheme> | undefined;
  function Probe() {
    seen = useTheme();
    return null;
  }
  renderToString(createElement(Probe));
  expect(seen).toMatchObject({ choice: "auto", theme: "light" });
});

it("reads the stored choice and treats anything else as auto", () => {
  localStorage.setItem(THEME_KEY, "dark");
  expect(renderHook(() => useTheme()).result.current).toMatchObject({
    choice: "dark",
    theme: "dark",
  });
  cleanup();
  localStorage.setItem(THEME_KEY, "purple");
  expect(renderHook(() => useTheme()).result.current).toMatchObject({
    choice: "auto",
    theme: "light",
  });
});

it("writes data-theme and color-scheme, never auto", () => {
  const { result } = renderHook(() => useTheme());
  expect(root.dataset.theme).toBe("light");
  act(() => result.current.setChoice("dark"));
  expect(localStorage.getItem(THEME_KEY)).toBe("dark");
  expect(root.dataset.theme).toBe("dark");
  expect(root.style.colorScheme).toBe("dark");
  act(() => result.current.setChoice("auto"));
  expect(localStorage.getItem(THEME_KEY)).toBe("auto");
  expect(root.dataset.theme).toBe("light");
  expect(root.hasAttribute("data-level")).toBe(false);
});

it("follows the device on Auto and ignores it on Light", () => {
  const { result } = renderHook(() => useTheme());
  flipDevice(true);
  expect(root.dataset.theme).toBe("dark");
  act(() => result.current.setChoice("light"));
  expect(root.dataset.theme).toBe("light");
  flipDevice(false);
  flipDevice(true);
  expect(root.dataset.theme).toBe("light");
  expect(result.current.theme).toBe("light");
});

it("removes the device listener on unmount", () => {
  const { unmount } = renderHook(() => useTheme());
  expect(listeners.size).toBeGreaterThan(0);
  unmount();
  expect(listeners.size).toBe(0);
});

it("keeps two components in step", () => {
  const a = renderHook(() => useTheme());
  const b = renderHook(() => useTheme());
  act(() => a.result.current.setChoice("dark"));
  expect(b.result.current.choice).toBe("dark");
  act(() => b.result.current.setChoice("light"));
  expect(a.result.current.choice).toBe("light");
});

it("applies a change made in another tab", () => {
  const { result } = renderHook(() => useTheme());
  localStorage.setItem(THEME_KEY, "dark");
  act(() => {
    window.dispatchEvent(new StorageEvent("storage", { key: THEME_KEY, newValue: "dark" }));
  });
  expect(result.current.choice).toBe("dark");
  expect(root.dataset.theme).toBe("dark");
});

it("lasts for the visit in every component when storage refuses the write", async () => {
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new Error("blocked");
  });
  const { useTheme: fresh } = await import("./use-theme");
  const a = renderHook(() => fresh());
  const b = renderHook(() => fresh());
  act(() => a.result.current.setChoice("dark"));
  expect(localStorage.getItem(THEME_KEY)).toBeNull();
  expect(a.result.current.choice).toBe("dark");
  expect(b.result.current.choice).toBe("dark");
  expect(root.dataset.theme).toBe("dark");
});

it("hydrates server markup with no warning and no wrong data-theme", async () => {
  localStorage.setItem(THEME_KEY, "dark");
  root.dataset.theme = "dark"; // set by the script before paint
  const seen: string[] = [];
  const observer = new MutationObserver(() => seen.push(root.dataset.theme ?? ""));
  observer.observe(root, { attributes: true, attributeFilter: ["data-theme"] });
  const error = vi.spyOn(console, "error").mockImplementation(() => {});
  function Probe() {
    const { theme } = useTheme();
    return createElement("p", null, theme);
  }
  const host = document.createElement("div");
  host.innerHTML = renderToString(createElement(Probe));
  expect(host.textContent).toBe("light");
  await act(async () => {
    hydrateRoot(host, createElement(Probe));
  });
  await Promise.resolve();
  observer.disconnect();
  expect(error).not.toHaveBeenCalled();
  expect(seen).not.toContain("light");
  expect(root.dataset.theme).toBe("dark");
  expect(host.textContent).toBe("dark");
});
