"use client";

import { List } from "lucide-react";
import dynamic from "next/dynamic";
import { useCallback, useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import { MapBoundary } from "@/components/map-boundary";
import type { Ring } from "@/components/map/station-dots";
import { NearMeButton, NearMeCard } from "@/components/near-me";
import { PlaybackTimeline } from "@/components/playback-timeline";
import { usePreferences } from "@/components/preferences";
import { useSnapshotView } from "@/components/snapshot-gate";
import { useWind, WindDetails, WindTools } from "@/components/wind/controls";
import { formatMYT, observationStatus } from "@/lib/domain";
import type { LevelId } from "@/lib/levels";
import { freshStations, newlyRead } from "@/lib/new-readings";
import { levelCounts, regionReadings } from "@/lib/region-readings";
import { REGIONS } from "@/lib/regions";
import type { Region } from "@/lib/types";
import { useHomePlace } from "@/lib/use-home-place";
import { useMapRegion } from "@/lib/use-map-region";
import { useNearMe } from "@/lib/use-near-me";
import { useTheme } from "@/lib/use-theme";
import { MapLegend, MapSource } from "./map-below";
import { MapDrawing, useMapDrawing } from "./map-drawing";
import { MapKey } from "./map-key";
import { MapList } from "./map-list";
import { RegionPanel, type PanelFocus } from "./map-panel";
import { PeekCard } from "./peek-card";
import { ReadingsUnavailable } from "./readings-unavailable";
import "./map-screen.css";

const MalaysiaMap = dynamic(
  () => import("@/components/malaysia-map").then((module) => module.MalaysiaMap),
  { ssr: false, loading: MapLoading },
);

function MapLoading() {
  const { t } = usePreferences();
  return (
    <p className="map-loading" role="status">
      {t("loadingMap")}
    </p>
  );
}

/** Stands in for a map that cannot start, and tells the page, which then shows its list instead. */
function MapFailed({ onFailed }: { onFailed(): void }) {
  useEffect(onFailed, [onFailed]);
  return null;
}

export function MapScreen() {
  const { t } = usePreferences();
  const { snapshot } = useSnapshotView();
  return snapshot.status === "available" ? <MapPage /> : <ReadingsUnavailable place={t("map")} />;
}

function MapPage() {
  const { t, lang } = usePreferences();
  const { theme } = useTheme();
  const { snapshot, retrievedAt, playback } = useSnapshotView();
  const demo = snapshot.mode === "demo";
  // Live readings age every minute, which is no reason to ask for the wind again.
  const at = demo ? snapshot.asOf : retrievedAt;
  const [ready, setReady] = useState(false);
  const [failed, setFailed] = useState(false);
  const wind = useWind(at, demo, playback.busy, ready && !failed);
  const { region, open, close } = useMapRegion();
  const location = useNearMe(snapshot);
  const home = useHomePlace(snapshot);
  const drawing = useMapDrawing();
  const mode = failed ? "air" : wind.preferences.mode;
  const [hovered, setHovered] = useState<string | null>(null);
  const [listed, setListed] = useState(false);
  const counts = levelCounts(regionReadings(snapshot), snapshot.indexScale);
  const keyed = !failed && mode !== "wind";
  // A level goes when no region has it any more, and with it what the visitor chose there.
  const [held, setHeld] = useState<LevelId | null>(null);
  const [pointed, setPointed] = useState<LevelId | null>(null);
  const gone = (level: LevelId | null) =>
    level !== null && (!keyed || !counts.some((item) => item.level === level));
  if (gone(held)) setHeld(null);
  if (gone(pointed)) setPointed(null);
  const fresh = useMemo(() => freshStations(snapshot), [snapshot]);
  const [seen, setSeen] = useState(snapshot);
  const [news, setNews] = useState<Ring | null>(null);
  if (seen !== snapshot) {
    setSeen(snapshot);
    // Another hour of the demo is not news.
    const ids = demo ? new Set<string>() : newlyRead(seen, snapshot);
    if (ids.size) setNews({ ids, key: snapshot.asOf });
  }
  const [shownId, setShownId] = useState(region?.id);
  if (shownId !== region?.id) {
    setShownId(region?.id);
    // The list gives way to the region chosen, in the same step.
    if (region) setListed(false);
  }
  const listButton = useRef<HTMLButtonElement>(null);
  const opener = useRef<HTMLElement | null>(null);
  const takeRef = useRef(false);
  const giveBack = useCallback(() => {
    const from = opener.current;
    const usable =
      from?.isConnected &&
      from !== document.body &&
      (from.checkVisibility?.({ visibilityProperty: true }) ?? true);
    return usable ? from : listButton.current;
  }, []);
  const focus: PanelFocus = { takeRef, giveBack };

  const cancelPlayback = playback.cancelPending;
  const cancelLocation = location.cancel;
  // Also runs on the way to another page, where the time holds but does not play on.
  useEffect(() => cancelPlayback, [region?.id, cancelPlayback]);
  useEffect(() => cancelLocation, [region?.id, at, cancelLocation]);
  const { nearest } = location.state;
  const outdated = nearest && observationStatus(nearest.observation, snapshot.asOf) !== "fresh";
  useEffect(() => {
    if (outdated) cancelLocation();
  }, [outdated, cancelLocation]);

  function select(next: Region, takeFocus: boolean) {
    opener.current = document.activeElement as HTMLElement | null;
    setHovered(null);
    cancelLocation();
    if (next.id !== region?.id) {
      takeRef.current = takeFocus;
      open(next);
    } else if (listed) {
      takeRef.current = takeFocus;
      setListed(false);
    }
  }

  const onKeyDown = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    // The card of a region goes with any Escape, also while the pointer stays there.
    setHovered(null);
    // The browser clears a search field that has text.
    if (event.target instanceof HTMLInputElement && event.target.value) return;
    if (listed) setListed(false);
    else if (region) close();
    else {
      setHeld(null);
      setPointed(null);
    }
  });
  useEffect(() => {
    const listener = (event: KeyboardEvent) => onKeyDown(event);
    document.addEventListener("keydown", listener);
    return () => document.removeEventListener("keydown", listener);
  }, []);

  const onReady = useCallback(() => setReady(true), []);
  const onFailed = useCallback(() => setFailed(true), []);
  const noMap = <MapFailed onFailed={onFailed} />;
  const regionPanel = region && (
    <RegionPanel region={region} snapshot={snapshot} focus={focus} onClose={close} />
  );
  const allRegions = (
    <MapList
      snapshot={snapshot}
      selected={region?.id}
      focus={focus}
      onSelect={(next) => select(next, true)}
      onHover={setHovered}
      onClose={failed ? undefined : () => setListed(false)}
    />
  );
  const nearMe = !region && (
    <NearMeButton
      controller={location}
      onBeforeLocate={() => {
        cancelPlayback();
        setListed(false);
      }}
    />
  );
  const near = location.state.phase !== "idle";
  // With wind alone no level shows, and an open region has its panel.
  const peeked = !region && mode !== "wind" && REGIONS.find(({ id }) => id === hovered);
  const panel = listed ? "list" : region ? "region" : near ? "near-me" : undefined;

  return (
    <main id="main" className="map-page" data-snapshot-at={snapshot.asOf}>
      <div className="map-head">
        <h1 tabIndex={-1}>{t("map")}</h1>
        {demo && (
          <>
            <p className="map-demo">{t("demoLabel")}</p>
            <p data-testid="map-time">{formatMYT(snapshot.asOf, lang)} MYT</p>
          </>
        )}
        {keyed && (
          <MapKey
            counts={counts}
            scale={snapshot.indexScale}
            mode={mode}
            held={held}
            onPoint={setPointed}
            onHold={setHeld}
          />
        )}
      </div>
      {/* Always there, because what a new one already says may not be read out. */}
      <div role="status" data-testid="map-status">
        {failed && <p className="map-failure">{t("mapFailure")}</p>}
      </div>
      {failed ? (
        <div className="map-without">
          {nearMe}
          <NearMeCard controller={location} />
          {regionPanel}
          {allRegions}
        </div>
      ) : (
        <div className="map-stage" data-testid="map-stage" data-panel={panel}>
          <MapBoundary fallback={noMap}>
            <MalaysiaMap
              theme={theme}
              indexScale={snapshot.indexScale}
              summaries={snapshot.summaries}
              regionId={region?.id}
              highlightedId={region?.id ?? hovered}
              lit={pointed ?? held}
              card={peeked && <PeekCard region={peeked} snapshot={snapshot} />}
              stations={snapshot.stations.filter(({ regionId }) => regionId === region?.id)}
              dots={{ stations: snapshot.stations, fresh, ring: news }}
              home={home}
              covered={drawing.covers}
              fallback={noMap}
              location={location}
              wind={wind}
              panel={panel}
              onReady={onReady}
              onDrawn={drawing.onDrawn}
              onHover={setHovered}
              onSelect={(id, byKeyboard) => {
                const next = REGIONS.find((item) => item.id === id);
                if (next) select(next, byKeyboard);
              }}
            />
          </MapBoundary>
          <MapDrawing step={drawing.step} snapshot={snapshot} theme={theme} />
          <div className="map-tools">
            <WindTools wind={wind} />
            <div className="map-find">
              <button
                ref={listButton}
                type="button"
                className="map-button"
                aria-expanded={listed}
                onClick={() => {
                  takeRef.current = !listed;
                  opener.current = null;
                  setListed(!listed);
                }}
              >
                <span className="press">
                  <List aria-hidden="true" />
                  {t("list")}
                </span>
              </button>
              {nearMe}
            </div>
          </div>
          {listed ? allRegions : (regionPanel ?? <NearMeCard controller={location} />)}
        </div>
      )}
      <div className="map-below">
        {mode === "wind" ? (
          <p className="map-card">{t("windLegendNote")}</p>
        ) : (
          <MapLegend snapshot={snapshot} mode={mode} />
        )}
        {mode !== "air" && (
          <section className="map-card map-wind" aria-labelledby="map-wind-title">
            <h2 id="map-wind-title">{t("wind")}</h2>
            <WindDetails wind={wind} />
          </section>
        )}
        {demo ? <PlaybackTimeline playback={playback} /> : <MapSource />}
      </div>
    </main>
  );
}
