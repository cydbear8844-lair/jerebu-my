import { describe, expect, it } from "vitest";
import {
  nearestPlace,
  nearestRegions,
  parseStoredPlace,
  readingFor,
  resolvePlace,
  keepViewed,
  swipePlaces,
  type HomePlace,
  type StoredPlace,
} from "./place";
import { REGIONS } from "./regions";
import type { Observation, Snapshot, Station } from "./types";

const asOf = "2026-09-21T04:00:00.000Z";
const hoursBefore = (hours: number) => new Date(Date.parse(asOf) - hours * 3_600_000).toISOString();
const station = (id: string, regionId: string, name = id): Station => ({
  id,
  regionId,
  name,
  coordinates: REGIONS.find((r) => r.id === regionId)!.center,
});
const observation = (stationId: string, value: number | null, observedAt = asOf): Observation => ({
  stationId,
  sourceId: "demo-mys-ipu",
  indexScale: "MY_IPU",
  observationKind: "demo",
  observedAt,
  fetchedAt: observedAt,
  value,
  qualityFlags: [],
});
function snapshotOf(stations: Station[], observations: Observation[]): Snapshot {
  return {
    mode: "demo",
    status: "available",
    message: "demo",
    asOf,
    sourceId: "demo-mys-ipu",
    indexScale: "MY_IPU",
    summaries: [],
    stations,
    observations,
  };
}
const stations = [
  station("sel-a", "selangor", "Klang"),
  station("sel-b", "selangor", "Shah Alam"),
  station("kl-a", "kuala-lumpur", "Cheras"),
  station("jhr-a", "johor"),
  station("prk-a", "perak"),
];
const snapshot = snapshotOf(stations, [
  observation("sel-a", 40),
  observation("sel-b", 120),
  observation("kl-a", 60),
  observation("jhr-a", 20),
  observation("prk-a", 150, hoursBefore(5)),
]);

describe("parseStoredPlace", () => {
  it("accepts region, near-me and station values", () => {
    expect(parseStoredPlace('{"kind":"region","regionId":"selangor"}')).toEqual({
      kind: "region",
      regionId: "selangor",
    });
    expect(parseStoredPlace('{"kind":"near-me","regionId":"johor"}')).toEqual({
      kind: "near-me",
      regionId: "johor",
    });
    expect(
      parseStoredPlace('{"kind":"station","regionId":"selangor","stationId":"sel-a"}'),
    ).toEqual({ kind: "station", regionId: "selangor", stationId: "sel-a" });
  });
  it.each([
    null,
    "",
    "not json",
    "null",
    "[]",
    '"selangor"',
    '{"kind":"region","regionId":"atlantis"}',
    '{"kind":"region"}',
    '{"kind":"station","regionId":"selangor"}',
    '{"kind":"station","regionId":"selangor","stationId":""}',
    '{"kind":"station","regionId":"selangor","stationId":7}',
    '{"kind":"guess","regionId":"selangor"}',
  ])("returns null for %s", (raw) => {
    expect(parseStoredPlace(raw)).toBeNull();
  });
  it("keeps only the known keys", () => {
    expect(
      parseStoredPlace(
        '{"kind":"near-me","regionId":"selangor","latitude":3.1,"longitude":101.6,"stationId":"x"}',
      ),
    ).toEqual({ kind: "near-me", regionId: "selangor" });
    expect(
      parseStoredPlace(
        '{"kind":"station","regionId":"selangor","stationId":"sel-a","coordinates":[1,2]}',
      ),
    ).toEqual({ kind: "station", regionId: "selangor", stationId: "sel-a" });
  });
});

