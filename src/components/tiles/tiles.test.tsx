// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { readFileSync } from "node:fs";
import { Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SnapshotGate, useSnapshotView } from "@/components/snapshot-gate";
import {
  hoursBefore,
  KL_READINGS,
  NOON,
  testSnapshot,
  type TestReading,
} from "@/components/test-snapshots";
import { HEAT_CAUTION } from "@/lib/advice";
import { cameFromTile, leaveFromTile } from "@/lib/from-tile";
import { windFrom } from "@/lib/i18n";
import { readingFor, type HomePlace } from "@/lib/place";
import { siteReachable } from "@/lib/reachable";
import { REGIONS } from "@/lib/regions";
import type { Snapshot } from "@/lib/types";
import { windVectorFrom, type WindField } from "@/lib/wind";
import { AdviceTile } from "./advice-tile";
import { AroundTile } from "./around-tile";
import { ClearestTile } from "./clearest-tile";
import { LevelsTile } from "./levels-tile";
import { MalaysiaTile } from "./malaysia-tile";
import { SourceTile } from "./source-tile";
import { WindTile } from "./wind-tile";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/reachable", () => ({ siteReachable: vi.fn() }));

const kl = { kind: "region", regionId: "kuala-lumpur", how: "chosen" } as const;
const malaysia = { kind: "malaysia" } as const;
const live = testSnapshot("live", KL_READINGS);
const demo = testSnapshot("demo", KL_READINGS);
const reading = (value: number | null) => testSnapshot("live", [["Cheras", "kuala-lumpur", value]]);

async function show(tile: ReactNode, snapshot: Snapshot = live, lang = "en") {
  localStorage.setItem("jerebu-language", lang);
  const promise = Promise.resolve(snapshot);
  await act(async () => {
    render(
      <Suspense>
        <SnapshotGate promise={promise}>{tile}</SnapshotGate>
      </Suspense>,
    );
  });
}
const showFor = (
  Tile: (props: { place: HomePlace; reading: ReturnType<typeof readingFor> }) => ReactNode,
  place: HomePlace,
  snapshot: Snapshot = live,
  lang = "en",
) => show(<Tile place={place} reading={readingFor(place, snapshot)} />, snapshot, lang);

class Observer {
  static all: Observer[] = [];
  targets: Element[] = [];
  constructor(private callback: IntersectionObserverCallback) {
    Observer.all.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
  }
  disconnect() {
    this.targets = [];
  }
  enter(isIntersecting: boolean) {
    const entries = this.targets.map((target) => ({ target, isIntersecting }));
    this.callback(entries as unknown as IntersectionObserverEntry[], this as never);
  }
}
const scroll = (inView = true) =>
  act(async () => Observer.all.forEach((observer) => observer.enter(inView)));

