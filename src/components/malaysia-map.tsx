"use client";

import {
  useCallback,
  useEffect,
  useEffectEvent,
  useMemo,
  useRef,
  useState,
  type CSSProperties,
  type MouseEvent,
  type ReactNode,
} from "react";
import dynamic from "next/dynamic";
import { useRouter } from "next/navigation";
import type { FeatureCollection, Geometry } from "geojson";
import type { LngLatBoundsLike, PaddingOptions } from "maplibre-gl";
import { Maximize, Minus, Plus } from "lucide-react";
import { Map, MapGeoJSON, MapMarker, MarkerContent, useMap } from "./ui/map";
import { levelFor, type LevelId, type Theme } from "@/lib/levels";
import { levelPaint, MAP_COLORS } from "@/lib/map-colors";
import {
  CAMERA_KEY,
  entranceDelays,
  FLIGHT_MS,
  flightBounds,
  REGION_ARRIVES_MS,
  regionBounds,
} from "@/lib/map-opening";
import {
  hiddenBelow,
  nationalPadding,
  openPanel,
  panelRoom,
  PENINSULA,
  type MapPanelKind,
} from "@/lib/map-panel";
import { geometryBounds } from "@/lib/nearest-station";
import type { HomePlace } from "@/lib/place";
import { strengthsFor } from "@/lib/region-strength";
import { REGIONS } from "@/lib/regions";
import type { RegionSummary, Station } from "@/lib/types";
import { usePreferences } from "./preferences";
import { MapBoundary } from "./map-boundary";
import { MapOpening, RegionsDrawn, useMapOpening } from "./map/map-opening";
import { FingerLift, RegionLift } from "./map/region-lift";
import { RegionStrength } from "./map/region-strength";
import { StationDots, type Ring } from "./map/station-dots";
import { MapRegionLabels } from "./map-region-labels";
import { NearMeMapEffects, type NearMeController } from "./near-me";
import type { WindController } from "./wind/controls";
import "./malaysia-map.css";

const WindMapLayer = dynamic(() => import("./wind/map-layer").then((m) => m.WindMapLayer), {
  ssr: false,
});

type Properties = { regionId: string; name: string; level?: LevelId };
type Geography = FeatureCollection<Geometry, Properties>;
let geographyRequest: Promise<Geography> | undefined;

function getGeography() {
  geographyRequest ??= fetch("/data/malaysia-regions.geojson")
    .then(async (response) => {
      if (!response.ok) throw new Error("Boundary download failed");
      const json = (await response.json()) as Geography;
      if (json.type !== "FeatureCollection" || json.features.length !== 16)
        throw new Error("Invalid boundary dataset");
      return json;
    })
    .catch((error: unknown) => {
      geographyRequest = undefined;
      throw error;
    });
  return geographyRequest;
}

function boundsFor(geography: Geography, regionId?: string): LngLatBoundsLike {
  const positions: number[][] = [];
  function collect(value: unknown) {
    if (!Array.isArray(value)) return;
    if (typeof value[0] === "number" && typeof value[1] === "number")
      positions.push(value as number[]);
    else value.forEach(collect);
  }
  geography.features
    .filter((f) => !regionId || f.properties.regionId === regionId)
    .forEach((f) => {
      if ("coordinates" in f.geometry) collect(f.geometry.coordinates);
    });
  return [
    [Math.min(...positions.map((p) => p[0])), Math.min(...positions.map((p) => p[1]))],
    [Math.max(...positions.map((p) => p[0])), Math.max(...positions.map((p) => p[1]))],
  ];
}

function regionalPadding(container: HTMLElement): PaddingOptions {
  const { right, bottom } = panelRoom(container, openPanel());
  // Above a panel the tools are at the top of the map; beside one, or without, at the bottom.
  return bottom
    ? { top: 72, bottom: bottom + 48, left: 45, right: 70 }
    : { top: 64, bottom: 96, left: 45, right: right + 80 };
}

