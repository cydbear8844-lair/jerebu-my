"use client";

import { MapPin } from "lucide-react";
import Link from "next/link";
import { useRef, type Ref } from "react";
import { usePreferences } from "@/components/preferences";
import { RefreshReadings } from "@/components/refresh-readings";
import { useSnapshotView } from "@/components/snapshot-gate";
import { adviceFor } from "@/lib/advice";
import { formatMYT, indexDefinition } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import { levelRange, levelWord, type LevelId } from "@/lib/levels";
import type { HomePlace, PlaceReading } from "@/lib/place";
import { REGIONS } from "@/lib/regions";
import type { Snapshot, Station } from "@/lib/types";
import type { Example } from "@/lib/use-example";
import { DataAttribution } from "./data-attribution";
import { LevelFace } from "./level-face";
import { LevelPlay } from "./level-play";
import { LevelScale } from "./level-scale";
import { placeLabel, placeName, regionName } from "./place-label";
import { readingTime } from "./reading-time";
import "./sky.css";

const LONG_WORD = 16;
const LONGEST_WORD = 24;

export function ReadingBlock({
  place,
  reading,
  snapshot,
  heading: Heading,
  sources = "links",
  seeLink = false,
  regionLink = false,
  note,
  example,
  ref,
}: {
  place: HomePlace;
  reading: PlaceReading;
  snapshot: Snapshot;
  heading: "h1" | "h2";
  /** "names" is one line of text, for a page whose source tile has the links. */
  sources?: "links" | "names";
  /** Adds a link to the page of the region or station shown. */
  seeLink?: boolean;
  /** Names the region of a station, with a link to its page. */
  regionLink?: boolean;
  /** One line under the reading. */
  note?: string;
  /** Lets the visitor look at each level on the scale. */
  example?: Example;
  ref?: Ref<HTMLDivElement>;
}) {
  const { t, lang } = usePreferences();
  const { retrievedAt } = useSnapshotView();
  const title = useRef<HTMLHeadingElement>(null);
  const { value, level } = reading;
  const live = snapshot.mode === "live";
  const word = value === null ? t("noReadingNow") : levelWord(level, snapshot.indexScale, lang);
  const retrieved = formatMYT(retrievedAt, lang);
  const names = snapshot.attribution?.map(({ name }) => name).join(", ");
  const advice = adviceFor(level, snapshot.indexScale, lang);
  const { unit } = indexDefinition(snapshot.indexScale);
  // Only a reading has a scale to play with.
  const playable = value === null ? undefined : example;
  const behind = playable?.level ? "" : undefined;
  return (
    <div ref={ref} className="reading-block" data-testid="reading">
      {snapshot.mode === "demo" && <p className="reading-demo">{t("demoLabel")}</p>}
      <div className="reading-above">
        <div className="reading-real" data-behind={behind}>
          <Heading ref={title} className="reading-place" tabIndex={-1}>
            <MapPin aria-hidden="true" />
            <span>{placeLabel(place, lang, snapshot.stations, reading)}</span>
          </Heading>
          <PlaceLinks place={place} seeLink={seeLink} stations={snapshot.stations} />
          {regionLink && place.kind === "station" && (
            <p className="reading-links">
              <Link className="sky-link" href={regionHref(place.regionId)} prefetch={false}>
                {fill(t("stationIn"), { place: regionName(place.regionId, lang) ?? "" })}
              </Link>
            </p>
          )}
          <p className="reading-level" data-long={word.length > LONG_WORD || undefined}>
            <LevelFace level={level} />
            <span>{word}</span>
          </p>
          {value !== null && (
            <p className="reading-value" data-testid="reading-value">
              <strong>{value}</strong> {unit}
            </p>
          )}
        </div>
        {playable && <ExampleAbove level={playable.level} scale={snapshot.indexScale} />}
      </div>
      {playable && value !== null ? (
        <LevelPlay value={value} scale={snapshot.indexScale} example={playable} />
      ) : (
        value !== null && <LevelScale value={value} scale={snapshot.indexScale} />
      )}
      <div className="reading-below">
        <div className="reading-real" data-behind={behind}>
          {advice && <p className="reading-advice">{advice.most}</p>}
          <ReadingOrigin place={place} reading={reading} asOf={snapshot.asOf} />
          {place.kind === "station" && place.how === "nearest" && (
            <p className="reading-origin">{t("stationNotYou")}</p>
          )}
          {note && <p className="reading-origin">{note}</p>}
          {live && (
            <div className="reading-source">
              {sources === "names" && names ? (
                <p>{fill(t("dataFrom"), { sources: names, time: retrieved })}</p>
              ) : (
                <>
                  <p>{fill(t("retrievedUnvalidated"), { time: retrieved })}</p>
                  <DataAttribution sources={snapshot.attribution} />
                </>
              )}
            </div>
          )}
        </div>
        {playable && (
          <ExampleBelow
            shown={playable.level !== null}
            text={
              place.kind === "malaysia"
                ? `${placeLabel(place, lang, snapshot.stations, reading)}, ${word}, ${value} ${unit}`
                : fill(t("yourReading"), {
                    place: placeName(place, lang, snapshot.stations),
                    level: word,
                    value: value ?? "",
                    unit,
                  })
            }
          />
        )}
      </div>
      {live && value === null && (
        <div className="sky-action">
          <RefreshReadings className="sky-button" returnTo={title} />
        </div>
      )}
    </div>
  );
}

