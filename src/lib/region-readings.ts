import { indexDefinition } from "./domain";
import { levelFor, type LevelId } from "./levels";
import { readingFor, type PlaceReading } from "./place";
import { REGIONS } from "./regions";
import type { Region, Snapshot, Station } from "./types";

export type RegionReading = {
  region: Region;
  value: number | null;
  level: LevelId;
  /** There is no current reading, but there is an older one. */
  old: boolean;
};

/** All 16 regions, each with its highest current reading. */
export function regionReadings(snapshot: Snapshot): RegionReading[] {
  const summaries = new Map(snapshot.summaries.map((summary) => [summary.regionId, summary]));
  return REGIONS.map((region) => {
    const summary = summaries.get(region.id);
    const value = summary?.value ?? null;
    return {
      region,
      value,
      level: levelFor(value, snapshot.indexScale),
      old: summary?.status === "stale",
    };
  });
}

export type LevelCount = { level: LevelId; count: number };

/** How many regions are at each level that has any: the worst first, those without a level last. */
export function levelCounts(readings: RegionReading[], scale: string): LevelCount[] {
  const worstFirst = indexDefinition(scale).categories.map(({ id }) => id as LevelId);
  return [...worstFirst.reverse(), "none" as const].flatMap((level) => {
    const count = readings.filter((reading) => reading.level === level).length;
    return count ? { level, count } : [];
  });
}

export type StationReading = { station: Station; reading: PlaceReading };

/** The region's stations, each with its own reading, which can be old or missing. */
export function stationReadings(regionId: string, snapshot: Snapshot): StationReading[] {
  return snapshot.stations
    .filter((station) => station.regionId === regionId)
    .map((station) => ({
      station,
      reading: readingFor(
        { kind: "station", regionId, stationId: station.id, how: "browsing" },
        snapshot,
      ),
    }));
}
