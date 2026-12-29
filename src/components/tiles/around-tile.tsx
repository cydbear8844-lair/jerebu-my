"use client";

import { MapPin } from "lucide-react";
import Link from "next/link";
import type { CSSProperties } from "react";
import { usePreferences } from "@/components/preferences";
import { placeName } from "@/components/sky/place-label";
import { useSnapshotView } from "@/components/snapshot-gate";
import { indexDefinition } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import { levelWord, scalePosition } from "@/lib/levels";
import { nearestRegions, placeCoordinates, type HomePlace, type PlaceReading } from "@/lib/place";
import { regionReadings } from "@/lib/region-readings";
import { Tile } from "./tile";
import { useSeen } from "./use-seen";

const ROWS = 3;

export function AroundTile({ place, reading }: { place: HomePlace; reading: PlaceReading }) {
  const { t, lang } = usePreferences();
  const { snapshot } = useSnapshotView();
  const { seen, watch } = useSeen();
  if (place.kind === "malaysia") return null;
  const scale = snapshot.indexScale;
  const readings = regionReadings(snapshot);
  const rows = nearestRegions(placeCoordinates(place, snapshot.stations), snapshot, {
    exclude: [place.regionId],
    withReading: true,
  })
    .slice(0, ROWS)
    .map(({ id }) => readings.find(({ region }) => region.id === id)!);
  if (!rows.length) return null;
  // A place that is only looked at can be far from the visitor.
  const title =
    place.how === "browsing"
      ? fill(t("aroundPlace"), { place: placeName(place, lang, snapshot.stations) })
      : t("aroundYou");
  return (
    <Tile
      kind="around"
      title={reading.value === null ? t("nearestWithReading") : title}
      icon={MapPin}
      watch={watch}
      seen={seen}
    >
      <ul role="list" className="tile-around-rows">
        {rows.map(({ region, value, level }) => (
          <li key={region.id}>
            <Link href={`/region/${region.slug}`} prefetch={false} data-level={level}>
              <span className="tile-around-name">
                {lang === "bm" ? region.nameBm : region.name}
              </span>{" "}
              <span className="tile-around-value">
                <strong>{value}</strong> {indexDefinition(scale).unit}
              </span>{" "}
              <span className="tile-around-track" data-testid="around-bar" aria-hidden="true">
                {value! > 0 && (
                  <span style={{ "--share": scalePosition(value!, scale) } as CSSProperties} />
                )}
              </span>
              <span className="tile-around-word">{levelWord(level, scale, lang)}</span>
            </Link>
          </li>
        ))}
      </ul>
    </Tile>
  );
}
