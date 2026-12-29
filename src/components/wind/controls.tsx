"use client";

import { useEffect, useRef, useState, useSyncExternalStore, type RefObject } from "react";
import { Settings2, X } from "lucide-react";
import { MotionButton } from "../motion-button";
import { usePreferences } from "../preferences";
import { useWindStart } from "../shell/app-shell";
import { ServerMessage } from "../server-message";
import { useWindField, type WindPreferences } from "@/lib/use-wind";
import { WIND_KEY } from "@/lib/storage-keys";
import { useMotion } from "@/lib/use-motion";
import { useTheme } from "@/lib/use-theme";
import { describeWind, sampleWind, type WindPosition, WIND_COLOR_STOPS } from "@/lib/wind";
import { formatMYT } from "@/lib/domain";
import "./wind.css";

function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("jerebu-wind-preferences", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("jerebu-wind-preferences", callback);
  };
}
function stored() {
  try {
    return localStorage.getItem(WIND_KEY) ?? "";
  } catch {
    return "";
  }
}
const patterns = [
  "varied",
  "north",
  "east",
  "southwest",
  "gradient",
  "rotation",
  "calm",
  "holes",
] as const;
/** `ready` says that there is a map to show the wind on. Nothing is asked for without one. */
export function useWind(at: string, demo: boolean, busy: boolean, ready: boolean) {
  const raw = useSyncExternalStore(subscribe, stored, () => "");
  const starts = useWindStart();
  const defaults: WindPreferences = {
    mode: starts ? "combined" : "air",
    source: demo ? "demo" : "open-meteo",
    pattern: "varied",
    opacity: 0.8,
    shading: false,
    quality: "balanced",
  };
  let preferences = defaults;
  try {
    const p = JSON.parse(raw);
    if (
      ["air", "wind", "combined"].includes(p.mode) &&
      ["demo", "open-meteo"].includes(p.source) &&
      patterns.includes(p.pattern) &&
      typeof p.shading === "boolean" &&
      typeof p.opacity === "number" &&
      p.opacity >= 0.1 &&
      p.opacity <= 1 &&
      ["low", "balanced", "high"].includes(p.quality)
    )
      preferences = p;
  } catch {
    /* Display preferences may be absent or malformed. */
  }
  const [temporary, setTemporary] = useState<WindPreferences | null>(null);
  preferences = temporary ?? preferences;
  const chosen = preferences !== defaults;
  // Simulated wind has no place beside live readings, also if a demo page on this address chose it.
  if (!demo) preferences = { ...preferences, source: "open-meteo" };
  const update = (patch: Partial<WindPreferences>) => {
    const next = { ...preferences, ...patch };
    try {
      localStorage.setItem(WIND_KEY, JSON.stringify(next));
      setTemporary(null);
    } catch {
      setTemporary(next);
    }
    window.dispatchEvent(new Event("jerebu-wind-preferences"));
  };
  const weather = useWindField(at, ready ? preferences : { ...preferences, mode: "air" });
  const pending = busy || !ready;
  const [inspecting, setInspecting] = useState(false);
  const [point, setPoint] = useState<WindPosition | null>(null);
  const { still } = useMotion();
  return {
    ...weather,
    field: pending ? null : weather.field,
    preferences,
    /** The visitor picked this layer. If not, it started by itself. */
    chosen,
    demo,
    update,
    inspecting,
    setInspecting,
    point,
    setPoint,
    still,
    pending,
    at,
  };
}
export type WindController = ReturnType<typeof useWind>;

