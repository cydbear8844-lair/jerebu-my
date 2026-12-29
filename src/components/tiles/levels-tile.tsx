"use client";

import { usePreferences } from "@/components/preferences";
import { useSnapshotView } from "@/components/snapshot-gate";
import { indexDefinition } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import { levelWord, type LevelId } from "@/lib/levels";
import { regionReadings } from "@/lib/region-readings";
import { Tile } from "./tile";

export function LevelsTile() {
  const { t, lang } = usePreferences();
  const { snapshot } = useSnapshotView();
  const readings = regionReadings(snapshot);
  const old = readings.filter((reading) => reading.old).length;
  const levels: LevelId[] = [
    ...indexDefinition(snapshot.indexScale).categories.map(({ id }) => id),
    "none",
  ];
  const at = (level: LevelId) => readings.filter((reading) => reading.level === level);
  return (
    <Tile kind="levels" title={t("regionsAtLevel")}>
      <div className="tile-levels-strip" aria-hidden="true">
        {levels.flatMap(at).map(({ region, level }) => (
          <span key={region.id} data-level={level} />
        ))}
      </div>
      <ul role="list" className="tile-levels-rows">
        {levels.map((level) => (
          <li key={level} data-level={level}>
            <span className="tile-swatch" aria-hidden="true" />
            <span>{levelWord(level, snapshot.indexScale, lang)}</span>{" "}
            <strong>{at(level).length}</strong>
            {level === "none" && old > 0 && (
              <small className="tile-note">{fill(t("oldReadings"), { count: old })}</small>
            )}
          </li>
        ))}
      </ul>
    </Tile>
  );
}