/**
 * What an example says in place of the lines above the scale. The room for the longest level is
 * kept at all times, without its words, so that nothing on the page moves.
 */
function ExampleAbove({ level, scale }: { level: LevelId | null; scale: string }) {
  const { t, lang } = usePreferences();
  const { categories, unit } = indexDefinition(scale);
  const size = (word: string) =>
    word.length > LONGEST_WORD ? "most" : word.length > LONG_WORD || undefined;
  const words = categories.map(({ id }) => levelWord(id as LevelId, scale, lang));
  const word = level && levelWord(level, scale, lang);
  return (
    <>
      <div className="reading-room" aria-hidden="true">
        <p className="reading-place" data-room={t("exampleTitle")} />
        <div>
          {words.map((each) => (
            <p key={each} className="reading-level" data-long={size(each)} data-room={each} />
          ))}
        </div>
        <p className="reading-value">
          <strong data-room="0" />
        </p>
      </div>
      {level && word && (
        <div className="reading-example">
          <p className="reading-place">{t("exampleTitle")}</p>
          <p className="reading-level" data-long={size(word)}>
            <LevelFace level={level} />
            <span>{word}</span>
          </p>
          <p className="reading-value">
            <strong>{levelRange(level, scale, lang)}</strong> {unit}
          </p>
        </div>
      )}
    </>
  );
}

/** The real reading, for as long as an example has its place. */
function ExampleBelow({ shown, text }: { shown: boolean; text: string }) {
  return shown ? (
    <p className="reading-origin reading-example">{text}</p>
  ) : (
    <p className="reading-origin reading-room" data-room={text} aria-hidden="true" />
  );
}

function regionHref(regionId: string) {
  return `/region/${REGIONS.find(({ id }) => id === regionId)?.slug}`;
}

function PlaceLinks({
  place,
  seeLink,
  stations,
}: {
  place: HomePlace;
  seeLink: boolean;
  stations: Station[];
}) {
  const { t, lang } = usePreferences();
  if (place.kind === "malaysia") return null;
  const guess = place.kind === "region" && place.how === "guess";
  const gone = place.kind === "station" && !stations.some(({ id }) => id === place.stationId);
  const see = seeLink && !gone;
  if (!guess && !see) return null;
  const href =
    place.kind === "station" ? `/station/${place.stationId}` : regionHref(place.regionId);
  return (
    <p className="reading-links">
      {guess && (
        <Link className="sky-link" href="/places" prefetch={false}>
          {t("changeGuess")}
        </Link>
      )}
      {see && (
        <Link className="sky-link" href={href} prefetch={false}>
          {fill(t("seePlace"), { place: placeName(place, lang, stations) })}
        </Link>
      )}
    </p>
  );
}

/**
 * Which station the number is from, out of how many, and when it was measured. Without a current
 * reading, it gives the last one.
 */
export function ReadingOrigin({
  place,
  reading: { station, observedAt, reportingCount: count, last },
  asOf,
}: {
  place: HomePlace;
  reading: PlaceReading;
  asOf: string;
}) {
  const { t, lang } = usePreferences();
  if (last)
    return (
      <p className="reading-origin">
        {fill(t("lastReading"), {
          value: last.value,
          time: readingTime(last.observedAt, asOf, lang),
          station: last.station.name,
        })}
      </p>
    );
  if (!station || !observedAt) return null;
  const sentence =
    place.kind === "station"
      ? t("measuredAt")
      : place.kind === "malaysia"
        ? t(count === 1 ? "onlyRegion" : "highestOfRegions")
        : t(count === 1 ? "onlyStation" : "highestOfStations");
  const time = readingTime(observedAt, asOf, lang);
  return <p className="reading-origin">{fill(sentence, { count, station: station.name, time })}</p>;
}