/** The choice of layer, on the map. The other wind controls join it once wind is shown. */
export function WindTools({ wind }: { wind: WindController }) {
  const { lang } = usePreferences();
  const bm = lang === "bm";
  const { preferences: p } = wind;
  const enabled = p.mode !== "air";
  // Over the levels the wind is one ink at one strength, which leaves nothing to set there.
  const colored = p.mode === "wind";
  const settings = useRef<HTMLDetailsElement>(null);
  useEffect(() => {
    const outside = (event: PointerEvent) => {
      const panel = settings.current;
      if (panel?.open && !panel.contains(event.target as Node)) panel.open = false;
    };
    const escape = (event: KeyboardEvent) => {
      const panel = settings.current;
      if (event.key !== "Escape" || !panel?.open) return;
      // Closes only the settings, and not what is open on the map as well.
      event.preventDefault();
      if (panel.contains(document.activeElement)) panel.querySelector("summary")?.focus();
      panel.open = false;
    };
    document.addEventListener("pointerdown", outside, true);
    document.addEventListener("keydown", escape);
    return () => {
      document.removeEventListener("pointerdown", outside, true);
      document.removeEventListener("keydown", escape);
    };
  }, []);
  const settingsLabel = bm ? "Tetapan angin" : "Wind settings";
  return (
    <>
      {enabled && <WindNote wind={wind} settings={settings} />}
      <div className="wind-tools" data-wind-mode={p.mode}>
        <select
          className="map-button"
          aria-label={bm ? "Lapisan peta" : "Map layers"}
          value={p.mode}
          onChange={(e) => {
            wind.update({ mode: e.target.value as WindPreferences["mode"] });
            wind.setInspecting(false);
          }}
        >
          <option value="air">{bm ? "Kualiti udara" : "Air quality"}</option>
          <option value="wind">{bm ? "Angin" : "Wind"}</option>
          <option value="combined">{bm ? "Kualiti udara + angin" : "Air quality + wind"}</option>
        </select>
        {enabled && (
          <>
            <MotionButton className="map-button" />
            <details className="wind-settings" ref={settings}>
              <summary className="map-button" title={settingsLabel}>
                <span className="press">
                  <Settings2 aria-hidden="true" />
                  <span className="sr-only">{settingsLabel}</span>
                </span>
              </summary>
              <div className="wind-settings-panel">
                <button
                  type="button"
                  className="map-button"
                  aria-pressed={wind.inspecting}
                  onClick={() => {
                    wind.setInspecting(!wind.inspecting);
                    settings.current!.open = false;
                    settings.current!.querySelector("summary")?.focus();
                  }}
                >
                  <span className="press">{bm ? "Periksa angin" : "Inspect wind"}</span>
                </button>
                {wind.demo && (
                  <label>
                    {bm ? "Sumber angin" : "Wind source"}
                    <select
                      aria-label={bm ? "Sumber angin" : "Wind source"}
                      value={p.source}
                      onChange={(e) =>
                        wind.update({ source: e.target.value as WindPreferences["source"] })
                      }
                    >
                      <option value="demo">
                        {bm ? "Angin demo sintetik" : "Synthetic demo wind"}
                      </option>
                      <option value="open-meteo">Open-Meteo · ECMWF</option>
                    </select>
                  </label>
                )}
                {p.source === "demo" && (
                  <label>
                    {bm ? "Medan demo" : "Demo field"}
                    <select
                      aria-label={bm ? "Medan demo" : "Demo field"}
                      value={p.pattern}
                      onChange={(e) =>
                        wind.update({ pattern: e.target.value as WindPreferences["pattern"] })
                      }
                    >
                      {patterns.map((pattern) => (
                        <option key={pattern} value={pattern}>
                          {
                            {
                              varied: bm ? "Berubah mengikut masa" : "Time-varying",
                              north: bm ? "DARI utara" : "FROM north",
                              east: bm ? "DARI timur" : "FROM east",
                              southwest: bm ? "DARI barat daya" : "FROM southwest",
                              gradient: bm ? "Kecerunan kelajuan" : "Speed gradient",
                              rotation: bm ? "Putaran sintetik" : "Synthetic rotation",
                              calm: bm ? "Tenang" : "Calm",
                              holes: bm ? "Jurang data" : "Missing-data holes",
                            }[pattern]
                          }
                        </option>
                      ))}
                    </select>
                  </label>
                )}
                {colored && (
                  <label>
                    {bm ? "Kelegapan jejak" : "Trail opacity"}
                    <input
                      aria-label={bm ? "Kelegapan jejak" : "Trail opacity"}
                      type="range"
                      min="0.1"
                      max="1"
                      step="0.05"
                      value={p.opacity}
                      onChange={(e) => wind.update({ opacity: Number(e.target.value) })}
                    />
                  </label>
                )}
                <label>
                  {bm ? "Ketumpatan paparan" : "Rendering density"}
                  <select
                    aria-label={bm ? "Ketumpatan paparan" : "Rendering density"}
                    value={p.quality}
                    onChange={(e) =>
                      wind.update({ quality: e.target.value as WindPreferences["quality"] })
                    }
                  >
                    <option value="low">{bm ? "Rendah" : "Low"} · 240</option>
                    <option value="balanced">{bm ? "Seimbang" : "Balanced"} · 700</option>
                    <option value="high">{bm ? "Tinggi" : "High"} · 1400</option>
                  </select>
                </label>
                {colored && (
                  <label className="wind-shading">
                    <input
                      type="checkbox"
                      checked={p.shading}
                      onChange={(e) => wind.update({ shading: e.target.checked })}
                    />
                    {bm ? "Lorekan kelajuan angin" : "Wind-speed shading"}
                  </label>
                )}
                <p>
                  {colored
                    ? bm
                      ? "Ketumpatan dan kelegapan ialah tetapan paparan, bukan nilai cuaca."
                      : "Density and opacity control rendering, not weather values."
                    : bm
                      ? "Ketumpatan ialah tetapan paparan, bukan nilai cuaca."
                      : "Density controls rendering, not weather values."}
                </p>
              </div>
            </details>
          </>
        )}
      </div>
    </>
  );
}

