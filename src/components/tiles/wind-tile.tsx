"use client";

import { Navigation, Wind } from "lucide-react";
import type { CSSProperties } from "react";
import { usePreferences } from "@/components/preferences";
import { DataAttribution } from "@/components/sky/data-attribution";
import { readingTime } from "@/components/sky/reading-time";
import { useSnapshotView } from "@/components/snapshot-gate";
import { windFrom } from "@/lib/i18n";
import { placeCoordinates, type HomePlace } from "@/lib/place";
import { useWindAt } from "@/lib/use-wind-at";
import { Tile } from "./tile";
import { useSeen } from "./use-seen";

const SOURCES = [
  { name: "Open-Meteo", url: "https://open-meteo.com/" },
  { name: "ECMWF", url: "https://www.ecmwf.int/" },
  { name: "CC BY 4.0", url: "https://creativecommons.org/licenses/by/4.0/" },
];
// The icon itself points north-east, and the arrow shows where the wind is going.
const ICON_TURN = 135;

export function WindTile({ place }: { place: HomePlace }) {
  return place.kind === "malaysia" ? null : <PlaceWind place={place} />;
}

function PlaceWind({ place }: { place: Exclude<HomePlace, { kind: "malaysia" }> }) {
  const { t, lang } = usePreferences();
  const { snapshot, retrievedAt } = useSnapshotView();
  const { seen, watch } = useSeen();
  const demo = snapshot.mode === "demo";
  // Demo replay moves the time shown. Live wind stays at the hour of the readings.
  const at = demo ? snapshot.asOf : retrievedAt;
  const wind = useWindAt(placeCoordinates(place, snapshot.stations), at, seen);
  const speed = Math.round(wind.speedKmh ?? 0);
  // A speed that reads as 0 has no direction worth giving.
  const from = speed > 0 ? (wind.directionFromDegrees ?? null) : null;
  return (
    <Tile kind="wind" title={t("wind")} icon={Wind} watch={watch}>
      <span className="tile-wind-dial" data-state={wind.state} aria-hidden="true">
        <span>{lang === "bm" ? "U" : "N"}</span>
        {from !== null && (
          <Navigation
            data-testid="wind-arrow"
            style={{ "--turn": `${Math.round(from) + ICON_TURN}deg` } as CSSProperties}
          />
        )}
      </span>
      <div className="tile-wind-now">
        {wind.state === "ready" ? (
          <>
            <p className="tile-fact">{speed} km/h</p>
            <p>{from !== null && wind.compass ? windFrom[lang][wind.compass] : t("windCalm")}</p>
            <p className="tile-note">
              {t(demo ? "windSimulated" : "windEstimate")},{" "}
              {readingTime(wind.validAt!, snapshot.asOf, lang)}
            </p>
          </>
        ) : (
          // Keyed, so that a message is replaced where it stands and never seen to move.
          <p key={wind.state}>
            {t(wind.state === "unavailable" ? "windUnavailable" : "windLoading")}
          </p>
        )}
      </div>
      {!demo && (
        <div className="tile-note">
          {/* Keeps its room while there is no wind to explain. */}
          <p style={{ visibility: wind.state === "ready" ? undefined : "hidden" }}>
            {t("windPoints")}
          </p>
          <DataAttribution sources={SOURCES} />
        </div>
      )}
    </Tile>
  );
}
