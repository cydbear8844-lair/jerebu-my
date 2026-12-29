import { observationStatus } from "./domain";
import type { Snapshot } from "./types";

/** The stations whose reading is current. */
export function freshStations({ observations, asOf }: Snapshot): Set<string> {
  return new Set(
    observations
      .filter((observation) => observationStatus(observation, asOf) === "fresh")
      .map(({ stationId }) => stationId),
  );
}

/** The stations whose current reading was measured later than what was known of them before. */
export function newlyRead(before: Snapshot, after: Snapshot): Set<string> {
  const known = new Map<string, number>();
  for (const { stationId, observedAt } of before.observations)
    known.set(stationId, Math.max(known.get(stationId) ?? -Infinity, Date.parse(observedAt)));
  return new Set(
    after.observations
      .filter(
        (observation) =>
          observationStatus(observation, after.asOf) === "fresh" &&
          Date.parse(observation.observedAt) > (known.get(observation.stationId) ?? -Infinity),
      )
      .map(({ stationId }) => stationId),
  );
}
