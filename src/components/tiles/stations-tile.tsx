"use client";

import { MapPinned } from "lucide-react";
import Link from "next/link";
import { useId, useRef, useState } from "react";
import { usePreferences } from "@/components/preferences";
import { SearchBox } from "@/components/search-box";
import { readingTime } from "@/components/sky/reading-time";
import { useSnapshotView } from "@/components/snapshot-gate";
import { indexDefinition } from "@/lib/domain";
import { fold } from "@/lib/fold";
import { fill } from "@/lib/i18n";
import { levelWord } from "@/lib/levels";
import { stationReadings, type StationReading } from "@/lib/region-readings";
import { Tile } from "./tile";

type Sort = "name" | "value";

/** Every station of a region with its own reading, to search and sort. */
export function StationsTile({ regionId }: { regionId: string }) {
  const { t, lang } = usePreferences();
  const { snapshot } = useSnapshotView();
  const input = useRef<HTMLInputElement>(null);
  const sortId = useId();
  const [query, setQuery] = useState("");
  const [sort, setSort] = useState<Sort>("name");

  const stations = stationReadings(regionId, snapshot);
  const wanted = fold(query);
  const byName = (a: StationReading, b: StationReading) =>
    a.station.name.localeCompare(b.station.name, lang === "bm" ? "ms" : "en");
  // A reading is never below 0, so a station without one comes after every station that has one.
  const byValue = (a: StationReading, b: StationReading) =>
    (b.reading.value ?? -1) - (a.reading.value ?? -1) || byName(a, b);
  const rows = stations
    .filter(({ station }) => fold(station.name).includes(wanted))
    .sort(sort === "value" ? byValue : byName);
  return (
    <Tile kind="stations" title={t("stations")} icon={MapPinned}>
      {stations.length === 0 && <p>{t("noStations")}</p>}
      {(stations.length > 1 || query) && (
        <div className="tile-stations-tools">
          <SearchBox
            input={input}
            label={t("searchStations")}
            query={query}
            onChange={setQuery}
            found={
              wanted &&
              (rows.length === 0
                ? t("noMatches")
                : rows.length === 1
                  ? t("stationsFoundOne")
                  : fill(t("stationsFound"), { count: rows.length }))
            }
          />
          <div className="tile-select">
            <label htmlFor={sortId}>{t("sort")}</label>
            <select
              id={sortId}
              value={sort}
              onChange={(event) => setSort(event.target.value as Sort)}
            >
              <option value="name">{t("name")}</option>
              <option value="value">{t("valueSort")}</option>
            </select>
          </div>
        </div>
      )}
      {rows.length > 0 && (
        <ul role="list" className="tile-stations-rows">
          {rows.map((row) => (
            <StationRow key={row.station.id} {...row} />
          ))}
        </ul>
      )}
    </Tile>
  );
}

function StationRow({ station, reading }: StationReading) {
  const { t, lang } = usePreferences();
  const { asOf, indexScale } = useSnapshotView().snapshot;
  const { value, level, observedAt, last } = reading;
  const time = (at: string) => readingTime(at, asOf, lang);
  return (
    <li data-level={level}>
      <Link
        className="tile-link tile-stations-name"
        href={`/station/${encodeURIComponent(station.id)}`}
        prefetch={false}
      >
        <span className="press">{station.name}</span>
      </Link>{" "}
      {value !== null && (
        <>
          <span className="tile-stations-value">
            <strong>{value}</strong> {indexDefinition(indexScale).unit}
          </span>{" "}
        </>
      )}
      <span className="tile-stations-word">
        <span className="tile-swatch" aria-hidden="true" />
        {last ? t("oldReadingHere") : levelWord(level, indexScale, lang)}
      </span>
      {observedAt && (
        <>
          {" "}
          <span className="tile-stations-time">
            {fill(t("measuredAt"), { time: time(observedAt) })}
          </span>
        </>
      )}
      {last && (
        <>
          {" "}
          <span className="tile-stations-time">
            {fill(t("lastReadingHere"), { value: last.value, time: time(last.observedAt) })}
          </span>
        </>
      )}
    </li>
  );
}