/** On the map: that the wind is on its way or missing, or the wind where the map was pressed. */
function WindNote({
  wind,
  settings,
}: {
  wind: WindController;
  settings: RefObject<HTMLDetailsElement | null>;
}) {
  const { lang, t } = usePreferences();
  const bm = lang === "bm";
  const { field, point } = wind;
  const inspecting = field && wind.inspecting;
  const vector = field && point && sampleWind(field, point.lng, point.lat);
  const reading = vector && describeWind(vector);
  return (
    <>
      {!field && wind.chosen && (
        // The line below the map says the same with the reason, and is the one that is announced.
        <p className="map-note" aria-hidden="true">
          {t(wind.error ? "windUnavailable" : "windLoading")}
        </p>
      )}
      {/* Always there, because what a new one already says may not be read out. */}
      <div className={inspecting ? "map-note wind-sample" : "wind-sample-idle"}>
        <div role="status" data-testid="wind-sample">
          {inspecting &&
            (!point ? (
              <p>
                {bm ? "Tekan peta untuk melihat angin di situ." : "Press the map to see its wind."}
              </p>
            ) : (
              <>
                <p>
                  <strong>
                    {reading
                      ? `${reading.speedKmh.toFixed(1)} ${bm ? "km/j" : "km/h"} · ${reading.directionFromDegrees === null ? (bm ? "Tenang" : "Calm") : `${bm ? "DARI" : "FROM"} ${reading.compass} ${reading.directionFromDegrees.toFixed(0)}°`}`
                      : bm
                        ? "Tiada data angin di sini"
                        : "No wind data here"}
                  </strong>
                </p>
                <p>
                  {point.lat.toFixed(2)}° N, {point.lng.toFixed(2)}° E ·{" "}
                  {field.source === "demo"
                    ? bm
                      ? "Sampel sintetik"
                      : "Synthetic sample"
                    : bm
                      ? "Anggaran model berinterpolasi"
                      : "Interpolated model estimate"}{" "}
                  · {field.heightM} m · {formatMYT(field.validAt, lang)} MYT
                </p>
              </>
            ))}
        </div>
        {inspecting && (
          <button
            type="button"
            className="map-close"
            aria-label={bm ? "Henti periksa angin" : "Stop inspecting wind"}
            onClick={() => {
              wind.setInspecting(false);
              settings.current?.querySelector("summary")?.focus();
            }}
          >
            <span className="press">
              <X aria-hidden="true" />
            </span>
          </button>
        )}
      </div>
    </>
  );
}

