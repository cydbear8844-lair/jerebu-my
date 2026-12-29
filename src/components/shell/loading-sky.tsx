"use client";

import { MapPin } from "lucide-react";
import { usePreferences } from "@/components/preferences";
import { Landscape } from "@/components/sky/landscape";
import { placeLabel } from "@/components/sky/place-label";
import { resolvePlace, useStoredPlace } from "@/lib/place";
import { pageHeading, useHandOnFocus } from "@/lib/use-hand-on-focus";
import "@/components/sky/sky.css";

/**
 * The neutral sky while the readings are on their way, with the place on pages that show it. After
 * Try again it holds the focus on its heading, and hands it on to the page that follows.
 */
export function LoadingSky({ named, guess }: { named: boolean; guess: string | null }) {
  const { t, lang } = usePreferences();
  const { ready, stored } = useStoredPlace();
  const place = resolvePlace(stored, guess, { stations: [] });
  const own = useHandOnFocus<HTMLElement>(pageHeading);
  return (
    <main ref={own} id="main" className={named ? "sky-stage sky-stage-peek" : "sky-stage"}>
      <Landscape level="none" />
      <div className="sky-copy" role="status">
        {/* Unread, this can only be the guess: shell.css hides it from a visitor with a stored place. */}
        <p className="reading-place" data-testid="loading-place" data-unread={!ready || undefined}>
          {named && place.kind !== "malaysia" && (
            <>
              <MapPin aria-hidden="true" />
              <span>{placeLabel(place, lang)}</span>
            </>
          )}
        </p>
        <h1 className="sky-title" tabIndex={-1}>
          {t("gettingReadings")}
        </h1>
      </div>
    </main>
  );
}
