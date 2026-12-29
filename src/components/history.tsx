"use client";

import { ChartLine } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useEffect, useId, useState } from "react";
import { DEMO_START } from "@/lib/demo-time";
import { formatMYT, indexDefinition } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import { levelFor, levelWord } from "@/lib/levels";
import type { HistoryPoint, Station } from "@/lib/types";
import { usePreferences } from "./preferences";
import { ServerMessage } from "./server-message";
import { Tile } from "./tiles/tile";
import "./history.css";

/** The chart library is large, and only the demo has a history. */
const HistoryChart = dynamic(
  () => import("./history-chart").then((module) => module.HistoryChart),
  { ssr: false },
);

const SCALE = "MY_IPU";
const HOUR_MS = 3_600_000;
const HOURS = { "24h": 24, "7d": 168, "30d": 720 };
type Preset = keyof typeof HOURS;
/** In Malay "h" stands for days. */
const MALAY: Record<Preset, string> = { "24h": "24j", "7d": "7h", "30d": "30h" };

type HistoryResponse = {
  points: HistoryPoint[];
  sourceId: string;
  indexScale: string;
  start: string;
  end: string;
};

/** For live readings, which are not kept: says so in place of a history. */
export function CurrentObservationsNote() {
  const { t } = usePreferences();
  return (
    <p>
      {t("currentOnly")}{" "}
      <Link className="tile-link" href="/about#history" prefetch={false}>
        <span className="press">{t("historyCoverage")}</span>
      </Link>
    </p>
  );
}

/** The time in Malaysia, the way a date and time field takes it. */
function localInput(time: string) {
  return new Date(Date.parse(time) + 8 * HOUR_MS).toISOString().slice(0, 16);
}
function fromLocalInput(value: string) {
  return Date.parse(`${value}:00+08:00`);
}

