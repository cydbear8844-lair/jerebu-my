// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { startTransition } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import StationPage from "@/app/station/[stationId]/page";
import type { MalaysiaMap } from "@/components/malaysia-map";
import { AppShell } from "@/components/shell/app-shell";
import { useSnapshotView } from "@/components/snapshot-gate";
import {
  hoursBefore,
  KL_READINGS,
  testSnapshot,
  type TestReading,
} from "@/components/test-snapshots";
import { siteReachable } from "@/lib/reachable";
import type { Snapshot } from "@/lib/types";
import { StationScreen } from "./station-screen";

const { router, map } = vi.hoisted(() => ({
  router: { refresh: vi.fn() },
  map: { fails: false },
}));
vi.mock("next/navigation", () => ({
  usePathname: () => "/station/cheras",
  useRouter: () => router,
}));
vi.mock("@/lib/reachable", () => ({ siteReachable: vi.fn() }));
vi.mock("@/components/malaysia-map", () => ({
  MalaysiaMap: ({ regionId, station }: Parameters<typeof MalaysiaMap>[0]) => {
    if (map.fails) throw new Error("no map code");
    return <p data-testid="map">{`${station?.name} in ${regionId}`}</p>;
  },
}));
vi.mock("@/components/history-chart", () => ({
  HistoryChart: ({ points }: { points: unknown[] }) => (
    <p data-testid="history-chart">{points.length} points</p>
  ),
}));

class Observer {
  static all: Observer[] = [];
  targets: Element[] = [];
  constructor(private callback: IntersectionObserverCallback) {
    Observer.all.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
  }
  unobserve() {}
  disconnect() {
    this.targets = [];
  }
  enter() {
    const entries = this.targets.map((target) => ({
      target,
      isIntersecting: true,
      boundingClientRect: { bottom: 500 },
    }));
    if (entries.length)
      this.callback(entries as unknown as IntersectionObserverEntry[], this as never);
  }
}
const scroll = () => act(async () => Observer.all.forEach((observer) => observer.enter()));

const EARLIER = hoursBefore(4);
function Replay() {
  const { playback } = useSnapshotView();
  return <button onClick={() => playback.seek(EARLIER)}>Replay</button>;
}
const page = (snapshot: Snapshot, stationId: string, promise: Promise<Snapshot>) => (
  <AppShell promise={promise} guess={null} mode={snapshot.mode}>
    <StationScreen stationId={stationId} />
    <Replay />
  </AppShell>
);
async function open(
  snapshot: Snapshot = testSnapshot("live", KL_READINGS),
  stationId = "cheras",
  lang = "en",
) {
  localStorage.setItem("jerebu-language", lang);
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(page(snapshot, stationId, Promise.resolve(snapshot)));
  });
  return {
    async refresh(next: Snapshot) {
      await act(async () =>
        startTransition(() => view.rerender(page(next, stationId, Promise.resolve(next)))),
      );
    },
  };
}
const covered = (change: Partial<NonNullable<Snapshot["coverage"]>> = {}): Partial<Snapshot> => ({
  coverage: {
    discovered: 4,
    requested: 4,
    received: 4,
    omitted: 0,
    failed: 0,
    limited: false,
    ...change,
  },
});
const tile = (kind: string) => screen.getByTestId(`tile-${kind}`);
const tiles = () =>
  screen.getAllByTestId(/^tile-/).map((item) => item.getAttribute("data-testid")!.slice(5));
const heading = () => screen.getByRole("heading", { level: 1 });
const main = () => screen.getByRole("main");
const historyRequests = () =>
  vi
    .mocked(fetch)
    .mock.calls.map(([url]) => new URL(String(url), "http://localhost"))
    .filter((url) => url.pathname === "/api/history");

