import { describe, expect, it } from "vitest";
import { elapsedTime, evaluateSnapshot } from "./freshness";
import { summarizeRegion } from "./domain";
import type { Observation, Snapshot, Station } from "./types";

const observedAt = "2026-12-21T04:00:00.000Z";
const loadedAsOf = "2026-12-21T04:10:00.000Z";
const after = (minutes: number) =>
  new Date(Date.parse(observedAt) + minutes * 60_000).toISOString();
const station: Station = {
  id: "waqi-1",
  regionId: "selangor",
  name: "Shah Alam",
  coordinates: [101.5, 3.1],
};
const selection = { sourceId: "waqi", indexScale: "WAQI_AQI", observationKind: "observed" };
const observation: Observation = {
  stationId: station.id,
  ...selection,
  observedAt,
  fetchedAt: loadedAsOf,
  value: 81,
  qualityFlags: ["unvalidated"],
};
const live: Snapshot = {
  mode: "live",
  status: "available",
  message: "WAQI latest observations.",
  asOf: loadedAsOf,
  sourceId: "waqi",
  indexScale: "WAQI_AQI",
  stations: [station],
  observations: [observation],
  summaries: ["johor", "selangor"].map((id) =>
    summarizeRegion(id, [station], [observation], loadedAsOf, selection),
  ),
};
const selangor = (snapshot: Snapshot) => snapshot.summaries.find((s) => s.regionId === "selangor")!;

describe("evaluateSnapshot", () => {
  it("keeps a reading current up to the two-hour limit and drops it after", () => {
    const before = structuredClone(live);
    const current = evaluateSnapshot(live, after(119));
    expect(current.asOf).toBe(after(119));
    expect(selangor(current)).toMatchObject({ value: 81, status: "fresh", freshCount: 1 });
    expect(selangor(evaluateSnapshot(live, after(120)))).toMatchObject({ value: 81 });
    const old = evaluateSnapshot(live, after(121));
    expect(selangor(old)).toMatchObject({
      value: null,
      status: "stale",
      contributor: null,
      freshCount: 0,
      stationCount: 1,
    });
    expect(old.summaries.map((s) => s.regionId)).toEqual(["johor", "selangor"]);
    expect(live).toEqual(before);
  });

  it("changes nothing but the time when no reading has passed the limit", () => {
    expect(evaluateSnapshot(live, after(60))).toEqual({ ...live, asOf: after(60) });
  });

  it("judges demo readings by the demo source", () => {
    const demo = { sourceId: "demo-mys-ipu", indexScale: "MY_IPU", observationKind: "demo" };
    const snapshot: Snapshot = {
      ...live,
      mode: "demo",
      sourceId: demo.sourceId,
      indexScale: demo.indexScale,
      observations: [{ ...observation, ...demo, qualityFlags: [] }],
    };
    expect(selangor(evaluateSnapshot(snapshot, after(30))).value).toBe(81);
    expect(selangor(evaluateSnapshot(snapshot, after(121))).status).toBe("stale");
  });

  it.each(["unavailable", "configuration"] as const)(
    "keeps the reason on each region when the snapshot is %s",
    (status) => {
      const summaries = [
        { ...summarizeRegion("selangor", [], [], loadedAsOf), status: "source-error" },
      ];
      const result = evaluateSnapshot(
        { ...live, status, stations: [], observations: [], summaries },
        after(200),
      );
      expect(result).toMatchObject({ status, asOf: after(200) });
      expect(result.summaries).toEqual(summaries);
    },
  );
});

describe("elapsedTime", () => {
  const tenYears = 10 * 365 * 24 * 3_600_000;
  const now = Date.parse(loadedAsOf);

  it.each([-tenYears, 0, tenYears])("ignores a device clock wrong by %s ms", (error) => {
    const loadedAt = now + error;
    expect(elapsedTime(loadedAsOf, loadedAt, loadedAt + 90 * 60_000)).toBe(
      "2026-12-21T05:40:00.000Z",
    );
  });

  it("never goes earlier than the load", () => {
    expect(elapsedTime(loadedAsOf, now, now - 60_000)).toBe(loadedAsOf);
    expect(elapsedTime(loadedAsOf, now, now)).toBe(loadedAsOf);
  });
});
