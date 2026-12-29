import { useCallback, useEffect, useState } from "react";
import type { LevelId } from "./levels";
import { placeKey, type HomePlace, type PlaceReading } from "./place";

const UNTOUCHED_MS = 30_000;

export type Example = {
  /** The level shown instead of the reading, or null while the reading is shown. */
  level: LevelId | null;
  show(level: LevelId): void;
  end(): void;
};

/**
 * A level that the visitor looks at in place of the reading. It ends by itself, so that nobody
 * comes back to a sky that is not the one of their place.
 */
export function useExample({
  place,
  reading: { value, observedAt },
  retrievedAt,
}: {
  place: HomePlace;
  reading: PlaceReading;
  /** Not the time of the snapshot, which moves on every minute without new readings. */
  retrievedAt: string;
}): Example {
  const subject = [placeKey(place), retrievedAt, observedAt, value].join(" ");
  const [chosen, setChosen] = useState<{ subject: string; level: LevelId } | null>(null);
  if (chosen && chosen.subject !== subject) setChosen(null);

  const show = useCallback((level: LevelId) => setChosen({ subject, level }), [subject]);
  const end = useCallback(() => setChosen(null), []);

  // A new choice of the same level is a new object, which starts the time again.
  useEffect(() => {
    if (!chosen) return;
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape" && !event.defaultPrevented) end();
    };
    const onVisibility = () => {
      if (document.visibilityState === "hidden") end();
    };
    const timer = setTimeout(end, UNTOUCHED_MS);
    document.addEventListener("keydown", onKey);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      clearTimeout(timer);
      document.removeEventListener("keydown", onKey);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, [chosen, end]);

  return { level: chosen?.level ?? null, show, end };
}