describe("resolvePlace", () => {
  it("maps a stored region to a chosen place", () => {
    expect(resolvePlace({ kind: "region", regionId: "selangor" }, null, snapshot)).toEqual({
      kind: "region",
      regionId: "selangor",
      how: "chosen",
    });
  });
  it("maps near-me to the last place", () => {
    expect(resolvePlace({ kind: "near-me", regionId: "johor" }, null, snapshot)).toEqual({
      kind: "region",
      regionId: "johor",
      how: "last",
    });
  });
  it("opens a stored station that is present", () => {
    expect(
      resolvePlace(
        { kind: "station", regionId: "selangor", stationId: "sel-a" },
        "johor",
        snapshot,
      ),
    ).toEqual({ kind: "station", regionId: "selangor", stationId: "sel-a", how: "chosen" });
  });
  it("takes a stored station's region from the current list, not from storage", () => {
    expect(
      resolvePlace({ kind: "station", regionId: "johor", stationId: "sel-a" }, null, snapshot),
    ).toMatchObject({ kind: "station", regionId: "selangor", stationId: "sel-a" });
  });
  it("falls back to the region when the stored station is missing", () => {
    expect(
      resolvePlace({ kind: "station", regionId: "selangor", stationId: "gone" }, null, snapshot),
    ).toEqual({ kind: "region", regionId: "selangor", how: "chosen" });
  });
  it("uses the guess only when nothing is stored", () => {
    expect(resolvePlace(null, "kuala-lumpur", snapshot)).toEqual({
      kind: "region",
      regionId: "kuala-lumpur",
      how: "guess",
    });
    expect(resolvePlace({ kind: "region", regionId: "selangor" }, "johor", snapshot)).toMatchObject(
      { regionId: "selangor", how: "chosen" },
    );
  });
  it("gives Malaysia without a stored place or a usable guess", () => {
    expect(resolvePlace(null, null, snapshot)).toEqual({ kind: "malaysia" });
    expect(resolvePlace(null, "atlantis", snapshot)).toEqual({ kind: "malaysia" });
  });
  it("refuses an unknown stored region", () => {
    const stored = { kind: "region", regionId: "atlantis" } as StoredPlace;
    expect(resolvePlace(stored, "johor", snapshot)).toMatchObject({
      regionId: "johor",
      how: "guess",
    });
  });
});

describe("nearestPlace", () => {
  it("is the nearest station with a current reading, and its distance", () => {
    const [longitude, latitude] = stations.find((s) => s.id === "jhr-a")!.coordinates;
    const place = nearestPlace([longitude, latitude + 0.1], snapshot);
    expect(place).toMatchObject({ kind: "station", regionId: "johor", stationId: "jhr-a" });
    expect(place).toMatchObject({ how: "nearest", distanceKm: expect.closeTo(11.1, 1) });
  });
  it("passes over a station whose reading is old", () => {
    const old = snapshotOf(stations, [
      observation("jhr-a", 30, hoursBefore(6)),
      observation("sel-a", 40),
    ]);
    const { coordinates } = stations.find((s) => s.id === "jhr-a")!;
    expect(nearestPlace(coordinates, old)).toMatchObject({ stationId: "sel-a" });
  });
  it("is nothing when no station has a current reading", () => {
    expect(nearestPlace([101.6, 3.1], snapshotOf(stations, []))).toBeNull();
  });
});

describe("readingFor", () => {
  it("uses the highest current station in a region", () => {
    const reading = readingFor({ kind: "region", regionId: "selangor", how: "chosen" }, snapshot);
    expect(reading).toMatchObject({
      level: "unhealthy",
      value: 120,
      observedAt: asOf,
      reportingCount: 2,
      last: null,
    });
    expect(reading.station?.id).toBe("sel-b");
  });
  it("reports no current reading and the most recent old one, not the highest", () => {
    const old = snapshotOf(stations, [
      observation("sel-a", 90, hoursBefore(6)),
      observation("sel-b", 50, hoursBefore(3)),
    ]);
    const reading = readingFor({ kind: "region", regionId: "selangor", how: "chosen" }, old);
    expect(reading).toMatchObject({
      level: "none",
      value: null,
      observedAt: null,
      reportingCount: 0,
    });
    expect(reading.station).toBeNull();
    expect(reading.last).toMatchObject({ value: 50, observedAt: hoursBefore(3) });
    expect(reading.last?.station.id).toBe("sel-b");
  });
  it("uses a station's own reading", () => {
    const reading = readingFor(
      { kind: "station", regionId: "selangor", stationId: "sel-a", how: "chosen" },
      snapshot,
    );
    expect(reading).toMatchObject({ value: 40, reportingCount: 1, level: "good" });
    expect(reading.station?.id).toBe("sel-a");
  });
  it("gives no reading for a station that is unknown", () => {
    expect(
      readingFor(
        { kind: "station", regionId: "selangor", stationId: "gone", how: "chosen" },
        snapshot,
      ),
    ).toMatchObject({ value: null, level: "none", last: null, reportingCount: 0 });
  });
  it("treats zero as a reading", () => {
    const zero = snapshotOf(stations, [observation("jhr-a", 0)]);
    expect(readingFor({ kind: "region", regionId: "johor", how: "chosen" }, zero)).toMatchObject({
      value: 0,
      level: "good",
    });
  });
  it("uses the highest regional reading for Malaysia", () => {
    const reading = readingFor({ kind: "malaysia" }, snapshot);
    expect(reading).toMatchObject({ value: 120, reportingCount: 3, last: null });
    expect(reading.station?.id).toBe("sel-b");
  });
  it("does not throw when nothing exists anywhere", () => {
    const empty = snapshotOf([], []);
    for (const place of [
      { kind: "malaysia" },
      { kind: "region", regionId: "selangor", how: "guess" },
      { kind: "station", regionId: "selangor", stationId: "sel-a", how: "chosen" },
    ] as HomePlace[])
      expect(readingFor(place, empty)).toEqual({
        level: "none",
        value: null,
        observedAt: null,
        station: null,
        reportingCount: 0,
        last: null,
      });
  });
  it("gives no reading when the snapshot is unavailable", () => {
    const down: Snapshot = { ...snapshot, status: "unavailable" };
    expect(readingFor({ kind: "malaysia" }, down)).toMatchObject({ value: null, last: null });
  });
});

