// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { RING_MS } from "@/components/map/station-dots";
import {
  ENTRANCE_MS,
  entranceDelays,
  FLIGHT_MS,
  flightBounds,
  openingPlan,
  openingSeen,
  regionBounds,
  REGION_ARRIVES_MS,
  rememberOpening,
  viewKept,
} from "./map-opening";
import type { HomePlace } from "./place";

vi.mock("@/components/ui/map", () => ({}));
const geography = JSON.parse(readFileSync("public/data/malaysia-regions.geojson", "utf8"));

const MALAYSIA: HomePlace = { kind: "malaysia" };
const PERAK: HomePlace = { kind: "region", regionId: "perak", how: "guess" };
const STATION: HomePlace = {
  kind: "station",
  regionId: "johor",
  stationId: "muar",
  how: "nearest",
};
const visit = {
  seen: false,
  still: false,
  regionInAddress: false,
  cameraKept: false,
  fromTile: false,
  home: PERAK,
};
const NOTHING = { entrance: false, ring: false, flyTo: null };

describe("what the opening does", () => {
  it("arrives, rings and flies to the visitor's region on a first visit", () => {
    expect(openingPlan(visit)).toEqual({ entrance: true, ring: true, flyTo: "perak" });
  });

  it.each([
    ["the opening was seen", { seen: true }],
    ["nothing may move by itself", { still: true }],
    ["the address names a region", { regionInAddress: true }],
    ["the map returns to an earlier view", { cameraKept: true }],
  ])("is nothing when %s", (_, change) => {
    expect(openingPlan({ ...visit, ...change })).toEqual(NOTHING);
  });

  it("stays with the whole country when Home shows Malaysia", () => {
    expect(openingPlan({ ...visit, home: MALAYSIA })).toEqual({
      entrance: true,
      ring: true,
      flyTo: null,
    });
  });

  it("has no entrance after the map has grown out of its tile", () => {
    expect(openingPlan({ ...visit, fromTile: true })).toEqual({
      entrance: false,
      ring: true,
      flyTo: "perak",
    });
  });

  it("goes to the region of a station, and no closer", () => {
    expect(openingPlan({ ...visit, home: STATION }).flyTo).toBe("johor");
  });

  it("is over within five seconds, with time to spare for a slow device", () => {
    expect(ENTRANCE_MS + RING_MS + FLIGHT_MS).toBeLessThanOrEqual(4500);
  });
});

describe("where and when", () => {
  const bounds = regionBounds(geography);

  it("knows the bounds of all 16 regions", () => {
    expect(bounds.size).toBe(16);
    const [west, south, east, north] = bounds.get("perlis")!;
    expect([west > 99, south > 6, east < 101, north < 7]).toEqual([true, true, true, true]);
  });

  it("brings the regions from north to south within the time", () => {
    const delays = entranceDelays(bounds);
    expect(Object.keys(delays)).toHaveLength(16);
    expect(Math.min(...Object.values(delays))).toBe(0);
    expect(delays.perlis).toBeLessThan(delays.perak);
    expect(delays.perak).toBeLessThan(delays.johor);
    expect(Math.max(...Object.values(delays)) + REGION_ARRIVES_MS).toBe(ENTRANCE_MS);
  });

  it("starts a single region at once", () => {
    expect(entranceDelays(new Map([["perak", [100, 3, 102, 6]]]))).toEqual({ perak: 0 });
  });

  it("keeps the neighbours of a small region in sight, with the region in the middle", () => {
    const [[west, south], [east, north]] = flightBounds(bounds.get("putrajaya")!);
    expect(east - west).toBeCloseTo(3.2);
    expect(north - south).toBeCloseTo(3.2);
    const [w, s, e, n] = bounds.get("putrajaya")!;
    expect((east + west) / 2).toBeCloseTo((w + e) / 2);
    expect((north + south) / 2).toBeCloseTo((s + n) / 2);
  });

  it("shows a large region whole", () => {
    const [w, s, e, n] = bounds.get("sarawak")!;
    const [[west, south], [east, north]] = flightBounds([w, s, e, n]);
    expect(west).toBeCloseTo(w);
    expect(east).toBeCloseTo(e);
    expect(south).toBeLessThanOrEqual(s + 1e-9);
    expect(north).toBeGreaterThanOrEqual(n - 1e-9);
  });
});

describe("what is remembered until the tab is closed", () => {
  beforeEach(() => sessionStorage.clear());
  afterEach(() => vi.restoreAllMocks());

  it("is that the map was opened", () => {
    expect(openingSeen()).toBe(false);
    rememberOpening();
    expect(openingSeen()).toBe(true);
    expect({ ...sessionStorage }).toEqual({ "jerebu-map-opening": "seen" });
  });

  it("knows a view that the visitor left, and not one that the map had chosen", () => {
    expect(viewKept()).toBe(false);
    sessionStorage.setItem("jerebu-camera", JSON.stringify({ zoom: 6, untouched: true }));
    expect(viewKept()).toBe(false);
    sessionStorage.setItem("jerebu-camera", JSON.stringify({ zoom: 6, untouched: false }));
    expect(viewKept()).toBe(true);
    sessionStorage.setItem("jerebu-camera", "{junk");
    expect(viewKept()).toBe(false);
  });

  it("holds for the visit where storage is blocked", async () => {
    const blocked = () => {
      throw new DOMException("blocked", "SecurityError");
    };
    vi.spyOn(Storage.prototype, "getItem").mockImplementation(blocked);
    vi.spyOn(Storage.prototype, "setItem").mockImplementation(blocked);
    vi.resetModules();
    const visitNow = await import("./map-opening");
    expect(visitNow.openingSeen()).toBe(false);
    expect(visitNow.viewKept()).toBe(false);
    visitNow.rememberOpening();
    expect(visitNow.openingSeen()).toBe(true);
  });
});
