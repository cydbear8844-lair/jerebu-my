"use client";

import { MapPin } from "lucide-react";
import Link from "next/link";
import { usePreferences } from "@/components/preferences";
import { useSnapshotView } from "@/components/snapshot-gate";
import { StillMap } from "@/components/still-map";
import { fill } from "@/lib/i18n";
import { levelWord } from "@/lib/levels";
import type { PlaceReading } from "@/lib/place";
import type { Region } from "@/lib/types";
import { Tile } from "./tile";

/** Where the region is, with the way to it on the live map. */
export function PlaceTile({ region, reading }: { region: Region; reading: PlaceReading }) {
  const { t, lang } = usePreferences();
  const { snapshot } = useSnapshotView();
  return (
    <Tile kind="place" title={t("onMap")} icon={MapPin}>
      <div className="tile-malaysia-layout">
        <StillMap snapshot={snapshot} currentId={region.id} />
        <div>
          <p className="tile-note">
            {fill(t("markedOnMap"), {
              place: lang === "bm" ? region.nameBm : region.name,
              level:
                reading.value === null
                  ? t("noReadingNow")
                  : levelWord(reading.level, snapshot.indexScale, lang),
            })}
          </p>
          <Link
            className="tile-link tile-malaysia-open"
            href={`/map#region=${region.slug}`}
            prefetch={false}
          >
            <span className="press">{t("seeOnMap")}</span>
          </Link>
        </div>
      </div>
    </Tile>
  );
}
