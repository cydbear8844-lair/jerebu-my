import { useState } from "react";
import {
  keepViewed,
  placeKey,
  swipePlaces,
  type HomePlace,
  type StoredPlace,
  type useStoredPlace,
} from "./place";
import type { Snapshot } from "./types";

type View = {
  /** The visitor's choice this belongs to. */
  stored: StoredPlace | null;
  position: [number, number] | null;
  /** Null at the first place, which may itself move on, as the nearest station does. */
  viewed: HomePlace | null;
  index: number;
};

/**
 * The places to swipe through and the one shown. Readings that age, refresh or reorder the list
 * never move the visitor. Only a new choice of their own leads back to the first place.
 */
export function useViewedPlace(
  current: HomePlace,
  saved: string[],
  snapshot: Snapshot,
  { stored, position }: Pick<ReturnType<typeof useStoredPlace>, "stored" | "position">,
): { places: HomePlace[]; index: number; show(index: number): void } {
  const [view, setView] = useState<View>({ stored, position, viewed: null, index: 0 });
  const newChoice = view.stored !== stored || view.position !== position;
  const viewed = newChoice ? null : view.viewed;
  const listed = swipePlaces(current, saved, snapshot);
  const places = viewed ? keepViewed(listed, viewed, view.index) : listed;
  const index = viewed ? places.findIndex((place) => placeKey(place) === placeKey(viewed)) : 0;
  if (newChoice || view.index !== index) setView({ stored, position, viewed, index });

  const show = (next: number) => {
    const place = places[next];
    const station =
      place.kind === "station" && snapshot.stations.find(({ id }) => id === place.stationId);
    setView({
      stored,
      position,
      // The name outlives the station's place in the list.
      viewed: next === 0 ? null : station ? { ...place, name: station.name } : place,
      index: next,
    });
  };
  return { places, index, show };
}
