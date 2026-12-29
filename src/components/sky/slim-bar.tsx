"use client";

import { useCallback, useState } from "react";
import { usePreferences } from "@/components/preferences";
import { indexDefinition } from "@/lib/domain";
import { levelWord } from "@/lib/levels";
import type { HomePlace, PlaceReading } from "@/lib/place";
import type { Snapshot } from "@/lib/types";
import { placeLabel, placeName } from "./place-label";
import "./slim-bar.css";

/** About the bar's own height, so that it comes when the reading would be behind it. */
const BAR_PX = 56;

/** Whether the element that gets `watch` as its ref has gone past the top of the window. */
export function useScrolledPast() {
  const [past, setPast] = useState(false);
  const watch = useCallback((element: Element | null) => {
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver(
      (entries) => {
        const { isIntersecting, boundingClientRect } = entries[entries.length - 1];
        setPast(!isIntersecting && boundingClientRect.bottom <= BAR_PX);
      },
      { rootMargin: `-${BAR_PX}px 0px 0px` },
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { past, watch };
}

/** The reading again, at the top of a phone. All of it is on the page, so it is not read out. */
export function SlimBar({
  place,
  reading,
  snapshot,
  shown,
}: {
  place: HomePlace;
  reading: PlaceReading;
  snapshot: Snapshot;
  shown: boolean;
}) {
  const { t, lang } = usePreferences();
  const { value, level } = reading;
  const { indexScale, stations } = snapshot;
  return (
    <div
      className="slim-bar"
      data-testid="slim-bar"
      data-level={level}
      data-shown={shown || undefined}
      aria-hidden="true"
    >
      <span className="slim-bar-words">
        <span>
          {place.kind === "malaysia"
            ? placeLabel(place, lang, stations, reading)
            : placeName(place, lang, stations)}
        </span>
        <strong>{value === null ? t("noReadingNow") : levelWord(level, indexScale, lang)}</strong>
      </span>
      {value !== null && (
        <span className="slim-bar-value">
          <strong>{value}</strong> {indexDefinition(indexScale).unit}
        </span>
      )}
    </div>
  );
}