beforeEach(() => {
  localStorage.clear();
  Observer.all = [];
  router.refresh.mockClear();
  vi.mocked(siteReachable).mockReset().mockResolvedValue(true);
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => Response.json({}, { status: 503 })),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("AdviceTile", () => {
  const tile = () => screen.getByTestId("tile-advice");

  it("advises most people and sensitive groups, and credits AirNow", async () => {
    await showFor(AdviceTile, kl);
    expect(screen.getByRole("heading", { level: 2, name: "What to do" })).toBeVisible();
    expect(screen.getByText("Most people")).toBeVisible();
    expect(screen.getByText("It's a good day to be active outside.")).toBeVisible();
    expect(screen.getByText("Sensitive groups")).toBeVisible();
    expect(screen.getByText(/^Unusually sensitive people: consider/)).toBeVisible();
    expect(screen.getByRole("link", { name: /AirNow/ })).toHaveAttribute(
      "href",
      "https://document.airnow.gov/air-quality-guide-for-particle-pollution.pdf",
    );
    expect(tile()).toHaveTextContent(/general guidance for particle pollution, not medical advice/);
    expect(tile()).toHaveTextContent("Another pollutant may be driving the AQI.");
    expect(tile()).not.toHaveTextContent(/translation/);
    expect(screen.getByRole("link", { name: /^Read more/ })).toHaveTextContent(
      "Kementerian Kesihatan Malaysia, Jerebu: Panduan kesihatan untuk anda (hosted by the Department of Environment)",
    );
  });

  it("says the Malay text is a translation, with the host named in Malay", async () => {
    await showFor(AdviceTile, kl, live, "bm");
    expect(screen.getByRole("heading", { name: "Apa yang perlu dibuat" })).toBeVisible();
    expect(screen.getByText("Hari yang baik untuk aktif di luar.")).toBeVisible();
    expect(tile()).toHaveTextContent("Teks bahasa Melayu ini ialah terjemahan laman ini.");
    expect(screen.getByRole("link", { name: /^Baca lagi/ })).toHaveTextContent(
      "(dihoskan oleh Jabatan Alam Sekitar)",
    );
    expect(tile()).not.toHaveTextContent(/hosted by/);
  });

  it("opens the list of sensitive groups", async () => {
    await showFor(AdviceTile, kl);
    const list = screen.getByRole("list", { name: "Who is sensitive?", hidden: true });
    expect(list).not.toBeVisible();
    fireEvent.click(screen.getByText("Who is sensitive?"));
    expect(list).toBeVisible();
    expect(within(list).getAllByRole("listitem")).toHaveLength(5);
  });

  it.each([
    [150, false],
    [151, true],
    [301, true],
  ])("at %i, gives the heat caution: %s", async (value, shown) => {
    await showFor(AdviceTile, kl, reading(value));
    expect(screen.queryByText(HEAT_CAUTION.en) !== null).toBe(shown);
  });

  it("says once what is the same for everyone", async () => {
    await showFor(AdviceTile, kl, reading(0));
    expect(screen.getAllByText("It's a great day to be active outside.")).toHaveLength(1);
    expect(screen.getByText("Most people and sensitive groups")).toBeVisible();
  });

  it("names the region the Malaysia summary's advice is for", async () => {
    await showFor(AdviceTile, malaysia);
    expect(screen.getByRole("heading", { name: "What to do in Kuala Lumpur" })).toBeVisible();
    cleanup();
    await showFor(AdviceTile, malaysia, testSnapshot("live", []));
    expect(screen.getByRole("heading", { name: "What to do" })).toBeVisible();
  });

  it("gives no EPA advice beside simulated readings", async () => {
    await showFor(AdviceTile, kl, demo);
    expect(tile()).toHaveTextContent("Advice isn't shown for simulated readings.");
    expect(tile()).not.toHaveTextContent(/AirNow|active outside|sensitive/i);
  });

  it("asks for a current reading when there is only an old one", async () => {
    const old = testSnapshot("live", [["Cheras", "kuala-lumpur", 81, hoursBefore(5)]]);
    await showFor(AdviceTile, kl, old);
    expect(tile()).toHaveTextContent("Advice needs a current reading.");
    expect(tile()).not.toHaveTextContent(/active outside|AirNow/);
  });
});

describe("AroundTile", () => {
  const near: TestReading[] = [
    ["Cheras", "kuala-lumpur", 81],
    ["Klang", "selangor", 0],
    ["Precinct 8", "putrajaya", null],
    ["Nilai", "negeri-sembilan", 125],
    ["Ipoh", "perak", 60, hoursBefore(5)],
    ["Temerloh", "pahang", 40],
    ["Kuching", "sarawak", 30],
  ];
  const cheras = {
    kind: "station",
    regionId: "kuala-lumpur",
    stationId: "cheras",
    how: "chosen",
  } as const;
  const rows = () => screen.getAllByRole("listitem").map((row) => row.textContent);

  it("links to the three nearest regions with a reading, zero included", async () => {
    await showFor(AroundTile, kl, testSnapshot("live", near));
    expect(rows()).toEqual([
      "Selangor 0 AQI Good",
      "Negeri Sembilan 125 AQI Unhealthy for sensitive groups",
      "Pahang 40 AQI Good",
    ]);
    expect(screen.getAllByRole("link").map((link) => link.getAttribute("href"))).toEqual([
      "/region/selangor",
      "/region/negeri-sembilan",
      "/region/pahang",
    ]);
    expect(screen.getAllByTestId("around-bar")).toHaveLength(3);
  });

  it("fills a bar for a value of 1 and leaves it empty for 0", async () => {
    const low = testSnapshot("live", [
      ["Klang", "selangor", 0],
      ["Nilai", "negeri-sembilan", 1],
    ]);
    await showFor(AroundTile, kl, low);
    const [zero, one] = screen.getAllByTestId("around-bar");
    expect(zero).toBeEmptyDOMElement();
    expect(one).not.toBeEmptyDOMElement();
  });

  // The pale levels alone are under 3:1 on the light track, so the outline shows where a bar ends.
  it("outlines the filled part of a bar", () => {
    const css = readFileSync("src/components/tiles/tiles.css", "utf8");
    const rule = /^\.tile-around-track span \{([^}]*)\}/m.exec(css)?.[1];
    expect(rule).toContain("border: 1px solid var(--soft);");
  });

  it("gives every bar the same full length, however long its level word is", () => {
    const css = readFileSync("src/components/tiles/tiles.css", "utf8");
    const rule = /^\.tile-around-rows :is\(li, a\) \{([^}]*)\}/m.exec(css)?.[1];
    expect(rule).toContain("grid-template-columns: subgrid;");
  });

  it("measures from the station and leaves its own region out", async () => {
    const snapshot = testSnapshot("live", near);
    snapshot.stations[0].coordinates = [110.4, 1.6];
    await showFor(AroundTile, cheras, snapshot);
    expect(rows()[0]).toMatch(/^Sarawak/);
    expect(rows().join()).not.toMatch(/Kuala Lumpur/);
  });

  it("is left out when no other region has a reading, and for Malaysia", async () => {
    await showFor(AroundTile, kl, reading(81));
    expect(screen.queryByTestId("tile-around")).toBeNull();
    cleanup();
    await showFor(AroundTile, malaysia);
    expect(screen.queryByTestId("tile-around")).toBeNull();
  });

  it("lists the nearest regions with a reading when the place has none, in both languages", async () => {
    const perak = { ...kl, regionId: "perak" };
    await showFor(AroundTile, perak);
    expect(screen.getByRole("heading", { name: "Nearest regions with a reading" })).toBeVisible();
    expect(rows()).toEqual(["Selangor 33 AQI Good", "Kuala Lumpur 81 AQI Moderate"]);
    cleanup();
    await showFor(AroundTile, perak, live, "bm");
    expect(screen.getByRole("heading", { name: "Wilayah terdekat yang ada bacaan" })).toBeVisible();
  });

  it.each<[string, HomePlace, string, string]>([
    ["chosen", kl, "Around you", "Di sekitar anda"],
    ["remembered", { ...kl, how: "last" }, "Around you", "Di sekitar anda"],
    ["guessed", { ...kl, how: "guess" }, "Around you", "Di sekitar anda"],
    ["exact", { ...cheras, how: "nearest", distanceKm: 3 }, "Around you", "Di sekitar anda"],
    ["another region", { ...kl, how: "browsing" }, "Around Kuala Lumpur", "Sekitar Kuala Lumpur"],
    ["another station", { ...cheras, how: "browsing" }, "Around Cheras", "Sekitar Cheras"],
  ])("says what it is around for a place that is %s", async (_, place, en, bm) => {
    await showFor(AroundTile, place);
    expect(screen.getByRole("heading", { name: en })).toBeVisible();
    cleanup();
    await showFor(AroundTile, place, live, "bm");
    expect(screen.getByRole("heading", { name: bm })).toBeVisible();
  });

  it("grows its bars once they come into view", async () => {
    await showFor(AroundTile, kl);
    expect(screen.getByTestId("tile-around")).not.toHaveAttribute("data-seen");
    await scroll(false);
    expect(screen.getByTestId("tile-around")).not.toHaveAttribute("data-seen");
    await scroll();
    expect(screen.getByTestId("tile-around")).toHaveAttribute("data-seen");
  });

  it("uses the demo scale and Malay words", async () => {
    await showFor(AroundTile, kl, demo, "bm");
    expect(screen.getByRole("heading", { name: "Di sekitar anda" })).toBeVisible();
    expect(rows()).toEqual(["Selangor 33 IPU Baik"]);
  });
});

