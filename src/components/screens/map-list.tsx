"use client";

import { useEffect, useRef, useState } from "react";
import { usePreferences } from "@/components/preferences";
import { SearchBox } from "@/components/search-box";
import { indexDefinition } from "@/lib/domain";
import { fold } from "@/lib/fold";
import { fill } from "@/lib/i18n";
import { levelWord } from "@/lib/levels";
import type { Region, Snapshot } from "@/lib/types";
import { MapPanel, type PanelFocus } from "./map-panel";
import { PlaceFacts, PlaceLevel } from "./place-facts";
import { regionRows } from "./region-rows";

/** Every region with its reading, for whoever does not use the map, or has none. */
export function MapList({
  snapshot,
  selected,
  focus,
  onSelect,
  onHover,
  onClose,
}: {
  snapshot: Snapshot;
  selected?: string;
  focus: PanelFocus;
  onSelect(region: Region): void;
  onHover(regionId: string | null): void;
  onClose?: () => void;
}) {
  const { t, lang } = usePreferences();
  const input = useRef<HTMLInputElement>(null);
  const [query, setQuery] = useState("");
  // A row that goes with the pointer or the focus on it does not say that they left.
  useEffect(() => () => onHover(null), [query, onHover]);
  const wanted = fold(query);
  const rows = regionRows(snapshot, lang).filter(({ names }) =>
    names.some((name) => fold(name).includes(wanted)),
  );
  const { unit } = indexDefinition(snapshot.indexScale);
  return (
    <MapPanel kind="list" title={t("allRegions")} focus={focus} onClose={onClose}>
      <div role="search">
        <SearchBox
          input={input}
          label={t("searchPlaces")}
          query={query}
          onChange={setQuery}
          found={
            wanted &&
            (rows.length === 0
              ? t("placesNone")
              : rows.length === 1
                ? t("placesFoundOne")
                : fill(t("placesFound"), { count: rows.length }))
          }
        />
      </div>
      <ul role="list">
        {rows.map(({ region, name, value, level }) => (
          <li key={region.id} className="place-row" data-level={level}>
            <button
              type="button"
              className="place-main"
              aria-current={region.id === selected || undefined}
              onClick={() => onSelect(region)}
              onMouseEnter={() => onHover(region.id)}
              onMouseLeave={() => onHover(null)}
              onFocus={() => onHover(region.id)}
              onBlur={() => onHover(null)}
            >
              <PlaceFacts name={name} value={value} unit={unit}>
                <PlaceLevel word={levelWord(level, snapshot.indexScale, lang)} />
              </PlaceFacts>
            </button>
          </li>
        ))}
      </ul>
    </MapPanel>
  );
}
