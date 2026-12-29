"use client";

import { ArrowDownUp } from "lucide-react";
import Link from "next/link";
import { usePreferences } from "@/components/preferences";
import { useSnapshotView } from "@/components/snapshot-gate";
import { indexDefinition } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import { levelWord } from "@/lib/levels";
import { highestFirst } from "@/lib/place";
import { stationReadings, type StationReading } from "@/lib/region-readings";
import { Tile } from "./tile";

/** The lowest and the highest current reading in a region, each with its station. */
export function RangeTile({ regionId }: { regionId: string }) {
  const { t } = usePreferences();
  const { snapshot } = useSnapshotView();
  // The two ends of one order, so that equal readings still give two stations.
  const current = stationReadings(regionId, snapshot)
    .flatMap(({ station, reading }) =>
      reading.value === null ? [] : [{ station, reading, value: reading.value }],
    )
    .sort(highestFirst);
  const highest = current[0];
  const lowest = current[current.length - 1];
  return (
    <Tile kind="range" title={t("lowestAndHighest")} icon={ArrowDownUp}>
      {current.length === 0 && <p>{t("noData")}</p>}
      {current.length === 1 && (
        <>
          <p>{fill(t("onlyCurrent"), { station: lowest.station.name })}</p>
          <p data-level={lowest.reading.level}>
            <Value reading={lowest.reading} />
          </p>
        </>
      )}
      {current.length > 1 && (
        <dl className="tile-range-ends">
          <End name={t("lowest")} station={lowest.station} reading={lowest.reading} />
          <End name={t("highestOne")} station={highest.station} reading={highest.reading} />
        </dl>
      )}
    </Tile>
  );
}

function End({ name, station, reading }: { name: string } & StationReading) {
  return (
    <div data-level={reading.level}>
      <dt>{name}</dt>{" "}
      <dd>
        <Value reading={reading} />
      </dd>{" "}
      <dd>
        <Link
          className="tile-link"
          href={`/station/${encodeURIComponent(station.id)}`}
          prefetch={false}
        >
          <span className="press">{station.name}</span>
        </Link>
      </dd>
    </div>
  );
}

function Value({ reading: { value, level } }: Pick<StationReading, "reading">) {
  const { lang } = usePreferences();
  const { indexScale } = useSnapshotView().snapshot;
  return (
    <span className="tile-range-value">
      <span className="tile-swatch" aria-hidden="true" />
      <span>
        <strong>{value}</strong> {indexDefinition(indexScale).unit},{" "}
        {levelWord(level, indexScale, lang)}
      </span>
    </span>
  );
}
