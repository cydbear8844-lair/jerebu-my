// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { startTransition } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import RegionPage, { generateMetadata } from "@/app/region/[slug]/page";
import { AppShell } from "@/components/shell/app-shell";
import { useSnapshotView } from "@/components/snapshot-gate";
import {
  hoursBefore,
  KL_READINGS,
  testSnapshot,
  type TestReading,
} from "@/components/test-snapshots";
import { siteReachable } from "@/lib/reachable";
import { getRegion } from "@/lib/regions";
import type { Snapshot } from "@/lib/types";
import { RegionScreen } from "./region-screen";

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn() } }));
vi.mock("next/navigation", () => ({
  usePathname: () => "/region/kuala-lumpur",
  useRouter: () => router,
  notFound: () => {
    throw new Error("NEXT_NOT_FOUND");
  },
}));
vi.mock("@/lib/reachable", () => ({ siteReachable: vi.fn() }));
vi.mock("@/components/history-chart", () => ({
  HistoryChart: ({ points }: { points: unknown[] }) => (
    <p data-testid="history-chart">{points.length} points</p>
  ),
}));

const EARLIER = hoursBefore(4);
function Replay() {
  const { playback } = useSnapshotView();
  return <button onClick={() => playback.seek(EARLIER)}>Replay</button>;
}
const page = (snapshot: Snapshot, slug: string, promise: Promise<Snapshot>) => (
  <AppShell promise={promise} guess={null} mode={snapshot.mode}>
    <RegionScreen region={getRegion(slug)!} />
    <Replay />
  </AppShell>
);
async function open(
  snapshot: Snapshot = testSnapshot("live", KL_READINGS),
  slug = "kuala-lumpur",
  lang = "en",
) {
  localStorage.setItem("jerebu-language", lang);
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(page(snapshot, slug, Promise.resolve(snapshot)));
  });
  return {
    async refresh(next: Snapshot) {
      await act(async () =>
        startTransition(() => view.rerender(page(next, slug, Promise.resolve(next)))),
      );
    },
  };
}
const kl = (...readings: [string, number | null, string?][]) =>
  testSnapshot(
    "live",
    readings.map(([name, value, at]): TestReading => [name, "kuala-lumpur", value, at]),
  );
const tile = (kind: string) => screen.getByTestId(`tile-${kind}`);
const tiles = () =>
  screen.getAllByTestId(/^tile-/).map((item) => item.getAttribute("data-testid")!.slice(5));
const rows = () =>
  within(tile("stations"))
    .queryAllByRole("listitem")
    .map((row) => row.textContent!.replace(/\s+/g, " ").trim());
const main = () => screen.getByRole("main");
const sort = (value: string) =>
  fireEvent.change(screen.getByRole("combobox", { name: "Sort stations" }), { target: { value } });
const search = (value: string) =>
  fireEvent.change(screen.getByRole("searchbox", { name: "Search stations" }), {
    target: { value },
  });
/** Every request that the page sent for a station's history. */
const historyRequests = () =>
  vi
    .mocked(fetch)
    .mock.calls.map(([url]) => new URL(String(url), "http://localhost"))
    .filter((url) => url.pathname === "/api/history");

beforeEach(() => {
  localStorage.clear();
  router.refresh.mockReset();
  vi.mocked(siteReachable).mockReset().mockResolvedValue(true);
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
        const frame = testSnapshot("demo", [["Cheras", "kuala-lumpur", 120, hoursBefore(4.5)]]);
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
});

