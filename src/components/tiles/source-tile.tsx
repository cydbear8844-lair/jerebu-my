"use client";

import { RadioTower } from "lucide-react";
import Link from "next/link";
import type { ReactNode } from "react";
import { usePreferences } from "@/components/preferences";
import { RefreshReadings } from "@/components/refresh-readings";
import { DataAttribution } from "@/components/sky/data-attribution";
import { regionName } from "@/components/sky/place-label";
import { useSnapshotView } from "@/components/snapshot-gate";
import { formatMYT } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import type { HomePlace, PlaceReading } from "@/lib/place";
import type { Snapshot } from "@/lib/types";
import { Tile } from "./tile";

/** Demo has only the stations it shows. A total that is unknown, zero or too low is left out. */
function stationCount(snapshot: Snapshot, regionId: string | undefined) {
  if (!regionId) return null;
  const shown = snapshot.stations.filter((station) => station.regionId === regionId).length;
  const total = snapshot.mode === "demo" ? shown : snapshot.coverage?.byRegion?.[regionId];
  return total && total >= shown ? { shown, total } : null;
}

export function SourceTile({
  place,
  reading,
  children,
}: {
  place: HomePlace;
  reading: PlaceReading;
  /** Anything more to say about the readings. */
  children?: ReactNode;
}) {
  const { t, lang } = usePreferences();
  const { snapshot, retrievedAt } = useSnapshotView();
  const demo = snapshot.mode === "demo";
  const station = reading.station ?? reading.last?.station;
  const observedAt = reading.observedAt ?? reading.last?.observedAt;
  const regionId = place.kind === "malaysia" ? station?.regionId : place.regionId;
  const region = regionName(regionId, lang);
  const count = stationCount(snapshot, regionId);
  const time = (at: string) => `${formatMYT(at, lang)} MYT`;
  return (
    <Tile kind="source" title={t("whereFrom")} icon={RadioTower}>
      <dl className="tile-source-facts">
        <div>
          <dt>{t("provider")}</dt>
          <dd>{t(demo ? "providerDemo" : "providerWaqi")}</dd>
        </div>
        {station && (
          <div>
            <dt>{t("station")}</dt>
            <dd>
              {station.name}
              {place.kind === "malaysia" && `, ${region}`}
              {!reading.station && ` (${t("oldReading")})`}
            </dd>
          </div>
        )}
        {observedAt && (
          <div>
            <dt>{t(demo ? "simulatedFor" : "measured")}</dt>
            <dd>{time(observedAt)}</dd>
          </div>
        )}
        <div>
          <dt>{t("retrieved")}</dt>
          <dd>{time(retrievedAt)}</dd>
        </div>
        {count && region && (
          <div>
            <dt>{fill(t("stationsIn"), { place: region })}</dt>
            <dd>{fill(t("stationsShown"), count)}</dd>
          </div>
        )}
      </dl>
      <p>{t(demo ? "simulatedNote" : "unvalidatedNote")}</p>
      {children}
      <div className="tile-note">
        <DataAttribution sources={snapshot.attribution} />
      </div>
      <Link className="tile-link" href="/about" prefetch={false}>
        <span className="press">{t("howThisWorks")}</span>
      </Link>
      {!demo && (
        <div className="tile-source-refresh">
          <RefreshReadings className="tile-button" />
        </div>
      )}
    </Tile>
  );
}