/** The demo's simulated hourly readings of one station, up to the time the page shows. */
export function History({
  stations,
  initialStationId,
  asOf,
}: {
  stations: Station[];
  initialStationId: string | undefined;
  asOf: string;
}) {
  const { t, lang } = usePreferences();
  const id = useId();
  const [chosenId, setChosenId] = useState<string | null>(null);
  const [preset, setPreset] = useState<Preset | null>("24h");
  const [custom, setCustom] = useState({ start: asOf, end: asOf });
  const [fields, setFields] = useState({ from: "", to: "" });
  const [outOfOrder, setOutOfOrder] = useState(false);
  const [asTable, setAsTable] = useState(false);
  const [attempt, setAttempt] = useState(0);
  const [result, setResult] = useState<{
    query: string;
    history?: HistoryResponse;
    error?: string;
  } | null>(null);

  // The stations, and the one the page is about, can change with the time shown.
  const wantedId = chosenId ?? initialStationId;
  const station = stations.find((item) => item.id === wantedId) ?? stations[0];
  // Never later than the time shown, also after the demo's clock has been moved back.
  const last = Date.parse(asOf);
  const endMs = preset ? last : Math.min(Date.parse(custom.end), last);
  const startMs = Math.max(
    Date.parse(DEMO_START),
    preset ? endMs - HOURS[preset] * HOUR_MS : Math.min(Date.parse(custom.start), endMs),
  );
  const start = new Date(startMs).toISOString();
  const end = new Date(endMs).toISOString();
  const query = station && String(new URLSearchParams({ stationId: station.id, start, end }));
  const wanted = `${query} ${attempt}`;

  useEffect(() => {
    if (!query) return;
    const controller = new AbortController();
    const finish = (outcome: { history?: HistoryResponse; error?: string }) => {
      if (!controller.signal.aborted) setResult({ query: wanted, ...outcome });
    };
    fetch(`/api/history?${query}`, { signal: controller.signal, cache: "no-store" })
      .then(async (response) => {
        const payload = await response.json();
        if (!response.ok)
          throw new Error(
            typeof payload.error === "string" ? payload.error : "History unavailable",
          );
        finish({ history: payload as HistoryResponse });
      })
      .catch((reason: unknown) =>
        finish({ error: reason instanceof Error ? reason.message : "History request failed" }),
      );
    return () => controller.abort();
  }, [query, wanted]);

  if (!station) return null;
  const answer = result?.query === wanted ? result : null;
  const points = (answer?.history?.points ?? []).filter(({ observedAt }) => {
    const at = Date.parse(observedAt);
    return at >= startMs && at <= endMs;
  });
  const values = points.flatMap(({ value, observedAt }) =>
    value === null ? [] : [{ value, observedAt }],
  );
  const peak = [...values].sort((a, b) => b.value - a.value)[0];
  const available = fill(t("hoursAvailable"), { count: values.length, total: points.length });

  function chooseCustom() {
    setFields({ from: localInput(start), to: localInput(end) });
    setCustom({ start, end });
    setPreset(null);
  }
  function applyCustom() {
    const from = fromLocalInput(fields.from);
    const to = fromLocalInput(fields.to);
    const ordered = from < to;
    setOutOfOrder(!ordered);
    if (ordered)
      setCustom({ start: new Date(from).toISOString(), end: new Date(to).toISOString() });
  }

  return (
    <Tile kind="history" title={t("historyTitle")} icon={ChartLine}>
      <div className="history-tools">
        {stations.length > 1 && (
          <div className="tile-select">
            <label htmlFor={`${id}-station`}>{t("selectedStation")}</label>
            <select
              id={`${id}-station`}
              value={station.id}
              onChange={(event) => setChosenId(event.target.value)}
            >
              {stations.map((item) => (
                <option key={item.id} value={item.id}>
                  {item.name}
                </option>
              ))}
            </select>
          </div>
        )}
        <div className="history-buttons" role="group" aria-label={t("history")}>
          {(Object.keys(HOURS) as Preset[]).map((item) => (
            <button
              key={item}
              type="button"
              className="tile-button"
              aria-pressed={preset === item}
              onClick={() => {
                setPreset(item);
                setOutOfOrder(false);
              }}
            >
              <span className="press">{lang === "bm" ? MALAY[item] : item}</span>
            </button>
          ))}
          <button
            type="button"
            className="tile-button"
            aria-pressed={preset === null}
            onClick={chooseCustom}
          >
            <span className="press">{t("custom")}</span>
          </button>
        </div>
      </div>
      {preset === null && (
        <form
          className="history-custom"
          onSubmit={(event) => {
            event.preventDefault();
            applyCustom();
          }}
        >
          {(["from", "to"] as const).map((field) => (
            <div key={field}>
              <label htmlFor={`${id}-${field}`}>{t(field)}</label>
              <input
                id={`${id}-${field}`}
                type="datetime-local"
                required
                value={fields[field]}
                onChange={(event) => setFields({ ...fields, [field]: event.target.value })}
              />
            </div>
          ))}
          <button type="submit" className="tile-button">
            <span className="press">{t("apply")}</span>
          </button>
          <p role="alert">
            {outOfOrder && (
              <ServerMessage message="Start must be before end. Enter valid Malaysian times." />
            )}
          </p>
        </form>
      )}
      <p className="history-period">
        <strong>{station.name}</strong>
        {": "}
        {fill(t("timeRange"), { start: formatMYT(start, lang), end: formatMYT(end, lang) })}
      </p>
      <div className="history-plot">
        <p role="status">{!answer && t("loading")}</p>
        {answer?.error !== undefined && (
          <>
            <p role="alert">
              <ServerMessage message={answer.error} />
            </p>
            <button
              type="button"
              className="tile-button"
              onClick={() => setAttempt((count) => count + 1)}
            >
              <span className="press">{t("retry")}</span>
            </button>
          </>
        )}
        {answer?.history &&
          (values.length === 0 ? (
            <p>{t("historyUnavailable")}</p>
          ) : asTable ? (
            <HistoryTable points={points} station={station} />
          ) : (
            <HistoryChart
              points={points}
              scale={SCALE}
              clock={endMs - startMs <= 24 * HOUR_MS}
              label={`${station.name}. ${t("simulated")}. ${available} ${t("gaps")}`}
            />
          ))}
      </div>
      {peak && (
        <p>
          {t("periodPeak")}: <strong>{peak.value}</strong> {indexDefinition(SCALE).unit},{" "}
          {formatMYT(peak.observedAt, lang)}
        </p>
      )}
      <button
        type="button"
        className="tile-button history-view"
        aria-pressed={asTable}
        onClick={() => setAsTable(!asTable)}
      >
        <span className="press">{t("dataTable")}</span>
      </button>
      <div className="tile-note">
        {answer?.history && <p>{available}</p>}
        <p>
          {t("simulated")}. {t("gaps")} {t("allTimes")}
        </p>
        <p>{t("historyTimeBasis")}</p>
        <p>{t("demoClock")}</p>
      </div>
    </Tile>
  );
}

function HistoryTable({ points, station }: { points: HistoryPoint[]; station: Station }) {
  const { t, lang } = usePreferences();
  const caption = `${t("simulated")}: ${station.name}`;
  return (
    // Can hold 720 rows, so it scrolls inside the tile and takes the focus for the arrow keys.
    <div className="history-table" role="region" aria-label={caption} tabIndex={0}>
      <table>
        <caption className="sr-only">{caption}</caption>
        <thead>
          <tr>
            <th scope="col">{t("time")} (MYT)</th>
            <th scope="col">{indexDefinition(SCALE).unit}</th>
            <th scope="col">{t("category")}</th>
          </tr>
        </thead>
        <tbody>
          {points.map(({ observedAt, value }) => {
            const level = levelFor(value, SCALE);
            return (
              <tr key={observedAt} data-level={level}>
                <td>{formatMYT(observedAt, lang)}</td>
                <td>{value ?? t("noData")}</td>
                <td>
                  <span className="history-level">
                    <span className="tile-swatch" aria-hidden="true" />
                    {levelWord(level, SCALE, lang)}
                  </span>
                </td>
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