describe("ClearestTile", () => {
  const tile = () => screen.getByTestId("tile-clearest");

  it("names the lowest current region by its highest station", async () => {
    await show(
      <ClearestTile />,
      testSnapshot("live", [
        ["Cheras", "kuala-lumpur", 81],
        ["Batu Muda", "kuala-lumpur", 5],
        ["Klang", "selangor", 33],
        ["Ipoh", "perak", 10, hoursBefore(5)],
        ["Kangar", "perlis", null],
      ]),
    );
    expect(tile()).toHaveTextContent("Selangor");
    expect(tile()).toHaveTextContent("33 AQI");
    expect(tile()).toHaveTextContent("Good");
    expect(tile()).not.toHaveTextContent(/and \d+ other/);
  });

  it("says how many others tie, counting zero as a reading", async () => {
    const tie: TestReading[] = [
      ["Klang", "selangor", 0],
      ["Ipoh", "perak", 0],
      ["Kuching", "sarawak", 0],
      ["Cheras", "kuala-lumpur", 81],
    ];
    await show(<ClearestTile />, testSnapshot("live", tie));
    expect(tile()).toHaveTextContent("and 2 others");
    expect(tile()).toHaveTextContent("0 AQI");
    cleanup();
    await show(<ClearestTile />, testSnapshot("live", tie.slice(1)));
    expect(tile()).toHaveTextContent("and 1 other");
    expect(tile()).not.toHaveTextContent("others");
    cleanup();
    await show(<ClearestTile />, testSnapshot("live", tie), "bm");
    expect(tile()).toHaveTextContent("dan 2 lagi");
  });

  it("says so when no region has a current reading", async () => {
    await show(
      <ClearestTile />,
      testSnapshot("live", [["Cheras", "kuala-lumpur", 5, hoursBefore(5)]]),
    );
    expect(tile()).toHaveTextContent("No reading right now");
    expect(tile()).not.toHaveTextContent(/Kuala Lumpur|AQI/);
  });
});

