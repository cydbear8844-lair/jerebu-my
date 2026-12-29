"use client";

import { House } from "lucide-react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useId, useLayoutEffect, useRef, useState } from "react";
import { usePreferences } from "@/components/preferences";
import { useBookmark } from "@/components/use-bookmark";
import { SearchBox } from "@/components/search-box";
import { useSnapshotView } from "@/components/snapshot-gate";
import { TryAgain } from "@/components/sky/try-again";
import { indexDefinition, stationListIncomplete } from "@/lib/domain";
import { fold } from "@/lib/fold";
import { fill } from "@/lib/i18n";
import { levelWord, type LevelId } from "@/lib/levels";
import { placeKey, readingFor, resolvePlace, useStoredPlace, type StoredPlace } from "@/lib/place";
import { REGIONS } from "@/lib/regions";
import { unavailableReason } from "@/lib/server-messages";
import "@/components/sky/sky.css";
import { PlaceFacts, PlaceLevel } from "./place-facts";
import { regionRows } from "./region-rows";
import "./places-screen.css";

type Row = {
  /** The saved id: a region id or a station id. */
  id: string;
  /** Matches placeKey(), which marks the place Home shows. */
  key: string;
  name: string;
  meta?: string;
  value: number | null;
  level: LevelId;
  /** What choosing it stores. A station that is not in the list cannot be chosen. */
  choice?: StoredPlace;
  href?: string;
  /** For a saved station that is not in the list, in place of a reading. */
  status?: string;
  names: string[];
};

export function PlacesScreen() {
  const { snapshot, refresh, refreshing, refreshFailed } = useSnapshotView();
  const { t, lang, saved, toggleSaved } = usePreferences();
  const { stored, remember } = useStoredPlace();
  const router = useRouter();
  const ids = { saved: useId(), all: useId() };
  const [query, setQuery] = useState("");
  const [happened, setHappened] = useState<{ saved: boolean; place: string } | null>(null);
  const input = useRef<HTMLInputElement>(null);
  const savedHeading = useRef<HTMLHeadingElement>(null);
  const savedButtons = useRef(new Map<string, HTMLButtonElement>());
  /** Where the focus goes once a removed row has left: a saved place, the heading or the field. */
  const focusAfter = useRef<{ id: string } | "heading" | "search" | null>(null);
  /** The pressed button's place on screen, so that a row added above it does not move it. */
  const anchor = useRef<{ button: HTMLElement; top: number } | null>(null);

  const available = snapshot.status === "available";
  const unit = indexDefinition(snapshot.indexScale).unit;
  const name = (region: (typeof REGIONS)[number]) => (lang === "bm" ? region.nameBm : region.name);

  const regions = regionRows(snapshot, lang).map(({ region, ...row }): Row => ({
    ...row,
    id: region.id,
    key: `region:${region.id}`,
    choice: { kind: "region", regionId: region.id },
    href: `/region/${region.slug}`,
  }));

  const savedRows = saved.map((id): Row => {
    const region = regions.find((item) => item.id === id);
    if (region) return region;
    const station = snapshot.stations.find((item) => item.id === id);
    if (!station)
      return {
        id,
        key: `station:${id}`,
        name: id,
        value: null,
        level: "none",
        status: t(
          stationListIncomplete(snapshot) ? "stationReadingUnavailable" : "stationNotListed",
        ),
        names: [id],
      };
    const reading = readingFor(
      { kind: "station", regionId: station.regionId, stationId: id, how: "browsing" },
      snapshot,
    );
    const home = REGIONS.find((item) => item.id === station.regionId);
    return {
      id,
      key: `station:${id}`,
      name: station.name,
      meta: home && fill(t("stationIn"), { place: name(home) }),
      value: reading.value,
      level: reading.level,
      choice: { kind: "station", regionId: station.regionId, stationId: id },
      href: `/station/${encodeURIComponent(id)}`,
      names: [station.name],
    };
  });

  const wanted = fold(query);
  const matching = (rows: Row[]) =>
    wanted ? rows.filter((row) => row.names.some((text) => fold(text).includes(wanted))) : rows;
  const shownSaved = matching(savedRows);
  const shownRegions = matching(regions);
  const found = new Set([...shownSaved, ...shownRegions].map((row) => row.key)).size;
  const nothing = Boolean(wanted) && found === 0;

  const home = available ? resolvePlace(stored, null, snapshot) : null;
  const homeKey = home && home.kind !== "malaysia" && home.how === "chosen" ? placeKey(home) : null;

  const savedList = saved.join("|");
  useLayoutEffect(() => {
    const target = focusAfter.current;
    focusAfter.current = null;
    if (target === "heading") savedHeading.current?.focus();
    else if (target === "search") input.current?.focus();
    else if (target) savedButtons.current.get(target.id)?.focus();
    const held = anchor.current;
    anchor.current = null;
    const moved = held && held.button.getBoundingClientRect().top - held.top;
    if (moved) window.scrollBy({ top: moved, behavior: "instant" });
  }, [savedList]);

  function toggle(row: Row, inSavedList: boolean, button: HTMLElement) {
    const wasSaved = saved.includes(row.id);
    if (inSavedList) {
      // The pressed button leaves with its row. A heading that a search hides cannot take the focus.
      const at = shownSaved.findIndex((item) => item.id === row.id);
      const next = shownSaved[at + 1] ?? shownSaved[at - 1];
      focusAfter.current = next ? { id: next.id } : wanted ? "search" : "heading";
    } else {
      anchor.current = { button, top: button.getBoundingClientRect().top };
    }
    toggleSaved(row.id);
    setHappened({ saved: !wasSaved, place: row.name });
  }
  function choose(row: Row) {
    if (!row.choice) return;
    remember(row.choice);
    router.push("/");
  }

  const row = (item: Row, inSavedList: boolean) => (
    <PlaceRow
      key={item.key}
      row={item}
      unit={unit}
      word={levelWord(item.level, snapshot.indexScale, lang)}
      shownOnHome={item.key === homeKey}
      isSaved={saved.includes(item.id)}
      onChoose={() => choose(item)}
      onToggle={(button) => toggle(item, inSavedList, button)}
      saveRef={
        inSavedList
          ? (button) => {
              if (button) savedButtons.current.set(item.id, button);
              else savedButtons.current.delete(item.id);
            }
          : undefined
      }
    />
  );

  return (
    <main id="main" className="places">
      <div className="places-body">
        {snapshot.mode === "demo" && <p className="places-demo">{t("demoLabel")}</p>}
        <h1 className="places-title" tabIndex={-1}>
          {t("places")}
        </h1>
        <p className="places-hint">{t("placesHint")}</p>
        {!available && (
          <div className="places-notice">
            <p className="places-notice-title">{t("liveUnavailable")}</p>
            <p>{t(unavailableReason(snapshot.message))}</p>
            <TryAgain onPress={refresh} busy={refreshing} failed={refreshFailed} />
          </div>
        )}
        <div role="search" className="places-search">
          <SearchBox
            input={input}
            label={t("searchPlaces")}
            query={query}
            onChange={(next) => {
              setQuery(next);
              setHappened(null);
            }}
            found={
              wanted &&
              (nothing
                ? t("placesNone")
                : found === 1
                  ? t("placesFoundOne")
                  : fill(t("placesFound"), { count: found }))
            }
          />
          <p role="status" className="sr-only">
            {happened &&
              fill(t(happened.saved ? "placeSaved" : "placeRemoved"), { place: happened.place })}
          </p>
        </div>
        {!nothing && (saved.length === 0 || shownSaved.length > 0) && (
          <section aria-labelledby={ids.saved} className="places-list">
            <h2 id={ids.saved} ref={savedHeading} tabIndex={-1}>
              {t("saved")}
            </h2>
            {saved.length === 0 ? (
              <p className="places-empty">{t("noSavedPlaces")}</p>
            ) : (
              <ul role="list">{shownSaved.map((item) => row(item, true))}</ul>
            )}
          </section>
        )}
        {shownRegions.length > 0 && (
          <section aria-labelledby={ids.all} className="places-list">
            <h2 id={ids.all}>{t("allRegions")}</h2>
            <ul role="list">{shownRegions.map((item) => row(item, false))}</ul>
          </section>
        )}
      </div>
    </main>
  );
}