beforeEach(() => {
  localStorage.clear();
  map.fails = false;
  Observer.all = [];
  router.refresh.mockReset();
  vi.mocked(siteReachable).mockReset().mockResolvedValue(true);
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const url = new URL(input, "http://localhost");
      const { searchParams: query } = url;
      if (url.pathname === "/api/history")
        return Response.json({
          points: [{ observedAt: query.get("end"), value: 81 }],
          sourceId: "demo-mys-ipu",
          indexScale: "MY_IPU",
          start: query.get("start"),
          end: query.get("end"),
        });
      if (query.get("at")) {
        const then: TestReading[] = [["Cheras", "kuala-lumpur", 120, hoursBefore(4.5)]];
        const frame = testSnapshot("demo", then);
        return Response.json({
          ...frame,
          asOf: query.get("at"),
          observations: frame.observations.map((o) => ({ ...o, fetchedAt: hoursBefore(4.4) })),
        });
      }
      return Response.json({}, { status: 503 });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("a station with a current reading", () => {
  it("shows its own reading under its name, not the highest of its region", async () => {
    await open(testSnapshot("live", KL_READINGS), "setapak");
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(heading()).toHaveTextContent(/^Setapak$/);
    expect(screen.getByTestId("reading-value")).toHaveTextContent("40 AQI");
    expect(screen.getByTestId("landscape")).toHaveAttribute("data-level", "good");
    expect(screen.getByTestId("reading")).toHaveTextContent("Measured at 10:00");
    expect(tiles()).toEqual(["advice", "wind", "location", "source"]);
  });

  it("links to its region", async () => {
    await open();
    expect(screen.getByRole("link", { name: "Station in Kuala Lumpur" })).toHaveAttribute(
      "href",
      "/region/kuala-lumpur",
    );
  });

  it("gives when it was measured and retrieved, and where it is", async () => {
    await open();
    expect(tile("source")).toHaveTextContent("Measured21 Dec 2026, 10:00 MYT");
    expect(tile("source")).toHaveTextContent("Retrieved21 Dec 2026, 12:00 MYT");
    expect(tile("source")).toHaveTextContent("Current observations only.");
    expect(tile("location")).toHaveTextContent("Coordinates3.1400° N, 101.6900° E");
    expect(tile("location")).toHaveTextContent(
      "Provider location. Physical monitoring-site identity has not been independently verified.",
    );
    expect(historyRequests()).toHaveLength(0);
  });

  it("does the same in Malay", async () => {
    await open(testSnapshot("live", KL_READINGS), "cheras", "bm");
    expect(screen.getByRole("link", { name: "Stesen di Kuala Lumpur" })).toBeVisible();
    expect(tile("location")).toHaveTextContent("Lokasi stesen");
    expect(tile("location")).toHaveTextContent("3.1400° U, 101.6900° T");
    expect(tile("location")).toHaveTextContent(
      "Lokasi pembekal. Identiti stesen fizikal belum disahkan secara bebas.",
    );
  });

  it("can be saved and shared", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Save location" }));
    expect(localStorage.getItem("jerebu-saved")).toBe('["cheras"]');
    expect(screen.getByRole("button", { name: "Share" })).toBeVisible();
  });
});

describe("the small map", () => {
  it("loads only when it comes near the view, with its credit beside it from the start", async () => {
    await open();
    expect(screen.queryByTestId("map")).toBeNull();
    for (const name of ["OpenStreetMap contributors", "ODbL 1.0", "geoBoundaries"])
      expect(within(tile("location")).getByRole("link", { name })).toBeVisible();
    await scroll();
    expect(await screen.findByTestId("map")).toHaveTextContent("Cheras in kuala-lumpur");
  });

  it("leaves the coordinates and a plain line when it fails", async () => {
    vi.spyOn(console, "error").mockImplementation(() => {});
    map.fails = true;
    await open();
    await scroll();
    expect(
      await screen.findByText(
        "The map isn't available. The coordinates above show where the station is.",
      ),
    ).toBeVisible();
    expect(tile("location")).toHaveTextContent("3.1400° N, 101.6900° E");
  });
});

describe("a station without a current reading", () => {
  it("shows the last one in a small line, and the nearest regions that have one", async () => {
    await open(
      testSnapshot("live", [
        ["Cheras", "kuala-lumpur", 81, hoursBefore(5)],
        ["Klang", "selangor", 33],
      ]),
    );
    expect(heading()).toHaveTextContent(/^Cheras$/);
    expect(screen.getByTestId("landscape")).toHaveAttribute("data-level", "none");
    expect(screen.getByTestId("reading")).toHaveTextContent("No reading right now");
    expect(screen.getByTestId("reading")).toHaveTextContent("Last reading: 81 at 07:00");
    expect(screen.queryByTestId("reading-value")).toBeNull();
    expect(tiles()[0]).toBe("around");
    expect(within(tile("around")).getByRole("link", { name: /^Selangor/ })).toBeVisible();
    expect(
      within(screen.getByTestId("reading")).getByRole("button", {
        name: "Get the latest readings",
      }),
    ).toBeVisible();
  });
});

describe("a station that is not in the list", () => {
  const UNAVAILABLE = "This station's readings aren't available right now";

  it.each([
    ["limited", covered({ limited: true })],
    ["omitted", covered({ omitted: 1 })],
    ["failed", covered({ failed: 1 })],
    ["unavailable", { status: "unavailable" as const, message: "WAQI request failed." }],
  ])("is not called missing while coverage is %s", async (_, change) => {
    await open(testSnapshot("live", KL_READINGS, change), "waqi-1");
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(heading()).toHaveTextContent(UNAVAILABLE);
    expect(main()).not.toHaveTextContent(/find that page|Demo|\d/);
    expect(screen.getByRole("button", { name: "Try again" })).toBeVisible();
    expect(screen.getByRole("link", { name: "Choose a place" })).toHaveAttribute("href", "/places");
  });

  it("gives the reason, in Malay and then in English", async () => {
    await open(testSnapshot("live", KL_READINGS, covered({ failed: 1 })), "waqi-1", "bm");
    expect(document.documentElement).toHaveAttribute("lang", "ms");
    expect(heading()).toHaveTextContent("Bacaan stesen ini tidak tersedia buat masa ini");
    expect(main()).toHaveTextContent(
      "Tidak semua stesen ditunjukkan buat masa ini, jadi kami tidak dapat memastikan sama ada stesen ini masih menghantar bacaan.",
    );
    expect(screen.getByRole("link", { name: "Pilih tempat" })).toBeVisible();
    fireEvent.click(screen.getByRole("button", { name: "EN" }));
    expect(heading()).toHaveTextContent(UNAVAILABLE);
    expect(main()).toHaveTextContent(
      "Not all stations are shown right now, so we can't tell whether this one still reports.",
    );
    expect(main()).not.toHaveTextContent(/minute|later|load/);
    cleanup();
    await open(
      testSnapshot("live", [], { status: "unavailable", message: "WAQI request failed." }),
    );
    expect(main()).toHaveTextContent(/The service that supplies the readings didn't answer/);
  });

  it("does not exist when the list is complete, and in demo mode", async () => {
    await open(testSnapshot("live", KL_READINGS, covered()), "waqi-1");
    expect(heading()).toHaveTextContent("We can't find that page");
    expect(screen.queryByRole("button", { name: "Try again" })).toBeNull();
    cleanup();
    await open(testSnapshot("demo", KL_READINGS), "waqi-1");
    expect(heading()).toHaveTextContent("We can't find that page");
  });

  it("appears after another try, without a reload", async () => {
    const view = await open(
      testSnapshot("live", [["Klang", "selangor", 33]], covered({ failed: 1 })),
    );
    const button = screen.getByRole("button", { name: "Try again" });
    button.focus();
    await act(async () => fireEvent.click(button));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await view.refresh(testSnapshot("live", KL_READINGS, covered()));
    expect(heading()).toHaveTextContent(/^Cheras$/);
    expect(screen.getByTestId("reading-value")).toHaveTextContent("81 AQI");
    expect(heading()).toHaveFocus();
  });

  it.each(["Try again", "Choose a place"])(
    "hands the focus on from %s when another try shows that there is no such station",
    async (name) => {
      const view = await open(testSnapshot("live", KL_READINGS, covered({ failed: 1 })), "waqi-1");
      screen.getByText(name).closest<HTMLElement>("a, button")!.focus();
      await view.refresh(testSnapshot("live", KL_READINGS, covered()));
      expect(heading()).toHaveTextContent("We can't find that page");
      expect(heading()).toHaveFocus();
    },
  );
});

describe("demo mode", () => {
  it("calls the station fictional and shows its simulated history", async () => {
    await open(testSnapshot("demo", KL_READINGS));
    expect(screen.getByText("Demo: simulated readings")).toBeVisible();
    expect(tile("location")).toHaveTextContent(
      "Fictional monitoring station. All readings are simulated.",
    );
    expect(tiles()).toEqual(["advice", "wind", "location", "source", "history"]);
    expect(await screen.findByTestId("history-chart")).toBeVisible();
    expect(historyRequests()[0].searchParams.get("stationId")).toBe("cheras");
    expect(main()).not.toHaveTextContent(/AQI|AirNow|WAQI/);
  });

  it("shows the same time as the map's playback, in the history too", async () => {
    await open(testSnapshot("demo", KL_READINGS));
    await screen.findByTestId("history-chart");
    vi.mocked(fetch).mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Replay" }));
    await waitFor(() => expect(screen.getByTestId("reading-value")).toHaveTextContent(/^120 IPU$/));
    expect(screen.getByTestId("reading")).toHaveTextContent("Measured at 07:30");
    await waitFor(() => expect(historyRequests().length).toBeGreaterThan(0));
    for (const { searchParams } of historyRequests())
      expect(Date.parse(searchParams.get("end")!)).toBeLessThanOrEqual(Date.parse(EARLIER));
  });
});

it("reads no snapshot of its own: the page only passes the station's id on", async () => {
  const element = await StationPage({ params: Promise.resolve({ stationId: "waqi-1" }) });
  expect(element.type).toBe(StationScreen);
  expect(element.props).toEqual({ stationId: "waqi-1" });
});
