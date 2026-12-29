"use client";

import { Leaf } from "lucide-react";
import { usePreferences } from "@/components/preferences";
import { useSnapshotView } from "@/components/snapshot-gate";
import { indexDefinition } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import { levelWord } from "@/lib/levels";
import { regionReadings } from "@/lib/region-readings";
import { Tile } from "./tile";

export function ClearestTile() {
  const { t, lang } = usePreferences();
  const { snapshot } = useSnapshotView();
  const current = regionReadings(snapshot).filter(({ value }) => value !== null);
  const lowest = Math.min(...current.map(({ value }) => value!));
  const [first, ...others] = current.filter(({ value }) => value === lowest);
  return (
    <Tile kind="clearest" title={t("clearestNow")} icon={Leaf}>
      {first ? (
        <div>
          <p className="tile-fact">{lang === "bm" ? first.region.nameBm : first.region.name}</p>
          {others.length > 0 && (
            <p>
              {others.length === 1 ? t("oneOther") : fill(t("others"), { count: others.length })}
            </p>
          )}
          <p className="tile-clearest-level" data-level={first.level}>
            <span className="tile-swatch" aria-hidden="true" />
            <span>
              <strong>{lowest}</strong> {indexDefinition(snapshot.indexScale).unit},{" "}
              {levelWord(first.level, snapshot.indexScale, lang)}
            </span>
          </p>
          <p className="tile-note">{t("lowestReading")}</p>
        </div>
      ) : (
        <p>{t("noReadingNow")}</p>
      )}
    </Tile>
  );
}
