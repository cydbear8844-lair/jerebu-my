// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { LocationActions } from "./location-actions";

beforeEach(() => localStorage.clear());
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("browser location preferences", () => {
  it("recovers malformed stored favourites and persists save/removal", () => {
    localStorage.setItem("jerebu-saved", "malformed JSON");
    render(<LocationActions id="selangor" />);
    fireEvent.click(screen.getByRole("button", { name: "Save location" }));
    expect(JSON.parse(localStorage.getItem("jerebu-saved")!)).toEqual(["selangor"]);
    expect(screen.getByRole("button", { name: "Remove saved location" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    fireEvent.click(screen.getByRole("button", { name: "Remove saved location" }));
    expect(JSON.parse(localStorage.getItem("jerebu-saved")!)).toEqual([]);
  });

  it("uses persisted BM labels while ignoring non-string saved entries", () => {
    localStorage.setItem("jerebu-language", "bm");
    localStorage.setItem("jerebu-saved", JSON.stringify([null, 42, "labuan"]));
    render(<LocationActions id="labuan" />);
    fireEvent.click(screen.getByRole("button", { name: "Buang lokasi tersimpan" }));
    expect(localStorage.getItem("jerebu-saved")).toBe("[]");
    expect(screen.getByRole("button", { name: "Simpan lokasi" })).toHaveAttribute(
      "aria-pressed",
      "false",
    );
  });

  it("keeps a saved place for the visit when the browser blocks storage", () => {
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
      throw new DOMException("blocked", "SecurityError");
    });
    render(<LocationActions id="perak" />);
    fireEvent.click(screen.getByRole("button", { name: "Save location" }));
    const remove = screen.getByRole("button", { name: "Remove saved location" });
    fireEvent.click(remove);
    expect(screen.getByRole("button", { name: "Save location" })).toBeVisible();
  });
});

describe("the bookmark", () => {
  const mark = () => screen.getByRole("button", { name: /location$/ }).querySelector("svg")!;
  const press = () => fireEvent.click(mark().closest("button")!);

  it("springs once when a press saves the place, and not when one removes it", () => {
    render(<LocationActions id="selangor" />);
    press();
    expect(mark()).toHaveAttribute("data-just-saved");
    fireEvent.animationEnd(mark());
    expect(mark()).not.toHaveAttribute("data-just-saved");
    press();
    expect(mark()).not.toHaveAttribute("data-just-saved");
    press();
    expect(mark()).toHaveAttribute("data-just-saved");
    // Removed before the spring has ended.
    press();
    expect(mark()).not.toHaveAttribute("data-just-saved");
  });

  it("rests on the page of a place that was saved before", () => {
    localStorage.setItem("jerebu-saved", JSON.stringify(["selangor"]));
    render(<LocationActions id="selangor" />);
    expect(mark().closest("button")).toHaveAttribute("aria-pressed", "true");
    expect(mark()).not.toHaveAttribute("data-just-saved");
  });
});

describe("sharing", () => {
  const share = () =>
    act(async () => fireEvent.click(screen.getByRole("button", { name: /^(Share|Link copied)$/ })));
  const clipboard = (writeText: (text: string) => Promise<void>) =>
    vi.stubGlobal("navigator", { clipboard: { writeText } });

  it("copies the address and says so", async () => {
    const writeText = vi.fn(async () => {});
    clipboard(writeText);
    render(<LocationActions id="perak" />);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
    await share();
    expect(writeText).toHaveBeenCalledWith(window.location.href);
    expect(screen.getByRole("button", { name: "Link copied" })).toBeVisible();
    expect(screen.getByRole("status")).toHaveTextContent("Link copied");
    expect(screen.queryByLabelText("Copy this link")).toBeNull();
  });

  it.each([
    ["refuses the clipboard", () => clipboard(async () => Promise.reject(new Error("denied")))],
    ["has no clipboard", () => vi.stubGlobal("navigator", {})],
  ])("gives the address to copy when the browser %s", async (_, prepare) => {
    prepare();
    render(<LocationActions id="perak" />);
    await share();
    const field = screen.getByRole<HTMLInputElement>("textbox", { name: "Copy this link" });
    expect(field).toHaveValue(window.location.href);
    expect(field).toHaveFocus();
    expect(field.selectionEnd).toBe(field.value.length);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });
});
