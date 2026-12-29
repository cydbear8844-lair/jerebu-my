import type { FeatureCollection, Geometry } from "geojson";
import { geometryBounds } from "./nearest-station";
import type { HomePlace } from "./place";

/** Kept until the tab is closed: that the map was opened. */
export const OPENING_KEY = "jerebu-map-opening";
/** Also until then: the view of the map that was left last. */
export const CAMERA_KEY = "jerebu-camera";

/** West, south, east, north. */
type Bounds = [number, number, number, number];

export const REGION_ARRIVES_MS = 400;
export const ENTRANCE_MS = 1200;
/** Leaves a slow device half a second of the five that the whole opening may take. */
export const FLIGHT_MS = 1700;
/** Degrees that stay in sight around a region, so that a small territory has its neighbours. */
const LEAST_IN_SIGHT = 3.2;

export type OpeningPlan = {
  /** The regions take their colours one after another. */
  entrance: boolean;
  /** Then the stations with a current reading ring. */
  ring: boolean;
  /** Then the map moves to this region. */
  flyTo: string | null;
};
export const NO_OPENING: OpeningPlan = { entrance: false, ring: false, flyTo: null };

export function openingPlan(visit: {
  seen: boolean;
  still: boolean;
  regionInAddress: boolean;
  cameraKept: boolean;
  /** The map has grown out of its tile on Home, with its regions already in colour. */
  fromTile: boolean;
  home: HomePlace;
}): OpeningPlan {
  if (visit.seen || visit.still || visit.regionInAddress || visit.cameraKept) return NO_OPENING;
  return {
    entrance: !visit.fromTile,
    ring: true,
    flyTo: visit.home.kind === "malaysia" ? null : visit.home.regionId,
  };
}

export const regionBounds = (geography: FeatureCollection<Geometry, { regionId: string }>) =>
  new Map(
    geography.features.map(({ geometry, properties }) => [
      properties.regionId,
      geometryBounds(geometry),
    ]),
  );

/** When each region starts to arrive, in milliseconds: the northernmost first, at even steps. */
export function entranceDelays(bounds: Map<string, Bounds>): Record<string, number> {
  const middle = ([, south, , north]: Bounds) => (south + north) / 2;
  const order = [...bounds].sort(([, a], [, b]) => middle(b) - middle(a));
  const step = (ENTRANCE_MS - REGION_ARRIVES_MS) / Math.max(1, order.length - 1);
  return Object.fromEntries(order.map(([id], place) => [id, Math.round(place * step)]));
}

/** What the flight brings into view: the south-west and north-east corners. */
export function flightBounds([west, south, east, north]: Bounds): [
  [number, number],
  [number, number],
] {
  const around = (from: number, to: number) => {
    const reach = Math.max(to - from, LEAST_IN_SIGHT) / 2;
    return [(from + to) / 2 - reach, (from + to) / 2 + reach];
  };
  const [left, right] = around(west, east);
  const [bottom, top] = around(south, north);
  return [
    [left, bottom],
    [right, top],
  ];
}

/** Holds for the visit where storage is blocked. */
let opened = false;
export function openingSeen() {
  try {
    return opened || sessionStorage.getItem(OPENING_KEY) !== null;
  } catch {
    return opened;
  }
}
export function rememberOpening() {
  try {
    sessionStorage.setItem(OPENING_KEY, "seen");
  } catch {
    opened = true;
  }
}

/** Whether the map returns to a view that the visitor had moved it to. */
export function viewKept() {
  try {
    const camera = JSON.parse(sessionStorage.getItem(CAMERA_KEY) ?? "null");
    return camera?.untouched === false;
  } catch {
    return false;
  }
}