describe("nearestRegions", () => {
  it("orders by distance, honours exclusions and can require a reading", () => {
    const from = REGIONS.find((r) => r.id === "selangor")!.center;
    const ids = (withReading: boolean, exclude: string[] = []) =>
      nearestRegions(from, snapshot, { exclude, withReading }).map((r) => r.id);
    expect(ids(false)[0]).toBe("selangor");
    expect(ids(false, ["selangor"])[0]).toBe("kuala-lumpur");
    expect(ids(true)).toEqual(["selangor", "kuala-lumpur", "johor"]);
    expect(ids(true)).not.toContain("perak");
  });
});

describe("swipePlaces", () => {
  const current: HomePlace = { kind: "region", regionId: "selangor", how: "chosen" };
  it("starts with the current place, then saved, then the nearest", () => {
    const places = swipePlaces(current, ["johor", "sel-a"], snapshot);
    expect(
      places.map((p) =>
        p.kind === "malaysia"
          ? "my"
          : `${p.kind}:${p.kind === "station" ? p.stationId : p.regionId}`,
      ),
    ).toEqual(["region:selangor", "region:johor", "station:sel-a", "region:kuala-lumpur"]);
    expect(places.slice(1).every((p) => p.kind !== "malaysia" && p.how === "browsing")).toBe(true);
  });
  it("has no duplicates and at most six places", () => {
    const many = REGIONS.map((r) => r.id);
    const places = swipePlaces(current, [...many, ...many, "sel-a", "sel-a"], snapshot);
    expect(places).toHaveLength(6);
    const keys = places.map((p) =>
      JSON.stringify([p.kind, "regionId" in p && p.regionId, "stationId" in p && p.stationId]),
    );
    expect(new Set(keys).size).toBe(6);
  });
  it("leaves out saved stations missing from the snapshot and unknown ids", () => {
    const places = swipePlaces(current, ["gone", "atlantis"], snapshot);
    expect(places.some((p) => p.kind === "station")).toBe(false);
    expect(places.some((p) => p.kind === "region" && p.regionId === "atlantis")).toBe(false);
  });
  it("keeps the place being viewed near its spot, among at most six", () => {
    const perak: HomePlace = { kind: "region", regionId: "perak", how: "browsing" };
    const places = swipePlaces(current, ["johor", "kedah"], snapshot);
    expect(keepViewed(places, places[1], 3)).toBe(places);
    expect(keepViewed(places, perak, 1)).toEqual([places[0], perak, ...places.slice(1)]);
    expect(keepViewed(places, perak, 0)[1]).toBe(perak);
    expect(keepViewed(places.slice(0, 1), perak, 4)).toEqual([places[0], perak]);
    const full = swipePlaces(
      current,
      REGIONS.map((r) => r.id).filter((id) => id !== "perak"),
      snapshot,
    );
    expect(keepViewed(full, perak, 5)).toEqual([...full.slice(0, 5), perak]);
  });
  it("returns only Malaysia for the Malaysia summary", () => {
    expect(swipePlaces({ kind: "malaysia" }, ["johor"], snapshot)).toEqual([{ kind: "malaysia" }]);
  });
});
