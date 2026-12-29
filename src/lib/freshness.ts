import { selectionFor, summarizeRegion } from "./domain";
import type { Snapshot } from "./types";

/** The same readings judged at another time. Regions keep their reason when there are none. */
export function evaluateSnapshot(snapshot: Snapshot, at: string): Snapshot {
  if (snapshot.status !== "available") return { ...snapshot, asOf: at };
  const { stations, observations } = snapshot;
  const selection = selectionFor(snapshot);
  return {
    ...snapshot,
    asOf: at,
    summaries: snapshot.summaries.map(({ regionId }) =>
      summarizeRegion(regionId, stations, observations, at, selection),
    ),
  };
}

/** Server time moved on by the device's own elapsed time, so a wrong device clock cancels out. */
export function elapsedTime(asOf: string, loadedAt: number, now: number): string {
  const elapsed = now - loadedAt;
  return elapsed > 0 ? new Date(Date.parse(asOf) + elapsed).toISOString() : asOf;
}
