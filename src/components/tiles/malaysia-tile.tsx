"use client";

import { Map } from "lucide-react";
import Link from "next/link";
import { useLayoutEffect, ViewTransition } from "react";
import { usePreferences } from "@/components/preferences";
import { useSnapshotView } from "@/components/snapshot-gate";
import { StillMap } from "@/components/still-map";
import { indexDefinition } from "@/lib/domain";
import { leaveFromTile, leftHome } from "@/lib/from-tile";
import { fill } from "@/lib/i18n";
import { levelWord, type LevelId } from "@/lib/levels";
import { regionReadings } from "@/lib/region-readings";
import { Tile } from "./tile";

export function MalaysiaTile() {
  const { t, lang } = usePreferences();
  const { snapshot } = useSnapshotView();
  // The next page has been drawn by then, and has read how the visitor left.
  useLayoutEffect(() => leftHome, []);
  const readings = regionReadings(snapshot);
  const worstFirst: LevelId[] = indexDefinition(snapshot.indexScale)
    .categories.map(({ id }) => id)
    .reverse();
  const groups = [...worstFirst, "none" as const]
    .map((level) => ({ level, regions: readings.filter((item) => item.level === level) }))
    .filter(({ regions }) => regions.length > 0);
  return (
    <Tile kind="malaysia" title={t("acrossMalaysia")} icon={Map}>
      <div className="tile-malaysia-layout">
        <ViewTransition name="malaysia-map" share="map-grow" default="none">
          <StillMap snapshot={snapshot} />
        </ViewTransition>
        <div>
          <ul role="list" className="tile-malaysia-levels">
            {groups.map(({ level, regions }) => (
              <li key={level} data-level={level}>
                <span className="tile-swatch" aria-hidden="true" />
                <span>
                  <strong>{levelWord(level, snapshot.indexScale, lang)}:</strong>{" "}
                  {regions
                    .map(({ region, old }) => {
                      const name = lang === "bm" ? region.nameBm : region.name;
                      return old ? `${name} (${t("oldReading")})` : name;
                    })
                    .join(", ")}
                </span>
              </li>
            ))}
          </ul>
          <p className="tile-note">
            {fill(t("regionsReporting"), {
              count: readings.filter(({ value }) => value !== null).length,
              total: readings.length,
            })}
          </p>
          <Link
            className="tile-link tile-malaysia-open"
            href="/map"
            prefetch={false}
            onNavigate={leaveFromTile}
          >
            <span className="press">{t("openMap")}</span>
          </Link>
        </div>
      </div>
    </Tile>
  );
}