function PlaceRow({
  row,
  unit,
  word,
  shownOnHome,
  isSaved,
  onChoose,
  onToggle,
  saveRef,
}: {
  row: Row;
  unit: string;
  word: string;
  shownOnHome: boolean;
  isSaved: boolean;
  onChoose(): void;
  onToggle(button: HTMLButtonElement): void;
  saveRef?: (button: HTMLButtonElement | null) => void;
}) {
  const { t } = usePreferences();
  const { bookmark, onPress } = useBookmark(isSaved);
  const text = (
    <PlaceFacts name={row.name} value={row.value} unit={unit}>
      {row.meta && (
        <>
          <span className="place-meta">{row.meta}</span>{" "}
        </>
      )}
      {row.status ? <span className="place-meta">{row.status}</span> : <PlaceLevel word={word} />}
      {shownOnHome && (
        <>
          {" "}
          <span className="place-home">
            <House aria-hidden="true" />
            {t("shownOnHome")}
          </span>
        </>
      )}
    </PlaceFacts>
  );
  return (
    <li className="place-row" data-level={row.level}>
      <div className="place-row-grid">
        {row.choice ? (
          <button type="button" className="place-main" onClick={onChoose}>
            {text}
          </button>
        ) : (
          <div className="place-main">{text}</div>
        )}
        {row.href && (
          <Link
            href={row.href}
            prefetch={false}
            className="place-details"
            aria-label={fill(t("seeDetailsOf"), { place: row.name })}
          >
            {t("seeDetails")}
          </Link>
        )}
        <button
          ref={saveRef}
          type="button"
          className="place-save"
          aria-pressed={isSaved}
          aria-label={fill(t("savePlace"), { place: row.name })}
          onClick={(event) => {
            onPress();
            onToggle(event.currentTarget);
          }}
        >
          <span className="press">{bookmark}</span>
        </button>
      </div>
    </li>
  );
}