/** Below the map: which wind this is, its colours and its source. */
export function WindDetails({ wind }: { wind: WindController }) {
  const { lang, t } = usePreferences();
  const { theme } = useTheme();
  const bm = lang === "bm";
  const { field } = wind;
  const model = field && <ServerMessage message={field.model} />;
  const stops = WIND_COLOR_STOPS[theme];
  const fastest = stops[stops.length - 1][0];
  const ramp = stops.map(([speed, color]) => `${color} ${(speed / fastest) * 100}%`).join(", ");
  return (
    <>
      <div
        className="wind-status"
        role="status"
        data-testid="wind-status"
        data-wind-valid-at={field?.validAt ?? ""}
      >
        {wind.loading || wind.pending ? (
          bm ? (
            "Memuatkan angin untuk masa dipilih…"
          ) : (
            "Loading wind for selected time…"
          )
        ) : wind.error ? (
          <span>
            {!wind.error.startsWith("Wind unavailable for this time") &&
              (bm ? "Angin tidak tersedia untuk masa ini: " : "Wind unavailable for this time: ")}
            <ServerMessage message={wind.error} />
          </span>
        ) : (
          field && (
            <>
              <strong>
                {field.source === "demo"
                  ? bm
                    ? "ANGIN DEMO SINTETIK"
                    : "SYNTHETIC DEMO WIND"
                  : bm
                    ? "Angin model pada 10 m"
                    : "Modelled wind at 10 m"}
              </strong>
              <span>
                {formatMYT(field.validAt, lang)} MYT ·{" "}
                {field.kind === "historical-forecast"
                  ? bm
                    ? "Ramalan berarkib"
                    : "Archived forecast"
                  : model}
              </span>
              <span>
                {wind.still
                  ? bm
                    ? "Anak panah pegun menunjukkan arah angin"
                    : "Still arrows show where the wind blows"
                  : bm
                    ? "Animasi dibesarkan untuk kejelasan (6000×)"
                    : "Animation exaggerated for visibility (6000×)"}
              </span>
            </>
          )
        )}
      </div>
      {field && wind.preferences.mode === "combined" && <p>{t("windLinesNote")}</p>}
      {field && wind.preferences.mode === "wind" && (
        <div
          className="wind-legend"
          role="group"
          aria-label={bm ? "Kelajuan angin · km/j" : "Wind speed · km/h"}
        >
          <strong>{bm ? "Kelajuan angin · km/j" : "Wind speed · km/h"}</strong>
          <div>
            <div
              className="wind-color-ramp"
              style={{ background: `linear-gradient(to right, ${ramp})` }}
            />
            <ol>
              {stops.map(([speed]) => (
                <li key={speed} style={{ left: `${(speed / fastest) * 100}%` }}>
                  {speed === fastest ? `${speed}+` : speed}
                </li>
              ))}
            </ol>
          </div>
        </div>
      )}
      {field && (
        <p className="wind-resolution">
          {field.heightM} m · <ServerMessage message={field.resolution} />
        </p>
      )}
      {field && (
        <p className="wind-attribution">
          {field.attribution.map((a, i) => (
            <span key={a.url}>
              {i > 0 && " · "}
              <a
                href={a.url}
                target={a.url.startsWith("https:") ? "_blank" : undefined}
                rel="noreferrer"
              >
                <ServerMessage message={a.name} />
              </a>
            </span>
          ))}
        </p>
      )}
      {field && (
        <details className="wind-provenance">
          <summary>{bm ? "Sumber & resolusi angin" : "Wind source & resolution"}</summary>
          <p>
            {model} · {field.heightM} m · <ServerMessage message={field.resolution} />
          </p>
          <p>
            {bm ? "Diperoleh" : "Retrieved"}: {formatMYT(field.fetchedAt, lang)} MYT.{" "}
            {bm
              ? "Interpolasi tidak memberikan ketepatan peringkat jalan."
              : "Interpolation does not establish street-level accuracy."}
          </p>
        </details>
      )}
    </>
  );
}