describe("the reading of a region", () => {
  it("is on top, under one heading with the region's name and a sky at its level", async () => {
    await open();
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Kuala Lumpur$/);
    expect(screen.getByTestId("landscape")).toHaveAttribute("data-level", "moderate");
    expect(screen.getByTestId("reading-value")).toHaveTextContent("81 AQI");
    expect(screen.getByTestId("reading")).toHaveTextContent(
      "Highest of 3 stations reporting: Cheras, 10:00",
    );
    expect(tiles()).toEqual(["advice", "place", "stations", "range", "wind", "source"]);
    expect(tile("advice")).toHaveTextContent("It's a good day to be active outside.");
  });

  it("gives the time of the station with the highest reading, not of a newer one", async () => {
    await open(kl(["Station A", 200, hoursBefore(2)], ["Station B", 20, hoursBefore(0)]));
    expect(screen.getByTestId("reading")).toHaveTextContent("Station A, 10:00");
    expect(tile("source")).toHaveTextContent("Measured21 Dec 2026, 10:00 MYT");
  });

  it.each([
    ["en", "On the map", "See on the map", "Selangor, with the thick outline: Moderate"],
    ["bm", "Pada peta", "Lihat pada peta", "Selangor, bergaris tebal: Sederhana"],
  ] as const)(
    "is marked on a small map beside the link to the map in %s",
    async (lang, title, link, note) => {
      await open(testSnapshot("live", [["Klang", "selangor", 81]]), "selangor", lang);
      const map = within(tile("place"));
      expect(map.getByRole("heading", { name: title })).toBeVisible();
      expect(map.getByRole("link", { name: link })).toHaveAttribute("href", "/map#region=selangor");
      expect(tile("place")).toHaveTextContent(note);
      const marked = [...map.getByTestId("still-map").querySelectorAll("[data-current]")];
      expect(new Set(marked.map((part) => part.getAttribute("data-region")))).toEqual(
        new Set(["selangor"]),
      );
      expect(screen.queryByTestId("map-shell")).toBeNull();
    },
  );

  it.each([
    ["en", "Selangor, with the thick outline: No reading right now"],
    ["bm", "Selangor, bergaris tebal: Tiada bacaan buat masa ini"],
  ] as const)("is marked on the map without a current reading too in %s", async (lang, note) => {
    const old = testSnapshot("live", [["Klang", "selangor", 81, hoursBefore(5)]]);
    await open(old, "selangor", lang);
    expect(tile("place")).toHaveTextContent(note);
    const shape = tile("place").querySelector('path[data-region="selangor"]');
    expect(shape).toHaveAttribute("data-current", "true");
    expect(shape).toHaveAttribute("data-level", "none");
  });

  it("says how many of its stations are shown, and that past readings are not kept", async () => {
    const live = testSnapshot("live", KL_READINGS);
    await open({
      ...live,
      coverage: {
        discovered: 80,
        requested: 45,
        received: 4,
        omitted: 0,
        failed: 0,
        limited: true,
        byRegion: { "kuala-lumpur": 13 },
      },
    });
    expect(tile("source")).toHaveTextContent("3 of 13 stations shown");
    expect(tile("source")).toHaveTextContent("Current observations only.");
    expect(screen.getByRole("link", { name: "History & coverage" })).toHaveAttribute(
      "href",
      "/about#history",
    );
    expect(historyRequests()).toHaveLength(0);
    expect(main()).not.toHaveTextContent(/IPU|simulated/i);
  });

  it("has neither the swiper nor the location button of Home", async () => {
    await open();
    expect(screen.queryByRole("button", { name: /Next place|exact location/ })).toBeNull();
  });

  it("can be saved and shared", async () => {
    await open();
    fireEvent.click(screen.getByRole("button", { name: "Save location" }));
    expect(localStorage.getItem("jerebu-saved")).toBe('["kuala-lumpur"]');
    expect(screen.getByRole("button", { name: "Share" })).toBeVisible();
  });

  it("speaks Malay", async () => {
    await open(testSnapshot("live", KL_READINGS), "kuala-lumpur", "bm");
    expect(screen.getByRole("link", { name: "Lihat pada peta" })).toBeVisible();
    expect(screen.getByRole("heading", { name: "Stesen" })).toBeVisible();
    expect(tile("range")).toHaveTextContent("Terendah dan tertinggi");
    expect(rows()[0]).toBe("Batu Muda 62 AQI Sederhana Diukur pada 10:00");
  });
});

describe("the stations", () => {
  const mixed = kl(
    ["Batu Muda", 0],
    ["Cheras", 81],
    ["Ampang", 150, hoursBefore(5)],
    ["Setapak", null],
    ["Děsa", 40],
  );

  it("link to their own pages, with value, level and time", async () => {
    await open();
    expect(rows()).toEqual([
      "Batu Muda 62 AQI Moderate Measured at 10:00",
      "Cheras 81 AQI Moderate Measured at 10:00",
      "Setapak 40 AQI Good Measured at 10:00",
    ]);
    expect(within(tile("stations")).getByRole("link", { name: "Cheras" })).toHaveAttribute(
      "href",
      "/station/cheras",
    );
  });

  it("show an old value only as the last reading, without a level", async () => {
    await open(mixed);
    expect(rows()).toEqual([
      "Ampang Old reading Last reading: 150 at 07:00",
      "Batu Muda 0 AQI Good Measured at 10:00",
      "Cheras 81 AQI Moderate Measured at 10:00",
      "Děsa 40 AQI Good Measured at 10:00",
      "Setapak No data",
    ]);
  });

  it("sort by value with zero above the stations that have no current reading", async () => {
    await open(mixed);
    sort("value");
    expect(rows().map((row) => row.split(" ")[0])).toEqual([
      "Cheras",
      "Děsa",
      "Batu",
      "Ampang",
      "Setapak",
    ]);
    sort("name");
    expect(rows()[0]).toMatch(/^Ampang/);
  });

  it("are found by name, whatever the case and accents", async () => {
    await open(mixed);
    search("  DESA ");
    expect(rows()).toHaveLength(1);
    expect(within(tile("stations")).getByRole("status")).toHaveTextContent("1 station matches");
    search("a");
    expect(within(tile("stations")).getByRole("status")).toHaveTextContent("5 stations match");
  });

  it("say when none matches, and come back when the search is cleared", async () => {
    await open(mixed);
    expect(within(tile("stations")).getByRole("status")).toBeEmptyDOMElement();
    search("qqq");
    expect(rows()).toEqual([]);
    expect(within(tile("stations")).getByRole("status")).toHaveTextContent(
      "No matching stations. Try a different search.",
    );
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(rows()).toHaveLength(5);
    expect(screen.getByRole("searchbox")).toHaveFocus();
  });

  it("need no search or sort when there is only one, or none", async () => {
    await open(kl(["Cheras", 81]));
    expect(rows()).toHaveLength(1);
    expect(screen.queryByRole("searchbox")).toBeNull();
    expect(screen.queryByRole("combobox")).toBeNull();
    cleanup();
    await open(testSnapshot("live", KL_READINGS), "perlis");
    expect(rows()).toEqual([]);
    expect(tile("stations")).toHaveTextContent("No stations to show in this region right now.");
  });
});

