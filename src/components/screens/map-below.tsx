"use client";

import { CurrentObservationsNote } from "@/components/history";
import { usePreferences } from "@/components/preferences";
import { RefreshReadings } from "@/components/refresh-readings";
import { DataAttribution } from "@/components/sky/data-attribution";
import { useSnapshotView } from "@/components/snapshot-gate";
import { formatMYT, indexDefinition, observationStatus } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import { levelFor, levelWord, type LevelId } from "@/lib/levels";
import type { MapMode } from "@/lib/map-colors";
import type { Snapshot } from "@/lib/types";
import { LevelSwatch } from "./map-key";

/** The colours as the map paints them, with how many stations are at each level. */
export function MapLegend({ snapshot, mode }: { snapshot: Snapshot; mode: MapMode }) {
  const { t, lang } = usePreferences();
  const scale = snapshot.indexScale;
  const index = indexDefinition(scale);
  const levels = snapshot.observations
    .filter((observation) => observationStatus(observation, snapshot.asOf) === "fresh")
    .map(({ value }) => levelFor(value, scale));
  const stations = (level: LevelId) => {
    const count = levels.filter((item) => item === level).length;
    return `${count} ${t(count === 1 ? "stationCountOne" : "stationCountOther")}`;
  };
  return (
    <section className="map-card" data-testid="map-legend" aria-labelledby="map-legend-title">
      <h2 id="map-legend-title">{scale === "MY_IPU" ? t("legend") : index.label}</h2>
      <ul role="list" className="map-legend-levels">
        {index.categories.map(({ id }, band) => (
          <li key={id}>
            <LevelSwatch level={id as LevelId} mode={mode} />
            <span>
              {levelWord(id, scale, lang)}{" "}
              <small>
                {index.thresholds[band]} · {stations(id)}
              </small>
            </span>
          </li>
        ))}
        <li>
          <LevelSwatch level="none" mode={mode} />
          <span>{t("noData")}</span>
        </li>
      </ul>
      <p>{t("legendNote")}</p>
      <p>{t("stationDotsNote")}</p>
    </section>
  );
}

/** Where live readings come from, and the way to newer ones. */
export function MapSource() {
  const { t, lang } = usePreferences();
  const { snapshot, retrievedAt } = useSnapshotView();
  const total = snapshot.coverage?.discovered;
  const shown = snapshot.stations.length;
  return (
    <section className="map-card" aria-labelledby="map-source-title">
      <h2 id="map-source-title">{t("whereFrom")}</h2>
      <p>{fill(t("retrievedUnvalidated"), { time: formatMYT(retrievedAt, lang) })}</p>
      <div className="map-source-refresh">
        <RefreshReadings className="map-button" />
      </div>
      <DataAttribution sources={snapshot.attribution} />
      <p>
        {t("stationsUnverified")}{" "}
        {total !== undefined && total >= shown && fill(t("stationsIncluded"), { shown, total })}
      </p>
      <p>{t("currentMeans")}</p>
      <CurrentObservationsNote />
    </section>
  );
}
