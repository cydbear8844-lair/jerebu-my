import { selectionFor, summarizeRegion } from "@/lib/domain";
import { REGIONS } from "@/lib/regions";
import type { Observation, Snapshot, Station } from "@/lib/types";

/** Noon in Malaysia, which is UTC+8. */
export const NOON = "2026-12-21T04:00:00.000Z";
export const hoursBefore = (hours: number) =>
  new Date(Date.parse(NOON) - hours * 3_600_000).toISOString();

export type TestReading = [station: string, regionId: string, value: number | null, at?: string];

/** A snapshot at noon. A reading's time is 10:00 unless it says otherwise. */
export function testSnapshot(
  mode: "live" | "demo",
  readings: TestReading[],
  change: Partial<Snapshot> = {},
): Snapshot {
  const base = {
    mode,
    asOf: NOON,
    sourceId: mode === "demo" ? "demo-mys-ipu" : "waqi",
    indexScale: mode === "demo" ? "MY_IPU" : "WAQI_AQI",
  };
  const stations: Station[] = readings.map(([name, regionId]) => ({
    id: name.toLowerCase(),
    regionId,
    name,
    coordinates: REGIONS.find((region) => region.id === regionId)!.center,
  }));
  const observations: Observation[] = readings.map(([name, , value, at]) => ({
    stationId: name.toLowerCase(),
    sourceId: base.sourceId,
    indexScale: base.indexScale,
    observationKind: mode === "demo" ? "demo" : "observed",
    observedAt: at ?? hoursBefore(2),
    fetchedAt: NOON,
    value,
    qualityFlags: mode === "demo" ? [] : ["unvalidated"],
  }));
  const snapshot: Snapshot = {
    ...base,
    status: "available",
    message: "Test",
    stations,
    observations,
    summaries: [],
    attribution:
      mode === "demo"
        ? undefined
        : [
            { name: "World Air Quality Index project", url: "https://waqi.info/" },
            { name: "Agency without a link" },
          ],
  };
  return {
    ...snapshot,
    summaries: REGIONS.map((region) =>
      summarizeRegion(region.id, stations, observations, NOON, selectionFor(snapshot)),
    ),
    ...change,
  };
}

/** Kuala Lumpur has three stations with a reading and is the highest; Selangor has one. */
export const KL_READINGS: TestReading[] = [
  ["Cheras", "kuala-lumpur", 81],
  ["Batu Muda", "kuala-lumpur", 62],
  ["Setapak", "kuala-lumpur", 40],
  ["Klang", "selangor", 33],
];
