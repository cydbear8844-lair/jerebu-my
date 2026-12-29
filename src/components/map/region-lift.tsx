"use client";

import { useEffect, useMemo, useState } from "react";
import type { FeatureCollection, Geometry } from "geojson";
import type { MapLayerTouchEvent } from "maplibre-gl";
import { useMap } from "@/components/ui/map";
import type { LevelId, Theme } from "@/lib/levels";
import { edgeColor, levelPaint, type MapMode } from "@/lib/map-colors";
import type { Strengths } from "@/lib/region-strength";
import { isReduced } from "@/lib/use-motion";

export type LiftShapes = FeatureCollection<
  Geometry,
  { regionId: string; level?: LevelId; show?: number }
>;

const SOURCE = "region-lift";
const EDGE = "region-lift-edge";
const TOP = "region-lift-top";
/** The stations of the region, which StationDots puts in a layer of their own. */
export const LIFTED_DOTS = "station-dots-lifted";
/** The outline of the region that is picked out. */
const OUTLINE = "geojson-line-casing";
/** What rises: the region, its outline and its stations. */
const RISING: Record<string, "fill-translate" | "line-translate" | "circle-translate"> = {
  [TOP]: "fill-translate",
  [OUTLINE]: "line-translate",
  "geojson-line-selected": "line-translate",
  [LIFTED_DOTS]: "circle-translate",
};
const REGIONS_FILL = "geojson-fill-regions";
const HEIGHT = 6;
const DURATION_MS = 140;
const NOTHING: LiftShapes = { type: "FeatureCollection", features: [] };
/** These lie in holes in the shape of Selangor, which would cover part of them if it rose alone. */
const ENCLAVES: Record<string, string[]> = { selangor: ["kuala-lumpur", "putrajaya"] };
/** The regions that rise together when one is lifted. */
export const risesWith = (regionId: string) => [regionId, ...(ENCLAVES[regionId] ?? [])];

/** Raises a region over a darker edge of its own colour. Only what is painted moves. */
export function RegionLift({
  features,
  regionId,
  strengths,
  theme,
  mode,
}: {
  features: LiftShapes;
  regionId: string | null;
  /** How strongly the enclaves are painted that rise with a region. */
  strengths: Strengths;
  theme: Theme;
  mode: MapMode;
}) {
  const { map, isLoaded, styleLoads } = useMap();
  // The region sinks back before it goes.
  const [shownId, setShownId] = useState(regionId);
  if (regionId && regionId !== shownId) setShownId(regionId);
  useEffect(() => {
    if (regionId || !shownId) return;
    const timer = setTimeout(() => setShownId(null), isReduced() ? 0 : DURATION_MS);
    return () => clearTimeout(timer);
  }, [regionId, shownId]);

  const shapes = useMemo<LiftShapes>(() => {
    const ids = shownId ? risesWith(shownId) : [];
    return {
      ...NOTHING,
      features: ids.flatMap((id) => {
        const shape = features.features.find(({ properties }) => properties.regionId === id);
        const show = id === shownId ? 1 : (strengths[id] ?? 1);
        return shape ? { ...shape, properties: { ...shape.properties, show } } : [];
      }),
    };
  }, [features, shownId, strengths]);

  useEffect(() => {
    if (!map || !isLoaded) return;
    map.addSource(SOURCE, { type: "geojson", data: NOTHING });
    for (const id of [EDGE, TOP])
      map.addLayer(
        { id, type: "fill", source: SOURCE },
        map.getLayer(OUTLINE) ? OUTLINE : undefined,
      );
    return () => {
      // The map is taken down before what lies on it, and its style with it.
      if (!map.style) return;
      for (const id of [TOP, EDGE]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    };
  }, [map, isLoaded]);
  useEffect(() => {
    if (!map?.style || !isLoaded) return;
    map.getSource<import("maplibre-gl").GeoJSONSource>(SOURCE)?.setData(shapes);
  }, [map, isLoaded, styleLoads, shapes]);
  useEffect(() => {
    if (!map?.style || !isLoaded || !map.getLayer(TOP)) return;
    const show = ["get", "show"];
    map.setPaintProperty(EDGE, "fill-color", levelPaint(theme, mode, show, edgeColor));
    map.setPaintProperty(TOP, "fill-color", levelPaint(theme, mode, show));
  }, [map, isLoaded, styleLoads, theme, mode]);
  useEffect(() => {
    if (!map?.style || !isLoaded) return;
    const move = (y: number, duration: number) => {
      if (!map.style) return;
      for (const [id, key] of Object.entries(RISING)) {
        if (!map.getLayer(id)) continue;
        map.setPaintProperty(id, `${key}-transition`, { duration, delay: 0 });
        map.setPaintProperty(id, key, [0, y]);
      }
    };
    const duration = isReduced() ? 0 : DURATION_MS;
    if (!regionId) return move(0, duration);
    if (!duration) return move(-HEIGHT, 0);
    // Also when it comes straight from another region, which was already up.
    move(0, 0);
    const frame = requestAnimationFrame(() => move(-HEIGHT, duration));
    return () => cancelAnimationFrame(frame);
  }, [map, isLoaded, styleLoads, regionId]);
  return null;
}

/** A finger cannot point without pressing, so its region rises while the finger is down. */
export function FingerLift({ onPoint }: { onPoint(regionId: string | null): void }) {
  const { map, isLoaded } = useMap();
  useEffect(() => {
    if (!map || !isLoaded) return;
    let lifted = false;
    const drop = () => {
      if (!lifted) return;
      lifted = false;
      onPoint(null);
    };
    const lift = ({ points, features }: MapLayerTouchEvent) => {
      drop();
      const id = features?.[0]?.properties.regionId as string | undefined;
      if (points.length > 1 || !id) return;
      lifted = true;
      onPoint(id);
    };
    const ends = ["touchend", "touchcancel", "dragstart", "zoomstart"] as const;
    map.on("touchstart", REGIONS_FILL, lift);
    for (const type of ends) map.on(type, drop);
    return () => {
      drop();
      map.off("touchstart", REGIONS_FILL, lift);
      for (const type of ends) map.off(type, drop);
    };
  }, [map, isLoaded, onPoint]);
  return null;
}