describe("LevelsTile", () => {
  const rows = () =>
    screen.getAllByRole("listitem").map((row) => {
      const [, word, count] = /^(.*?) (\d+)/.exec(row.textContent!)!;
      return [word, Number(count)] as const;
    });

  it("counts every region once, on the six AQI levels and No data", async () => {
    await show(<LevelsTile />, testSnapshot("live", [...KL_READINGS, ["Ipoh", "perak", 0]]));
    expect(rows()).toEqual([
      ["Good", 2],
      ["Moderate", 1],
      ["Unhealthy for sensitive groups", 0],
      ["Unhealthy", 0],
      ["Very unhealthy", 0],
      ["Hazardous", 0],
      ["No data", 13],
    ]);
    expect(rows().reduce((sum, [, count]) => sum + count, 0)).toBe(16);
    expect(screen.queryByText(/Old reading/)).toBeNull();
  });

  it("uses the five IPU levels for simulated readings", async () => {
    await show(<LevelsTile />, demo);
    expect(rows().map(([word]) => word)).toEqual([
      "Good",
      "Moderate",
      "Unhealthy",
      "Very unhealthy",
      "Hazardous",
      "No data",
    ]);
  });

  it("puts every region under No data when none is current, and says how many are old", async () => {
    await show(
      <LevelsTile />,
      testSnapshot("live", [
        ["Cheras", "kuala-lumpur", 5, hoursBefore(5)],
        ["Kangar", "perlis", null],
      ]),
    );
    expect(rows().at(-1)).toEqual(["No data", 16]);
    expect(screen.getByText("Old reading: 1")).toBeVisible();
  });
});