/** A small map has no panel or view buttons over it. */
const SMALL_MAP_PADDING: PaddingOptions = { top: 24, bottom: 24, left: 24, right: 24 };

/** Room around a place that has to be in sight, not only on a part of the map below the screen. */
function visiblePadding(container: HTMLElement, regionId?: string): PaddingOptions {
  const room = regionId ? regionalPadding(container) : nationalPadding(container);
  const covered = Math.max(panelRoom(container, openPanel()).bottom, hiddenBelow(container));
  return { ...room, bottom: Math.max(room.bottom ?? 0, covered + 48) };
}

function MapController({
  geography,
  regionId,
  small = false,
  onReady,
  location,
  panel,
  flyTo,
  onLand,
  onView,
}: {
  geography: Geography;
  regionId?: string;
  small?: boolean;
  onReady: () => void;
  location?: NearMeController;
  panel?: MapPanelKind;
  /** The region that the opening of the map is on its way to. */
  flyTo?: string | null;
  onLand: () => void;
  /** The visitor chose one of the views. */
  onView: () => void;
}) {
  const { map, isLoaded } = useMap();
  const { lang, t } = usePreferences();
  const previousRegion = useRef<string | undefined>(undefined);
  const mounted = useRef(false);
  const overviewCamera = useRef<{
    center: [number, number];
    zoom: number;
    padding: PaddingOptions;
  } | null>(null);
  /** The country or the open region is in view as the map put it there, and nobody has moved it. */
  const untouched = useRef(false);
  /** The width that was left free for a panel then. */
  const leftFree = useRef(0);
  const privateCamera = useRef(false);
  useEffect(() => {
    if (location?.state.position) privateCamera.current = true;
  }, [location?.state.position]);
  const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
  useEffect(() => {
    if (!map || !isLoaded) return;
    map.touchZoomRotate.disableRotation();
    map.keyboard.disableRotation();
    const container = map.getContainer();
    const shell = container.closest<HTMLElement>(".map-shell");
    if (regionId && !previousRegion.current && mounted.current)
      // Without one, closing the region fits the whole country, beside whatever is open by then.
      overviewCamera.current = untouched.current
        ? null
        : {
            center: map.getCenter().toArray() as [number, number],
            zoom: map.getZoom(),
            padding: map.getPadding(),
          };
    // The stage changes height between the overview and a region, before any resize event.
    map.resize();
    const fit = (duration = 0) => {
      map.stop();
      untouched.current = true;
      leftFree.current = panelRoom(container, openPanel()).right;
      shell?.setAttribute("data-camera-state", duration ? "moving" : "idle");
      map.fitBounds(boundsFor(geography, regionId), {
        padding: small
          ? SMALL_MAP_PADDING
          : regionId
            ? regionalPadding(container)
            : nationalPadding(container),
        duration,
        absolutePadding: true,
        bearing: 0,
        pitch: 0,
        maxZoom: regionId ? 10 : 6,
      });
    };
    const done = () => {
      shell?.setAttribute("data-camera-state", "idle");
      onReady();
    };
    // The visitor's own move, or one that a press on Near me or on a station has started.
    const beginning = (event: { originalEvent?: Event; forVisitor?: boolean }) => {
      if (event.originalEvent || event.forVisitor) untouched.current = false;
      shell?.setAttribute("data-camera-state", "moving");
    };
    map.on("movestart", beginning);
    map.on("moveend", done);
    if (!regionId && overviewCamera.current && mounted.current) {
      map.stop();
      untouched.current = false;
      shell?.setAttribute("data-camera-state", reducedMotion() ? "idle" : "moving");
      map.easeTo({
        ...overviewCamera.current,
        bearing: 0,
        pitch: 0,
        duration: reducedMotion() ? 0 : 650,
      });
    } else fit(mounted.current && !reducedMotion() ? 760 : 0);
    if (!regionId && !mounted.current) {
      try {
        const saved = sessionStorage.getItem(CAMERA_KEY);
        if (saved) {
          const camera = JSON.parse(saved);
          if (
            !camera.untouched &&
            Array.isArray(camera.center) &&
            camera.center.length === 2 &&
            camera.center.every(Number.isFinite) &&
            Number.isFinite(camera.zoom) &&
            Number.isFinite(camera.width) &&
            Number.isFinite(camera.height) &&
            Math.abs(camera.width - container.clientWidth) <
              Math.max(30, container.clientWidth * 0.1) &&
            Math.abs(camera.height - container.clientHeight) <
              Math.max(30, container.clientHeight * 0.1)
          ) {
            untouched.current = false;
            map.jumpTo({
              center: camera.center,
              zoom: camera.zoom,
              // The saved centre is relative to the padding that was in force.
              padding: ["top", "bottom", "left", "right"].every((side) =>
                Number.isFinite(camera.padding?.[side]),
              )
                ? camera.padding
                : map.getPadding(),
              bearing: 0,
              pitch: 0,
            });
          }
        }
      } catch {
        /* Camera restoration is optional when session storage is unavailable. */
      }
    }
    mounted.current = true;
    previousRegion.current = regionId;
    const ready = () => onReady();
    map.once("idle", ready);
    onReady();
    const safety = window.setTimeout(done, 1300);
    const remember = () => {
      if (regionId || privateCamera.current) return;
      try {
        sessionStorage.setItem(
          CAMERA_KEY,
          JSON.stringify({
            center: map.getCenter().toArray(),
            zoom: map.getZoom(),
            padding: map.getPadding(),
            untouched: untouched.current,
            width: container.clientWidth,
            height: container.clientHeight,
          }),
        );
      } catch {
        /* Storage is optional. */
      }
    };
    map.on("moveend", remember);
    let previousWidth = container.clientWidth;
    let previousHeight = container.clientHeight;
    const observer = new ResizeObserver(() => {
      if (!container.clientWidth || !container.clientHeight) return;
      map.resize();
      if (container.clientWidth !== previousWidth || container.clientHeight !== previousHeight) {
        const widthChanged = container.clientWidth !== previousWidth;
        previousWidth = container.clientWidth;
        previousHeight = container.clientHeight;
        if (!widthChanged) return;
        const room = small ? SMALL_MAP_PADDING : visiblePadding(container, regionId);
        if (regionId && overviewCamera.current) overviewCamera.current.padding = room;
        if (untouched.current) fit();
        // What was in the middle stays there, in the part of the map that is free now.
        else map.jumpTo({ padding: room });
      }
    });
    observer.observe(map.getContainer());
    return () => {
      window.clearTimeout(safety);
      map.off("moveend", done);
      map.off("movestart", beginning);
      map.off("idle", ready);
      map.off("moveend", remember);
      observer.disconnect();
    };
  }, [map, isLoaded, geography, regionId, small, onReady]);

  useEffect(() => {
    const region = REGIONS.find((r) => r.id === regionId);
    const name = region && (lang === "bm" ? region.nameBm : region.name);
    map
      ?.getContainer()
      .querySelector("canvas")
      ?.setAttribute("aria-label", name ? `${t("regionMap")}: ${name}` : t("interactiveMap"));
  }, [map, regionId, lang, t]);

  function frame(bounds: LngLatBoundsLike, whole = false, duration = 400) {
    if (!map) return;
    const container = map.getContainer();
    untouched.current = whole;
    leftFree.current = panelRoom(container, openPanel()).right;
    map.fitBounds(bounds, {
      padding: small
        ? SMALL_MAP_PADDING
        : regionId
          ? regionalPadding(container)
          : nationalPadding(container),
      duration: reducedMotion() ? 0 : duration,
      absolutePadding: true,
      bearing: 0,
      pitch: 0,
      maxZoom: regionId ? 10 : 9,
    });
  }
  function view(...to: Parameters<typeof frame>) {
    onView();
    frame(...to);
  }
  function zoom(direction: "zoomIn" | "zoomOut") {
    untouched.current = false;
    map?.[direction]({ duration: reducedMotion() ? 0 : 180 });
  }
  // The whole country goes beside a list that opens, and back when what it made way for is gone.
  const onPanel = useEffectEvent((before?: MapPanelKind) => {
    if (!map || !isLoaded || regionId || !untouched.current) return;
    // Near me has its own flight, and says that the map stays until then.
    if (panel === "near-me" && before !== "list") return;
    if (panelRoom(map.getContainer(), openPanel()).right !== leftFree.current)
      frame(boundsFor(geography), true);
  });
  const fly = useEffectEvent((id: string) => {
    const region = geography.features.find(({ properties }) => properties.regionId === id);
    if (region) frame(flightBounds(geometryBounds(region.geometry)), false, FLIGHT_MS);
  });
  useEffect(() => {
    if (!map || !flyTo) return;
    fly(flyTo);
    map.on("moveend", onLand);
    return () => {
      map.off("moveend", onLand);
      // The visitor touched the page on the way. A map that is taken down has no style.
      if (map.style) map.stop();
    };
  }, [map, flyTo, onLand]);
  const shownPanel = useRef(panel);
  useEffect(() => {
    onPanel(shownPanel.current);
    shownPanel.current = panel;
  }, [panel]);
  return (
    <>
      {!regionId && (
        <div className="map-views" role="group" aria-label={t("mapViews")}>
          <button onClick={() => view(boundsFor(geography), true)}>{t("allMalaysia")}</button>
          <button onClick={() => view(PENINSULA)}>{t("peninsula")}</button>
          <button
            onClick={() =>
              view([
                [109.4, 0.8],
                [119.4, 7.4],
              ])
            }
          >
            {t("borneo")}
          </button>
        </div>
      )}
      <div className="map-controls">
        <button onClick={() => zoom("zoomIn")} aria-label={t("zoomIn")}>
          <Plus size={18} />
        </button>
        <button onClick={() => zoom("zoomOut")} aria-label={t("zoomOut")}>
          <Minus size={18} />
        </button>
        <button onClick={() => view(boundsFor(geography, regionId), true)} aria-label={t("reset")}>
          <Maximize size={16} />
        </button>
      </div>
    </>
  );
}

