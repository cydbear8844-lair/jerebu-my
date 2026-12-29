// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import type { ReactElement, ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import type { Snapshot } from "@/lib/types";
import RootLayout from "@/app/layout";
import StationPage from "@/app/station/[stationId]/page";
import { getRequestSnapshot } from "@/server/request-snapshot";
import { BEFORE_PAINT } from "./shell/before-paint";

vi.mock("next/navigation", () => ({
  usePathname: () => "/station/waqi-saved",
  useRouter: () => ({ refresh: vi.fn() }),
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("server-only", () => ({}));
vi.mock("@/server/request-snapshot", () => ({ getRequestSnapshot: vi.fn() }));
vi.mock("@/server/location-guess", () => ({ guessRegion: async () => null }));
const snapshot: Snapshot = {
  mode: "live",
  status: "unavailable",
  message: "Provider request timed out.",
  asOf: "2026-10-19T00:00:00Z",
  sourceId: "waqi",
  indexScale: "WAQI_AQI",
  stations: [],
  observations: [],
  summaries: [],
};
/** The shell from the real root layout, without the document around it. */
async function openLayout(children: ReactNode) {
  const layout: ReactElement<{ children: ReactElement<{ children: ReactNode }>[] }> =
    await RootLayout({ children });
  const [, body] = layout.props.children;
  await act(async () => {
    render(body.props.children);
  });
}

beforeEach(() => {
  localStorage.clear();
  vi.mocked(getRequestSnapshot).mockResolvedValue(snapshot);
});
afterEach(cleanup);

describe("JMY-007 layout and unavailable station integration", () => {
  it("sends the page before the readings, with the script before paint and a no-script line", async () => {
    vi.mocked(getRequestSnapshot).mockReturnValue(new Promise(() => {}));
    const html = renderToStaticMarkup(await RootLayout({ children: <main id="main" /> }));
    expect(html).toContain(`<head><script>${BEFORE_PAINT}</script>`);
    expect(html).toMatch(/<noscript>.*needs JavaScript.*memerlukan JavaScript.*<\/noscript>/);
    expect(html).toContain("Getting the latest readings");
  });

  it("renders BM footer from the actual root layout and follows EN switching", async () => {
    localStorage.setItem("jerebu-language", "bm");
    await openLayout(<main id="main" />);
    expect(document.documentElement).toHaveAttribute("lang", "ms");
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Peneroka kualiti udara Malaysia");
    expect(screen.getByRole("contentinfo")).toHaveTextContent(
      "Data sempadan © penyumbang OpenStreetMap · ODbL",
    );
    expect(screen.getByRole("link", { name: "Data & Kredit" })).toHaveAttribute(
      "href",
      "/about#credits",
    );
    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(screen.getByRole("contentinfo")).toHaveTextContent("Malaysia air-quality explorer");
    expect(screen.getByRole("link", { name: "Data & Credits" })).toHaveAttribute(
      "href",
      "/about#credits",
    );
  });

  it.each([
    ["unavailable", "Perkhidmatan yang membekalkan bacaan tidak memberi respons."],
    ["partial", "Tidak semua stesen ditunjukkan buat masa ini"],
  ])("translates the actual %s station route and gives the reason", async (mode, reason) => {
    const data: Snapshot =
      mode === "partial"
        ? {
            ...snapshot,
            status: "available",
            coverage: {
              discovered: 2,
              requested: 2,
              received: 1,
              omitted: 1,
              failed: 0,
              limited: false,
            },
          }
        : snapshot;
    vi.mocked(getRequestSnapshot).mockClear().mockResolvedValue(data);
    localStorage.setItem("jerebu-language", "bm");
    await openLayout(await StationPage({ params: Promise.resolve({ stationId: "waqi-saved" }) }));
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(document.documentElement).toHaveAttribute("lang", "ms");
    expect(
      screen.getByRole("heading", { name: "Bacaan stesen ini tidak tersedia buat masa ini" }),
    ).toBeVisible();
    expect(screen.getByRole("main")).toHaveTextContent(reason);
    expect(screen.getByRole("main")).not.toHaveTextContent("Provider request timed out.");
    expect(screen.getByRole("link", { name: "Pilih tempat" })).toHaveAttribute("href", "/places");
    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(
      screen.getByRole("heading", { name: "This station's readings aren't available right now" }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "Choose a place" })).toHaveAttribute("href", "/places");
    // The layout's own load, and none by the page.
    expect(getRequestSnapshot).toHaveBeenCalledTimes(1);
  });
});