describe("MalaysiaTile", () => {
  it("tells in words what the map shows, and opens the Map page", async () => {
    await show(
      <MalaysiaTile />,
      testSnapshot("live", [...KL_READINGS, ["Ipoh", "perak", 60, hoursBefore(5)]]),
    );
    const rows = screen.getAllByRole("listitem").map((row) => row.textContent);
    expect(rows).toHaveLength(3);
    expect(rows[0]).toBe("Moderate: Kuala Lumpur");
    expect(rows[1]).toBe("Good: Selangor");
    expect(rows[2]).toMatch(/^No data: Johor, Kedah/);
    expect(rows[2]).toContain("Perak (old reading)");
    const text = rows.join();
    for (const { name } of REGIONS) expect(text).toContain(name);
    expect(screen.getByText("Regions with a current reading: 2 of 16")).toBeVisible();
    expect(screen.getByRole("link", { name: "Open the map" })).toHaveAttribute("href", "/map");
    expect(screen.getByTestId("still-map")).toBeInTheDocument();
  });

  it("takes the way from the tile back when Home goes", async () => {
    Object.assign(document, { startViewTransition: vi.fn() });
    await show(<MalaysiaTile />);
    leaveFromTile();
    expect(cameFromTile()).toBe(true);
    cleanup();
    expect(cameFromTile()).toBe(false);
    Reflect.deleteProperty(document, "startViewTransition");
  });

  it("does the same in Malay, with nothing current", async () => {
    await show(<MalaysiaTile />, testSnapshot("live", []), "bm");
    expect(screen.getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByRole("listitem")).toHaveTextContent(/^Tiada data: Johor/);
    expect(screen.getByRole("link", { name: "Buka peta" })).toBeVisible();
  });
});