/** The size of a station's mark. Two whose middles are closer than this lie over each other. */
const MARK = 44;

/**
 * The stations of the open region. A press where two marks share a place could mean either, so it
 * moves the map in until each has its own.
 */
function StationMarks({ stations, regionId }: { stations: Station[]; regionId?: string }) {
  const { map } = useMap();
  const router = useRouter();
  function press(event: MouseEvent, station: Station) {
    // The marks lie inside the map, which would also open the region below the press.
    event.stopPropagation();
    let pressed = station;
    // From the keyboard or a screen reader, detail is 0, and it is clear which one is meant.
    if (map && event.detail > 0) {
      const container = map.getContainer();
      const { left, top } = container.getBoundingClientRect();
      const marks = stations.map((item) => ({ item, at: map.project(item.coordinates) }));
      type Point = { x: number; y: number };
      const apart = (a: Point, b: Point) => Math.hypot(a.x - b.x, a.y - b.y);
      const finger = { x: event.clientX - left, y: event.clientY - top };
      const nearest = marks.reduce((a, b) => (apart(b.at, finger) < apart(a.at, finger) ? b : a));
      const together = marks.filter(({ at }) => apart(at, nearest.at) < MARK);
      if (together.length > 1 && map.getMaxZoom() - map.getZoom() > 0.01) {
        const gaps = together.flatMap((a, i) =>
          together.slice(i + 1).map((b) => apart(a.at, b.at)),
        );
        // The closest two end with room for one more between them, and all of them in sight.
        const closer = Math.min((2 * MARK) / Math.min(...gaps), 200 / Math.max(...gaps));
        const middle = (axis: 0 | 1) => {
          const all = together.map(({ item }) => item.coordinates[axis]);
          return (Math.min(...all) + Math.max(...all)) / 2;
        };
        map.easeTo(
          {
            center: [middle(0), middle(1)],
            zoom: Math.min(map.getMaxZoom(), map.getZoom() + Math.log2(closer)),
            padding: visiblePadding(container, regionId),
            duration: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? 0 : 400,
            bearing: 0,
            pitch: 0,
          },
          { forVisitor: true },
        );
        return;
      }
      pressed = nearest.item;
    }
    router.push(`/station/${pressed.id}`);
  }
  return stations.map((station) => (
    <MapMarker
      key={station.id}
      longitude={station.coordinates[0]}
      latitude={station.coordinates[1]}
    >
      <MarkerContent>
        <button
          className="station-marker"
          title={station.name}
          aria-label={station.name}
          onClick={(event) => press(event, station)}
        >
          <span />
        </button>
      </MarkerContent>
    </MapMarker>
  ));
}

