import { useGuess } from "@/components/shell/app-shell";
import { nearestPlace, resolvePlace, useStoredPlace, type HomePlace } from "./place";
import type { Snapshot } from "./types";

/** The place that Home shows first: found, chosen or last, else the guess, else Malaysia. */
export function useHomePlace(snapshot: Snapshot): HomePlace {
  const { stored, position } = useStoredPlace();
  const guess = useGuess();
  return (position && nearestPlace(position, snapshot)) ?? resolvePlace(stored, guess, snapshot);
}