describe("lowest and highest", () => {
  const text = () => tile("range").textContent!.replace(/\s+/g, " ");

  it("names both stations and uses current readings only", async () => {
    await open(
      kl(["Cheras", 81], ["Setapak", 40], ["Ampang", 150, hoursBefore(5)], ["Kepong", null]),
    );
    expect(text()).toContain("Lowest 40 AQI, Good Setapak");
    expect(text()).toContain("Highest 81 AQI, Moderate Cheras");
    expect(text()).not.toMatch(/Ampang|150|Kepong|–/);
  });

  it("counts zero as the lowest reading", async () => {
    await open(kl(["Cheras", 81], ["Setapak", 0]));
    expect(text()).toContain("Lowest 0 AQI, Good Setapak");
  });

  it("names the same station as the reading above when two are the highest", async () => {
    await open(kl(["Ampang", 81], ["Cheras", 81], ["Setapak", 40]));
    expect(screen.getByTestId("reading")).toHaveTextContent("3 stations reporting: Ampang");
    expect(text()).toContain("Highest 81 AQI, Moderate Ampang");
  });

  it("names one station, whatever the order of the list, when two are the lowest", async () => {
    await open(kl(["Ampang", 40], ["Batu Muda", 40], ["Cheras", 81]));
    expect(text()).toContain("Lowest 40 AQI, Good Batu Muda");
    cleanup();
    await open(kl(["Batu Muda", 40], ["Cheras", 81], ["Ampang", 40]));
    expect(text()).toContain("Lowest 40 AQI, Good Batu Muda");
  });

  it("names two stations when all readings are the same", async () => {
    await open(kl(["Cheras", 40], ["Ampang", 40]));
    expect(text()).toContain("Lowest 40 AQI, Good Cheras");
    expect(text()).toContain("Highest 40 AQI, Good Ampang");
  });

  it("does not make a range of a single reading", async () => {
    await open(kl(["Cheras", 81], ["Ampang", 150, hoursBefore(5)]));
    expect(text()).toContain("Only Cheras has a current reading.");
    expect(text()).toContain("81 AQI, Moderate");
    expect(text()).not.toMatch(/Lowest \d|Highest \d/);
  });

  it("says No data without a current reading", async () => {
    await open(kl(["Cheras", 81, hoursBefore(5)]));
    expect(text()).toMatch(/No data$/);
  });
});

describe("a region without a current reading", () => {
  const old = testSnapshot("live", [
    ["Cheras", "kuala-lumpur", 81, hoursBefore(5)],
    ["Klang", "selangor", 33],
  ]);

  it("says so under a neutral sky, with the last reading and the nearest regions", async () => {
    await open(old);
    expect(screen.getByTestId("landscape")).toHaveAttribute("data-level", "none");
    expect(screen.getByTestId("reading")).toHaveTextContent("No reading right now");
    expect(screen.getByTestId("reading")).toHaveTextContent("Last reading: 81 at 07:00, Cheras");
    expect(screen.queryByTestId("reading-value")).toBeNull();
    expect(tiles()[0]).toBe("around");
    expect(within(tile("around")).getByRole("link", { name: /^Selangor/ })).toHaveAttribute(
      "href",
      "/region/selangor",
    );
    expect(tile("advice")).toHaveTextContent("Advice needs a current reading.");
  });

  it("gets the latest readings on request and shows them", async () => {
    const view = await open(old);
    const button = within(screen.getByTestId("reading")).getByRole("button", {
      name: "Get the latest readings",
    });
    button.focus();
    await act(async () => fireEvent.click(button));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    await view.refresh(testSnapshot("live", KL_READINGS));
    expect(screen.getByTestId("reading-value")).toHaveTextContent("81 AQI");
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });
});