const NO_STATIONS: Station[] = [];
/** How strongly each region is painted, which RegionStrength writes. */
const STRENGTH = ["coalesce", ["feature-state", "show"], 1];

export function MalaysiaMap({
  theme,
  indexScale = "MY_IPU",
  summaries,
  regionId,
  highlightedId,
  lit = null,
  card,
  stations = NO_STATIONS,
  dots,
  station,
  home,
  covered = false,
  fallback,
  onHover,
  onSelect,
  location,
  wind,
  panel,
  onReady: onMapReady,
  onDrawn,
}: {
  theme: Theme;
  indexScale?: string;
  summaries: RegionSummary[];
  regionId?: string;
  highlightedId?: string | null;
  /** The level whose regions stand out while the others fade. */
  lit?: LevelId | null;
  /** What the name of the region that is pointed at opens into. */
  card?: ReactNode;
  /** The stations of the open region, each with a mark to press. */
  stations?: Station[];
  /** All stations, for the views of the country, and which of them ring. */
  dots?: { stations: Station[]; fresh: Set<string>; ring: Ring | null };
  /**
   * Makes this the small map of one station, which is marked and not linked, on land without the
   * colours of the readings. The page around it scrolls past it, and gives the credit.
   */
  station?: Station;
  /** The place that Home shows first, where the first map of a visit goes. Without it, none does. */
  home?: HomePlace;
  /** Something lies over the map until the regions are drawn, and shows them itself. */
  covered?: boolean;
  /** Shown when the map cannot start. */
  fallback: ReactNode;
  onHover?: (regionId: string | null) => void;
  onSelect?: (regionId: string, byKeyboard: boolean) => void;
  location?: NearMeController;
  wind?: WindController;
  /** Which panel is open over the map. */
  panel?: MapPanelKind;
  /** The map has started, and can show what is laid over it. */
  onReady?: () => void;
  /** The regions can be seen, a moment later. */
  onDrawn?: () => void;
}) {
  const windMode = wind?.preferences.mode ?? "air";
  const small = Boolean(station);
  const [geography, setGeography] = useState<Geography | null>(null);
  const [error, setError] = useState(false);
  const shell = useRef<HTMLDivElement>(null);
  const { t, lang } = usePreferences();
  useEffect(() => {
    let active = true;
    getGeography()
      .then((data) => {
        if (active) setGeography(data);
      })
      .catch(() => {
        if (active) setError(true);
      });
    return () => {
      active = false;
    };
  }, []);
  const levels = useMemo<Geography | null>(
    () =>
      geography && {
        ...geography,
        features: geography.features.map((feature) => {
          const { regionId } = feature.properties;
          const value = summaries.find((item) => item.regionId === regionId)?.value ?? null;
          return {
            ...feature,
            properties: { ...feature.properties, level: levelFor(value, indexScale) },
          };
        }),
      },
    [geography, summaries, indexScale],
  );
  const near = location ? location.state.phase !== "idle" : false;
  const opening = useMapOpening({
    home,
    starting: geography !== null,
    covered,
    regionId,
    elsewhere: Boolean(highlightedId) || near,
  });
  const { step, playing, markedId } = opening;
  const beforeEntrance = step === "loading" || (step === "waiting" && opening.plan.entrance);
  const beforeDots = beforeEntrance || step === "entrance";
  const delays = useMemo(() => geography && entranceDelays(regionBounds(geography)), [geography]);
  const activeId = highlightedId ?? regionId ?? markedId ?? "";
  const levelOf = useMemo(
    () =>
      Object.fromEntries(
        (levels?.features ?? []).map(({ properties }) => [properties.regionId, properties.level!]),
      ),
    [levels],
  );
  const strengths = useMemo(
    () =>
      beforeEntrance
        ? Object.fromEntries(Object.keys(levelOf).map((id) => [id, 0]))
        : strengthsFor({
            levels: levelOf,
            lit,
            pointedId: highlightedId ?? null,
            openId: regionId,
          }),
    [levelOf, lit, highlightedId, regionId, beforeEntrance],
  );
  // The names of faded regions go too, except those of the regions that the visitor is looking at.
  const hiddenIds = useMemo(
    () =>
      new Set(
        lit
          ? Object.keys(levelOf).filter(
              (id) => levelOf[id] !== lit && ![regionId, highlightedId, markedId].includes(id),
            )
          : [],
      ),
    [levelOf, lit, highlightedId, regionId, markedId],
  );
  const selected = useMemo<Geography | null>(
    () =>
      geography && {
        ...geography,
        features: geography.features.filter((f) => f.properties.regionId === activeId),
      },
    [geography, activeId],
  );
  // The theme changes only the paint, so the map, its view and its shapes stay as they are.
  const colors = MAP_COLORS[theme];
  const paint = useMemo(
    () => ({
      fill: {
        "fill-color": small ? colors.stationLand : levelPaint(theme, windMode, STRENGTH),
        "fill-opacity": 1,
        "fill-color-transition": { duration: 0 },
      },
      outline: {
        "line-color": small ? colors.stationOutline : colors.outline,
        "line-width": 0.9,
        "line-color-transition": { duration: 0 },
      },
      // The ground colour on both sides of the line keeps it clear of a fill that is close to it.
      casing: {
        "line-color": colors.ground,
        "line-width": 6,
        "line-color-transition": { duration: 0 },
      },
      selected: {
        "line-color": colors.selected,
        "line-width": 3,
        "line-color-transition": { duration: 0 },
      },
    }),
    [small, colors, theme, windMode],
  );
  const onReady = useCallback(() => {
    shell.current?.setAttribute("data-map-loaded", "true");
    onMapReady?.();
  }, [onMapReady]);
  return (
    <div
      className="map-shell"
      data-testid="map-shell"
      data-opening={step === "loading" ? undefined : playing ? "playing" : "done"}
      ref={shell}
      style={{ "--map-ground": colors.ground } as CSSProperties}
    >
      {error ? (
        fallback
      ) : !geography || !levels || !selected ? (
        <div className="map-loading" role="status">
          {t("loadingMap")}
        </div>
      ) : (
        <MapBoundary fallback={fallback}>
          <Map
            // The map takes its own words only when it starts.
            key={station && lang}
            cooperativeGestures={small}
            locale={{
              "CooperativeGesturesHandler.WindowsHelpText": t("mapScrollHint"),
              "CooperativeGesturesHandler.MacHelpText": t("mapScrollHintMac"),
              "CooperativeGesturesHandler.MobileHelpText": t("mapTouchHint"),
            }}
            blank
            theme={theme}
            center={[109, 4]}
            zoom={4}
            minZoom={2.5}
            maxZoom={13}
            dragRotate={false}
            pitchWithRotate={false}
            touchPitch={false}
            maxPitch={0}
            attributionControl={false}
            scrollZoom
          >
            <MapController
              geography={geography}
              regionId={regionId}
              small={small}
              onReady={onReady}
              location={location}
              panel={panel}
              flyTo={step === "flight" ? opening.plan.flyTo : null}
              onLand={opening.land}
              onView={opening.unmark}
            />
            {location && <NearMeMapEffects controller={location} />}
            <MapGeoJSON<Properties>
              id="regions"
              data={levels}
              promoteId="regionId"
              // A pointer that rests on the map picks nothing out while the map moves below it.
              interactive={Boolean(onSelect) && !wind?.inspecting && !playing}
              fillPaint={paint.fill}
              linePaint={paint.outline}
              onHover={(event) => onHover?.(event?.feature.properties.regionId ?? null)}
              onClick={(event) => {
                if (!wind?.inspecting) onSelect?.(event.feature.properties.regionId, false);
              }}
            />
            {!small && (
              <>
                <RegionStrength
                  target={strengths}
                  durationMs={step === "entrance" ? REGION_ARRIVES_MS : undefined}
                  delays={(step === "entrance" && delays) || undefined}
                />
                <RegionLift
                  features={levels}
                  regionId={regionId ? null : (highlightedId ?? null)}
                  strengths={strengths}
                  theme={theme}
                  mode={windMode}
                />
              </>
            )}
            {onHover && !wind?.inspecting && <FingerLift onPoint={onHover} />}
            <MapGeoJSON id="casing" data={selected} fillPaint={false} linePaint={paint.casing} />
            <MapGeoJSON
              id="selected"
              data={selected}
              fillPaint={false}
              linePaint={paint.selected}
            />
            {dots && (
              <StationDots
                {...dots}
                // The Wind view has no words for them below the map.
                stations={
                  regionId || windMode === "wind" || beforeDots ? NO_STATIONS : dots.stations
                }
                ring={dots.ring ?? (step === "ring" ? { ids: dots.fresh, key: "opened" } : null)}
                theme={theme}
                hiddenIds={hiddenIds}
                liftedId={highlightedId}
              />
            )}
            {wind && windMode !== "air" && <WindMapLayer wind={wind} theme={theme} />}
            {/* On a small map the region's name would lie over the station. */}
            {!station && (
              <MapRegionLabels
                activeId={activeId}
                regionId={regionId}
                summaries={summaries}
                geography={geography}
                indexScale={indexScale}
                onHover={playing ? undefined : onHover}
                onSelect={wind?.inspecting ? undefined : onSelect}
                showValues={windMode !== "wind"}
                hiddenIds={hiddenIds}
                card={card}
                marked={markedId ? { regionId: markedId, guess: opening.guess } : undefined}
                arriving={beforeEntrance ? "waiting" : beforeDots ? "coming" : undefined}
                delays={delays ?? undefined}
              />
            )}
            {station && (
              <MapMarker longitude={station.coordinates[0]} latitude={station.coordinates[1]}>
                <MarkerContent>
                  <span className="station-marker" role="img" aria-label={station.name}>
                    <span />
                  </span>
                </MarkerContent>
              </MapMarker>
            )}
            <StationMarks stations={stations} regionId={regionId} />
            {playing && <MapOpening opening={opening} />}
            {covered && onDrawn && <RegionsDrawn onDrawn={onDrawn} />}
            {!regionId && (
              <>
                <MapMarker longitude={107.1} latitude={4.4}>
                  <MarkerContent>
                    <span className="sea-label">{t("southChinaSea")}</span>
                  </MarkerContent>
                </MapMarker>
                <MapMarker longitude={111.5} latitude={0.75}>
                  <MarkerContent>
                    <span className="geographic-label">BORNEO</span>
                  </MarkerContent>
                </MapMarker>
                <MapMarker longitude={99.5} latitude={2.75}>
                  <MarkerContent>
                    <span className="sea-label strait">{t("straitOfMalacca")}</span>
                  </MarkerContent>
                </MapMarker>
              </>
            )}
          </Map>
        </MapBoundary>
      )}
      {/* The links are in the footer of every page. */}
      {!station && <p className="map-credit">{t("mapCredit")}</p>}
    </div>
  );
}
