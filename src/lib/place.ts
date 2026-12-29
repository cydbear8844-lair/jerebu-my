import { useMemo, useSyncExternalStore } from "react";
import { subscribe } from "@/components/preferences";
import { latestObservations, observationStatus, selectionFor } from "./domain";
import { levelFor, type LevelId } from "./levels";
import { haversineKm, nearestEligibleStation } from "./nearest-station";
import { REGIONS } from "./regions";
import { PLACE_KEY } from "./storage-keys";
import type { Observation, Region, Snapshot, Station } from "./types";
import { visitStore } from "./visit-store";

export type StoredPlace =
  | { kind: "region" | "near-me"; regionId: string }
  | { kind: "station"; regionId: string; stationId: string };
export type HomePlace =
  | { kind: "region"; regionId: string; how: "chosen" | "last" | "guess" | "browsing" }
  | {
      kind: "station";
      regionId: string;
      stationId: string;
      how: "chosen" | "nearest" | "browsing";
      distanceKm?: number;
      /** Used only when the station is no longer in the list. */
      name?: string;
    }
  | { kind: "malaysia" };
export type PlaceReading = {
  level: LevelId;
  value: number | null;
  observedAt: string | null;
  station: Station | null;
  reportingCount: number;
  last: { value: number; observedAt: string; station: Station } | null;
};

const MAX_SWIPE_PLACES = 6;

function knownRegion(id: unknown): id is string {
  return typeof id === "string" && REGIONS.some((region) => region.id === id);
}

export function parseStoredPlace(raw: string | null): StoredPlace | null {
  if (!raw) return null;
  let value: unknown;
  try {
    value = JSON.parse(raw);
  } catch {
    return null;
  }
  if (typeof value !== "object" || value === null || Array.isArray(value)) return null;
  const { kind, regionId, stationId } = value as Record<string, unknown>;
  if (!knownRegion(regionId)) return null;
  if (kind === "region" || kind === "near-me") return { kind, regionId };
  if (kind === "station" && typeof stationId === "string" && stationId)
    return { kind, regionId, stationId };
  return null;
}

export function resolvePlace(
  stored: StoredPlace | null,
  guess: string | null,
  snapshot: Pick<Snapshot, "stations">,
): HomePlace {
  if (stored && knownRegion(stored.regionId)) {
    const station =
      stored.kind === "station" && snapshot.stations.find((s) => s.id === stored.stationId);
    if (station)
      return {
        kind: "station",
        regionId: station.regionId,
        stationId: station.id,
        how: "chosen",
      };
    return {
      kind: "region",
      regionId: stored.regionId,
      how: stored.kind === "near-me" ? "last" : "chosen",
    };
  }
  if (knownRegion(guess)) return { kind: "region", regionId: guess, how: "guess" };
  return { kind: "malaysia" };
}

/** The nearest station with a current reading, or null when no station has one. */
export function nearestPlace(position: [number, number], snapshot: Snapshot): HomePlace | null {
  const nearest = nearestEligibleStation(snapshot, position);
  if (!nearest) return null;
  const { station, distanceKm } = nearest;
  return {
    kind: "station",
    regionId: station.regionId,
    stationId: station.id,
    how: "nearest",
    distanceKm,
  };
}

type Reading = { station: Station; value: number; observation: Observation };

/** Each station's latest reading, split into current ones and valid older ones. */
function readingsOf(snapshot: Snapshot) {
  const current: Reading[] = [];
  const old: Reading[] = [];
  if (snapshot.status !== "available") return { current, old };
  const stations = new Map(snapshot.stations.map((s) => [s.id, s]));
  for (const observation of latestObservations(
    snapshot.observations,
    snapshot.asOf,
    selectionFor(snapshot),
  )) {
    const station = stations.get(observation.stationId);
    const status = observationStatus(observation, snapshot.asOf);
    if (!station || observation.value === null) continue;
    const reading = { station, value: observation.value, observation };
    if (status === "fresh") current.push(reading);
    else if (status === "stale") old.push(reading);
  }
  return { current, old };
}

type StationValue = { station: Station; value: number };
/** The one order of readings by value, so that a tie names the same station everywhere. */
export function highestFirst(a: StationValue, b: StationValue) {
  return b.value - a.value || a.station.id.localeCompare(b.station.id);
}
function byRecencyThenId(a: Reading, b: Reading) {
  return (
    Date.parse(b.observation.observedAt) - Date.parse(a.observation.observedAt) ||
    a.station.id.localeCompare(b.station.id)
  );
}

