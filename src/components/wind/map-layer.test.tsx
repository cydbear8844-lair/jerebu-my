// @vitest-environment jsdom
import { cleanup, render, screen, waitFor } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, expect, it, vi } from "vitest";
import type { WindController } from "./controls";
import { WindMapLayer } from "./map-layer";

const state = vi.hoisted(() => ({
  map: null as object | null,
  broken: true,
  configured: [] as object[],
}));
vi.mock("../ui/map", () => ({ useMap: () => ({ map: state.map, isLoaded: Boolean(state.map) }) }));
vi.mock("../preferences", () => ({ usePreferences: () => ({ lang: "en" }) }));
vi.mock("./renderer", () => ({
  WindRenderer: class {
    constructor() {
      if (state.broken) throw new Error("WebGL2 is not available.");
    }
    setField() {}
    destroy() {}
    configure(options: object) {
      state.configured.push(options);
    }
  },
}));

afterEach(cleanup);

it("announces that the wind cannot be drawn in a place that was there before", async () => {
  const wind = { preferences: {}, field: null, chosen: true } as unknown as WindController;
  const { rerender } = render(<WindMapLayer wind={wind} theme="light" />);
  const status = screen.getByRole("status");
  expect(status).toBeEmptyDOMElement();
  state.map = {};
  rerender(<WindMapLayer wind={wind} theme="light" />);
  await waitFor(() => expect(status).toHaveTextContent("WebGL2 is not available."));
  expect(screen.getByRole("status")).toBe(status);
});

it("says nothing over the map about a wind that nobody asked for", async () => {
  state.map = {};
  const wind = { preferences: {}, field: null, chosen: false } as unknown as WindController;
  render(<WindMapLayer wind={wind} theme="light" />);
  await new Promise((resolve) => requestAnimationFrame(() => requestAnimationFrame(resolve)));
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
});

it("draws in ink at one strength over the levels, and as the visitor set it with wind alone", () => {
  state.map = {};
  state.broken = false;
  const wind = (mode: string) =>
    ({
      preferences: { mode, opacity: 0.3, shading: true, quality: "low" },
      field: null,
      still: false,
    }) as unknown as WindController;
  const view = render(<WindMapLayer wind={wind("combined")} theme="light" />);
  expect(state.configured.at(-1)).toMatchObject({ ink: true, opacity: 0.75, shading: false });
  view.rerender(<WindMapLayer wind={wind("wind")} theme="light" />);
  expect(state.configured.at(-1)).toMatchObject({ ink: false, opacity: 0.3, shading: true });
});