describe("SourceTile", () => {
  const counted = (byRegion?: Record<string, number>, snapshot = live): Snapshot => ({
    ...snapshot,
    coverage: {
      discovered: 80,
      requested: 45,
      received: 4,
      omitted: 0,
      failed: 0,
      limited: true,
      byRegion,
    },
  });
  const tile = () => screen.getByTestId("tile-source");
  const button = () => screen.getByRole("button", { name: "Get the latest readings" });

  it("says who supplies the reading, where and when it was measured, and its limits", async () => {
    await showFor(SourceTile, kl);
    expect(tile()).toHaveTextContent("ProviderWorld Air Quality Index project (WAQI)");
    expect(tile()).toHaveTextContent("StationCheras");
    expect(tile()).toHaveTextContent("Measured21 Dec 2026, 10:00 MYT");
    expect(tile()).toHaveTextContent("Retrieved21 Dec 2026, 12:00 MYT");
    expect(tile()).toHaveTextContent(/unvalidated/);
    expect(tile()).not.toHaveTextContent(/IPU|simulated/);
    expect(screen.getByRole("link", { name: "World Air Quality Index project" })).toBeVisible();
    expect(screen.getByRole("link", { name: "How this works" })).toHaveAttribute("href", "/about");
  });

  it("marks the station of an old reading as old", async () => {
    const old = testSnapshot("live", [["Cheras", "kuala-lumpur", 81, hoursBefore(5)]]);
    await showFor(SourceTile, kl, old);
    expect(tile()).toHaveTextContent("StationCheras (old reading)");
    expect(tile()).toHaveTextContent("Measured21 Dec 2026, 07:00 MYT");
    cleanup();
    await showFor(SourceTile, kl, testSnapshot("live", []));
    expect(tile()).not.toHaveTextContent(/Measured|StationCheras/);
  });

  it("says how many of the region's stations are shown", async () => {
    await showFor(SourceTile, kl, counted({ "kuala-lumpur": 13 }));
    expect(screen.getByText("3 of 13 stations shown")).toBeVisible();
    cleanup();
    await showFor(SourceTile, kl, counted({ "kuala-lumpur": 13 }), "bm");
    expect(screen.getByText("3 daripada 13 stesen ditunjukkan")).toBeVisible();
  });

  it.each([
    ["the count is unknown", undefined],
    ["the region has no count", { selangor: 5 }],
    ["the count is lower than the number shown", { "kuala-lumpur": 2 }],
  ])("leaves the station count out when %s", async (_, byRegion) => {
    await showFor(SourceTile, kl, counted(byRegion));
    expect(tile()).not.toHaveTextContent(/stations shown/);
  });

  it("counts the demo stations themselves, whatever the coverage says", async () => {
    await showFor(SourceTile, kl, demo);
    expect(tile()).toHaveTextContent("Stations in Kuala Lumpur3 of 3 stations shown");
    cleanup();
    await showFor(SourceTile, kl, counted({ "kuala-lumpur": 13 }, demo), "bm");
    expect(tile()).toHaveTextContent("3 daripada 3 stesen ditunjukkan");
  });

  it("says nothing about stations in a demo region without any", async () => {
    await showFor(SourceTile, { ...kl, regionId: "perak" }, demo);
    expect(tile()).not.toHaveTextContent(/stations shown|Stations in/);
  });

  it("asks for new readings once, and says that it is doing so", async () => {
    let answer!: (reachable: boolean) => void;
    vi.mocked(siteReachable).mockReturnValue(new Promise((resolve) => (answer = resolve)));
    await showFor(SourceTile, kl);
    button().focus();
    fireEvent.click(button());
    expect(screen.getByRole("status")).toHaveTextContent("Getting the latest readings");
    fireEvent.click(button());
    expect(button()).toHaveFocus();
    expect(button()).toHaveAttribute("aria-disabled", "true");
    expect(button()).not.toBeDisabled();
    expect(siteReachable).toHaveBeenCalledTimes(1);
    await act(async () => answer(true));
    expect(router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByRole("status")).toBeEmptyDOMElement();
  });

  it("says the readings were kept when the site cannot be reached", async () => {
    vi.mocked(siteReachable).mockResolvedValue(false);
    await showFor(SourceTile, kl);
    await act(async () => fireEvent.click(button()));
    expect(screen.getByRole("status")).toHaveTextContent(
      /couldn't reach the site, so these readings were kept/,
    );
    expect(router.refresh).not.toHaveBeenCalled();
    expect(button()).toHaveAttribute("aria-disabled", "false");
  });

  it("says demo readings are simulated and offers no refresh", async () => {
    await showFor(SourceTile, kl, demo);
    expect(tile()).toHaveTextContent(/simulated/);
    expect(tile()).not.toHaveTextContent(/WAQI|unvalidated/);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("names the region of the highest station for Malaysia", async () => {
    await showFor(SourceTile, malaysia, counted({ "kuala-lumpur": 13 }));
    expect(tile()).toHaveTextContent("StationCheras, Kuala Lumpur");
    expect(tile()).toHaveTextContent("Kuala Lumpur3 of 13 stations shown");
  });
});

describe("WindTile", () => {
  const tile = () => screen.getByTestId("tile-wind");
  // Wind answers last for the whole visit, so every test uses a day of its own.
  let day = 0;
  const later = (mode: "live" | "demo") => {
    day += 1;
    const asOf = new Date(Date.parse(NOON) + day * 86_400_000).toISOString();
    return testSnapshot(mode, KL_READINGS, { asOf });
  };
  const uniform = (at: string, speed: number, from: number, source: WindField["source"]) => {
    const { u, v } = windVectorFrom(speed, from)!;
    return {
      source,
      validAt: at,
      width: 2,
      height: 2,
      bounds: { west: 96, south: -3, east: 122, north: 10 },
      u: [u, u, u, u],
      v: [v, v, v, v],
      valid: [true, true, true, true],
    };
  };
  const wind = (speed: number, from: number, source: WindField["source"] = "open-meteo") =>
    vi.mocked(fetch).mockImplementation(async (url) => {
      const at = new URL(String(url), "http://localhost").searchParams.get("at")!;
      return Response.json(uniform(at, speed, from, source));
    });

  it("asks for wind only when it comes into view, then gives speed and direction", async () => {
    wind(9.2, 0);
    await showFor(WindTile, kl, later("live"));
    expect(fetch).not.toHaveBeenCalled();
    await scroll();
    expect(fetch).toHaveBeenCalledTimes(1);
    expect(tile()).toHaveTextContent("9 km/h");
    expect(tile()).toHaveTextContent("From the north");
    expect(tile()).toHaveTextContent("Model estimate, 12:00");
    expect(screen.getByText("Worked out from points about 220 km apart.")).toBeVisible();
    for (const name of ["Open-Meteo", "ECMWF", "CC BY 4.0"])
      expect(screen.getByRole("link", { name })).toBeVisible();
    expect(screen.getByTestId("wind-arrow")).toHaveStyle({ "--turn": "135deg" });
  });

  it("says it is loading, and keeps no number, until the wind arrives", async () => {
    vi.mocked(fetch).mockReturnValue(new Promise(() => {}));
    await showFor(WindTile, kl, later("live"));
    await scroll();
    expect(tile()).toHaveTextContent("Getting the wind");
    expect(tile()).not.toHaveTextContent(/km\/h|\d\d:\d\d/);
    // Hidden where it stands, so that the tile keeps its height.
    expect(screen.getByText(/220 km apart/)).not.toBeVisible();
    expect(screen.queryByTestId("wind-arrow")).toBeNull();
  });

  it("says when the wind isn't available", async () => {
    await showFor(WindTile, kl, later("live"));
    await scroll();
    expect(tile()).toHaveTextContent("Wind isn't available right now");
    expect(screen.getByText(/220 km apart/)).not.toBeVisible();
    expect(tile()).not.toHaveTextContent(/km\/h/);
    expect(screen.queryByTestId("wind-arrow")).toBeNull();
  });

  it("shows calm air without a direction or an arrow", async () => {
    wind(0.3, 90);
    await showFor(WindTile, kl, later("live"));
    await scroll();
    expect(tile()).toHaveTextContent("0 km/h");
    expect(tile()).toHaveTextContent("Calm");
    expect(tile()).not.toHaveTextContent(/From the/);
    expect(screen.queryByTestId("wind-arrow")).toBeNull();
  });

  it("calls demo wind simulated, without crediting a weather service", async () => {
    wind(20, 225, "demo");
    await showFor(WindTile, kl, later("demo"), "bm");
    await scroll();
    expect(tile()).toHaveTextContent("Dari barat daya");
    expect(tile()).toHaveTextContent("Angin simulasi, 12:00");
    expect(tile()).not.toHaveTextContent(/Open-Meteo|ECMWF|Anggaran model/);
  });

  it("follows the demo replay to an earlier hour", async () => {
    const now = later("demo");
    const earlier = {
      ...now,
      asOf: new Date(Date.parse(now.asOf) - 3 * 3_600_000).toISOString(),
      observations: [],
    };
    wind(20, 0, "demo");
    const answerWind = vi.mocked(fetch).getMockImplementation()!;
    vi.mocked(fetch).mockImplementation(async (url) =>
      String(url).startsWith("/api/overview?at") ? Response.json(earlier) : answerWind(url),
    );
    function Replay() {
      const { playback } = useSnapshotView();
      return <button onClick={() => playback.seek(earlier.asOf)}>Replay</button>;
    }
    await show(
      <>
        <Replay />
        <WindTile place={kl} />
      </>,
      now,
    );
    await scroll();
    expect(tile()).toHaveTextContent("Simulated wind, 12:00");
    fireEvent.click(screen.getByRole("button", { name: "Replay" }));
    await waitFor(() => expect(tile()).toHaveTextContent("Simulated wind, 09:00"));
  });

  it("loads at once where the browser cannot tell what is in view", async () => {
    vi.stubGlobal("IntersectionObserver", undefined);
    wind(9, 0);
    await showFor(WindTile, kl, later("live"));
    expect(tile()).toHaveTextContent("9 km/h");
  });

  it("is left out for Malaysia, which has no one place", async () => {
    await showFor(WindTile, malaysia, later("live"));
    expect(screen.queryByTestId("tile-wind")).toBeNull();
    expect(fetch).not.toHaveBeenCalled();
  });

  it("has a full phrase for all 16 directions in both languages", () => {
    const names = "N NNE NE ENE E ESE SE SSE S SSW SW WSW W WNW NW NNW".split(" ").sort();
    for (const [lang, start] of [
      ["en", "From the "],
      ["bm", "Dari "],
    ] as const) {
      expect(Object.keys(windFrom[lang]).sort()).toEqual(names);
      const phrases = Object.values(windFrom[lang]);
      expect(new Set(phrases).size).toBe(16);
      for (const phrase of phrases) expect(phrase.startsWith(start)).toBe(true);
    }
    expect(windFrom.bm.N).toBe("Dari utara");
  });
});