export function readingFor(place: HomePlace, snapshot: Snapshot): PlaceReading {
  const { current, old } = readingsOf(snapshot);
  const inPlace = (reading: Reading) =>
    place.kind === "malaysia"
      ? true
      : place.kind === "station"
        ? reading.station.id === place.stationId
        : reading.station.regionId === place.regionId;
  const fresh = current.filter(inPlace).sort(highestFirst);
  const top = fresh[0];
  if (top) {
    const { value } = top;
    return {
      level: levelFor(value, snapshot.indexScale),
      value,
      observedAt: new Date(top.observation.observedAt).toISOString(),
      station: top.station,
      reportingCount:
        place.kind === "malaysia"
          ? new Set(fresh.map((r) => r.station.regionId)).size
          : fresh.length,
      last: null,
    };
  }
  const recent = old.filter(inPlace).sort(byRecencyThenId)[0];
  return {
    level: "none",
    value: null,
    observedAt: null,
    station: null,
    reportingCount: 0,
    last: recent
      ? {
          value: recent.value,
          observedAt: new Date(recent.observation.observedAt).toISOString(),
          station: recent.station,
        }
      : null,
  };
}

export function nearestRegions(
  from: [number, number],
  snapshot: Snapshot,
  options: { exclude: string[]; withReading: boolean },
): Region[] {
  const reporting = new Set(readingsOf(snapshot).current.map((r) => r.station.regionId));
  return REGIONS.filter(
    (region) =>
      !options.exclude.includes(region.id) && (!options.withReading || reporting.has(region.id)),
  )
    .map((region) => ({ region, distance: haversineKm(from, region.center) }))
    .sort((a, b) => a.distance - b.distance || a.region.id.localeCompare(b.region.id))
    .map(({ region }) => region);
}

/** The station's own position, or the centre of the region. */
export function placeCoordinates(
  place: Exclude<HomePlace, { kind: "malaysia" }>,
  stations: Station[],
): [number, number] {
  const station =
    place.kind === "station" ? stations.find((s) => s.id === place.stationId) : undefined;
  return station?.coordinates ?? REGIONS.find((r) => r.id === place.regionId)!.center;
}

export function placeKey(place: HomePlace) {
  return place.kind === "malaysia"
    ? "malaysia"
    : place.kind === "station"
      ? `station:${place.stationId}`
      : `region:${place.regionId}`;
}

/** The current place, then saved ones in saved order, then the nearest regions with a reading. */
export function swipePlaces(current: HomePlace, saved: string[], snapshot: Snapshot): HomePlace[] {
  if (current.kind === "malaysia") return [current];
  const places = new Map<string, HomePlace>([[placeKey(current), current]]);
  const add = (place: HomePlace) => {
    if (places.size < MAX_SWIPE_PLACES && !places.has(placeKey(place)))
      places.set(placeKey(place), place);
  };
  for (const id of saved) {
    const station = snapshot.stations.find((s) => s.id === id);
    if (knownRegion(id)) add({ kind: "region", regionId: id, how: "browsing" });
    else if (station)
      add({ kind: "station", regionId: station.regionId, stationId: id, how: "browsing" });
  }
  const origin = placeCoordinates(current, snapshot.stations);
  const listed = [...places.values()].flatMap((p) => (p.kind === "region" ? [p.regionId] : []));
  for (const region of nearestRegions(origin, snapshot, { exclude: listed, withReading: true }))
    add({ kind: "region", regionId: region.id, how: "browsing" });
  return [...places.values()];
}

/** Puts the place being viewed back near its spot when the readings leave it out of the list. */
export function keepViewed(places: HomePlace[], viewed: HomePlace, spot: number): HomePlace[] {
  if (places.some((place) => placeKey(place) === placeKey(viewed))) return places;
  // The first spot belongs to the current place.
  const at = Math.max(1, spot);
  return [...places.slice(0, at), viewed, ...places.slice(at)].slice(0, MAX_SWIPE_PLACES);
}

const placeStore = visitStore(PLACE_KEY);
const noSubscription = () => () => {};
/** The visitor's own position, for this visit only. It is never written to storage. */
let visitPosition: [number, number] | null = null;

/** A place chosen in another tab ends the position held here, also if that tab locates again. */
function subscribePosition(callback: () => void) {
  const onStorage = () => {
    if (parseStoredPlace(placeStore.read(""))?.kind !== "near-me") visitPosition = null;
  };
  window.addEventListener("storage", onStorage);
  const unsubscribe = subscribe(callback);
  return () => {
    window.removeEventListener("storage", onStorage);
    unsubscribe();
  };
}

export function useStoredPlace(): {
  ready: boolean;
  stored: StoredPlace | null;
  /** Longitude and latitude, while the exact location is what the visitor last chose. */
  position: [number, number] | null;
  /** Any place remembered without a position drops the one held. */
  remember(place: StoredPlace, position?: [number, number]): void;
} {
  const ready = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const raw = useSyncExternalStore(
    subscribe,
    () => placeStore.read(""),
    () => "",
  );
  const stored = useMemo(() => parseStoredPlace(raw), [raw]);
  const position = useSyncExternalStore(
    subscribePosition,
    () => visitPosition,
    () => null,
  );
  return {
    ready,
    stored,
    position: stored?.kind === "near-me" ? position : null,
    remember(place, position) {
      const known = parseStoredPlace(JSON.stringify(place));
      if (!known) return;
      // Before the write, which tells the subscribers.
      visitPosition = (known.kind === "near-me" && position) || null;
      placeStore.write(JSON.stringify(known));
    },
  };
}
