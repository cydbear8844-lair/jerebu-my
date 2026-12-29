"use client";

import { usePreferences } from "@/components/preferences";
import { LevelFace } from "@/components/sky/level-face";
import { readingTime } from "@/components/sky/reading-time";
import { indexDefinition } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import { levelWord } from "@/lib/levels";
import { readingFor } from "@/lib/place";
import type { Region, Snapshot } from "@/lib/types";
import "./peek-card.css";

/**
 * What the plate of a region opens into while someone points at it. It lies inside that button, so
 * a press on it opens the region. The button's own name has the reading, and the panel that it
 * opens has the rest, so assistive technology does not get this too.
 */
export function PeekCard({ region, snapshot }: { region: Region; snapshot: Snapshot }) {
  const { t, lang } = usePreferences();
  const { value, level, observedAt, reportingCount } = readingFor(
    { kind: "region", regionId: region.id, how: "browsing" },
    snapshot,
  );
  const total = snapshot.stations.filter(({ regionId }) => regionId === region.id).length;
  return (
    <span className="peek-card" data-testid="peek-card" data-level={level} aria-hidden="true">
      <span className="peek-head">
        <b>{lang === "bm" ? region.nameBm : region.name}</b>
        {value !== null && (
          <span className="peek-value">
            <b>{value}</b> {indexDefinition(snapshot.indexScale).unit}
          </span>
        )}
      </span>{" "}
      <span className="peek-level">
        <LevelFace level={level} />
        {value === null ? t("noReadingNow") : levelWord(level, snapshot.indexScale, lang)}
      </span>{" "}
      {observedAt && (
        <>
          <span>{fill(t("cardStations"), { count: reportingCount, total })}</span>{" "}
          <span>
            {fill(t("cardTime"), { time: readingTime(observedAt, snapshot.asOf, lang) })}
          </span>{" "}
        </>
      )}
      <span className="peek-open">{t("pressToOpen")}</span>
    </span>
  );
}
