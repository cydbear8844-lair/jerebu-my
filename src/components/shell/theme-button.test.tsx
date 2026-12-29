// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { THEME_KEY } from "@/lib/storage-keys";
import { ThemeButton } from "./theme-button";

const root = document.documentElement;

beforeEach(() => {
  localStorage.clear();
  root.removeAttribute("data-theme");
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener() {},
    removeEventListener() {},
  })) as unknown as typeof window.matchMedia;
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

const trigger = () => screen.getByRole("button", { name: /^Theme/ });
const open = () => fireEvent.click(trigger());
const items = () => screen.getAllByRole("menuitemradio");

it("names the button with the current choice and starts closed", () => {
  render(<ThemeButton />);
  expect(trigger().getAttribute("aria-label")).toBe("Theme: Auto");
  expect(trigger().getAttribute("aria-expanded")).toBe("false");
  expect(trigger().getAttribute("aria-haspopup")).toBe("menu");
  expect(screen.queryByRole("menu")).toBeNull();
});

it("shows the choice in the name after it changes", () => {
  localStorage.setItem(THEME_KEY, "dark");
  render(<ThemeButton />);
  expect(trigger().getAttribute("aria-label")).toBe("Theme: Dark");
});

it("opens a menu of three options with the current one checked and focused", () => {
  localStorage.setItem(THEME_KEY, "light");
  render(<ThemeButton />);
  open();
  expect(trigger().getAttribute("aria-expanded")).toBe("true");
  expect(screen.getByRole("menu", { name: "Theme" })).toBeTruthy();
  expect(items().map((item) => item.textContent)).toEqual(["Auto", "Light", "Dark"]);
  expect(items().map((item) => item.getAttribute("aria-checked"))).toEqual([
    "false",
    "true",
    "false",
  ]);
  expect(document.activeElement).toBe(items()[1]);
});

it("opens with Down on the checked option", () => {
  localStorage.setItem(THEME_KEY, "dark");
  render(<ThemeButton />);
  fireEvent.keyDown(trigger(), { key: "ArrowDown" });
  expect(screen.getByRole("menu")).toBeTruthy();
  expect(document.activeElement).toBe(items()[2]);
});

it("moves with Up and Down, wrapping, and with Home and End", () => {
  render(<ThemeButton />);
  open();
  fireEvent.keyDown(items()[0], { key: "ArrowUp" });
  expect(document.activeElement).toBe(items()[2]);
  fireEvent.keyDown(items()[2], { key: "ArrowDown" });
  expect(document.activeElement).toBe(items()[0]);
  fireEvent.keyDown(items()[0], { key: "ArrowDown" });
  expect(document.activeElement).toBe(items()[1]);
  fireEvent.keyDown(items()[1], { key: "End" });
  expect(document.activeElement).toBe(items()[2]);
  fireEvent.keyDown(items()[2], { key: "Home" });
  expect(document.activeElement).toBe(items()[0]);
});

it.each(["Enter", " "])("chooses the focused option with %j and returns focus", (key) => {
  render(<ThemeButton />);
  open();
  fireEvent.keyDown(items()[0], { key: "ArrowDown" });
  fireEvent.keyDown(items()[1], { key: "ArrowDown" });
  fireEvent.keyDown(items()[2], { key });
  expect(localStorage.getItem(THEME_KEY)).toBe("dark");
  expect(root.dataset.theme).toBe("dark");
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(trigger());
  expect(trigger().getAttribute("aria-label")).toBe("Theme: Dark");
});

it("chooses with a click and returns focus", () => {
  render(<ThemeButton />);
  open();
  fireEvent.click(items()[1]);
  expect(localStorage.getItem(THEME_KEY)).toBe("light");
  expect(document.activeElement).toBe(trigger());
});

it("closes on Escape and returns focus without changing the choice", () => {
  render(<ThemeButton />);
  open();
  fireEvent.keyDown(items()[0], { key: "Escape" });
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(trigger());
  expect(trigger().getAttribute("aria-expanded")).toBe("false");
  expect(localStorage.getItem(THEME_KEY)).toBeNull();
});

it("closes on Tab and leaves focus on the button so Tab goes on from there", () => {
  render(<ThemeButton />);
  open();
  fireEvent.keyDown(items()[0], { key: "Tab" });
  expect(screen.queryByRole("menu")).toBeNull();
  expect(document.activeElement).toBe(trigger());
});

it("is gone before the browser itself moves on from the button", () => {
  render(<ThemeButton />);
  open();
  let left: Element | null | undefined;
  // The browser moves the focus after the last listener, and Firefox before React's own update.
  document.addEventListener("keydown", () => (left = screen.queryByRole("menu")), { once: true });
  items()[0].dispatchEvent(new KeyboardEvent("keydown", { key: "Tab", bubbles: true }));
  expect(left).toBeNull();
  expect(document.activeElement).toBe(trigger());
});

it("closes on a press outside but keeps a press inside open", () => {
  render(
    <div>
      <ThemeButton />
      <p>elsewhere</p>
    </div>,
  );
  open();
  fireEvent.pointerDown(screen.getByRole("menu"));
  expect(screen.getByRole("menu")).toBeTruthy();
  fireEvent.pointerDown(screen.getByText("elsewhere"));
  expect(screen.queryByRole("menu")).toBeNull();
});

it("closes when the button is pressed again", () => {
  render(<ThemeButton />);
  open();
  open();
  expect(screen.queryByRole("menu")).toBeNull();
});

it("updates a second button when the choice changes", () => {
  render(
    <>
      <ThemeButton />
      <ThemeButton />
    </>,
  );
  const [first] = screen.getAllByRole("button", { name: /^Theme/ });
  fireEvent.click(first);
  fireEvent.click(items()[2]);
  act(() => {});
  expect(
    screen.getAllByRole("button", { name: /^Theme/ }).map((b) => b.getAttribute("aria-label")),
  ).toEqual(["Theme: Dark", "Theme: Dark"]);
});

it("turns its icon once after another choice, and not on arrival or for the same one", () => {
  localStorage.setItem(THEME_KEY, "dark");
  render(<ThemeButton />);
  const icon = () => trigger().querySelector("svg")!;
  const turns = () => icon().hasAttribute("data-just-changed");
  const choose = (at: number) => {
    open();
    fireEvent.click(items()[at]);
  };
  expect(turns()).toBe(false);
  choose(2);
  expect(turns()).toBe(false);
  choose(1);
  expect(turns()).toBe(true);
  fireEvent.animationEnd(icon());
  expect(turns()).toBe(false);
});