describe("live readings that are unavailable", () => {
  const DOWN = testSnapshot("live", [], { status: "unavailable", message: "WAQI rate limit" });

  it("name the region and the reason, and offer another try, never demo data", async () => {
    await open(DOWN);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Live readings aren't available right now",
    );
    expect(main()).toHaveTextContent("Kuala Lumpur");
    expect(main()).toHaveTextContent("Too many requests were made in a short time.");
    expect(main()).not.toHaveTextContent(/\d|IPU|Demo/);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("give the focus to the region's name when another try brings them", async () => {
    const view = await open(DOWN);
    const button = screen.getByRole("button", { name: "Try again" });
    button.focus();
    await act(async () => fireEvent.click(button));
    await view.refresh(DOWN);
    expect(button).toHaveFocus();
    await view.refresh(testSnapshot("live", KL_READINGS));
    expect(screen.getByRole("heading", { level: 1, name: "Kuala Lumpur" })).toHaveFocus();
  });

  it("leave the focus where the visitor has moved it meanwhile", async () => {
    const view = await open(DOWN);
    await act(async () => fireEvent.click(screen.getByRole("button", { name: "Try again" })));
    const elsewhere = screen.getAllByRole("link", { name: "Places" })[0];
    elsewhere.focus();
    await view.refresh(testSnapshot("live", KL_READINGS));
    expect(screen.getByTestId("reading-value")).toBeVisible();
    expect(elsewhere).toHaveFocus();
  });
});

describe("demo mode", () => {
  const demo = testSnapshot("demo", KL_READINGS);

  it("says that the readings are simulated and adds the history", async () => {
    await open(demo);
    expect(screen.getByText("Demo: simulated readings")).toBeVisible();
    expect(tiles()).toEqual(["advice", "place", "stations", "range", "wind", "source", "history"]);
    expect(await screen.findByTestId("history-chart")).toHaveTextContent("1 points");
    expect(historyRequests()[0].searchParams.get("stationId")).toBe("cheras");
    expect(main()).not.toHaveTextContent(/AQI|AirNow|WAQI/);
    expect(main()).not.toHaveTextContent("Current observations only.");
  });

  it("follows the time of the map's playback, in the history too", async () => {
    await open(demo);
    await screen.findByTestId("history-chart");
    vi.mocked(fetch).mockClear();
    fireEvent.click(screen.getByRole("button", { name: "Replay" }));
    await waitFor(() => expect(screen.getByTestId("reading-value")).toHaveTextContent(/^120 IPU$/));
    await waitFor(() => expect(historyRequests().length).toBeGreaterThan(0));
    for (const { searchParams } of historyRequests())
      expect(Date.parse(searchParams.get("end")!)).toBeLessThanOrEqual(Date.parse(EARLIER));
  });
});

describe("an example of a level", () => {
  const example = () => screen.queryByText("Example, not a reading");
  const start = () => {
    fireEvent.change(screen.getByRole("slider"), { target: { value: "0" } });
    expect(example()).toBeVisible();
    expect(screen.getByTestId("landscape")).toHaveAttribute("data-level", "good");
  };

  it("ends when new readings arrive, also when this place has the same one", async () => {
    const readings: TestReading[] = [["Cheras", "kuala-lumpur", 81, hoursBefore(1)]];
    const { refresh } = await open(testSnapshot("live", readings));
    start();
    await refresh(testSnapshot("live", readings, { asOf: hoursBefore(-0.5) }));
    expect(example()).toBeNull();
    expect(screen.getByTestId("landscape")).toHaveAttribute("data-level", "moderate");
  });

  it("ends when the hour changes in a replay", async () => {
    await open(
      testSnapshot("demo", [
        ["Cheras", "kuala-lumpur", 81],
        ["Cheras", "kuala-lumpur", 120, EARLIER],
      ]),
    );
    start();
    fireEvent.click(screen.getByRole("button", { name: "Replay" }));
    await waitFor(() => expect(example()).toBeNull());
  });
});

describe("the page itself", () => {
  const params = (slug: string) => ({ params: Promise.resolve({ slug }) });

  it("exists only for the 16 regions, by their exact lowercase names", async () => {
    await expect(RegionPage(params("kuala-lumpur"))).resolves.toBeTruthy();
    for (const slug of ["unknown", "Selangor", "constructor", ""])
      await expect(RegionPage(params(slug))).rejects.toThrow("NEXT_NOT_FOUND");
  });

  it("names the region in the browser tab", async () => {
    expect(await generateMetadata(params("negeri-sembilan"))).toEqual({ title: "Negeri Sembilan" });
    expect(await generateMetadata(params("unknown"))).toEqual({ title: "We can't find that page" });
  });
});
