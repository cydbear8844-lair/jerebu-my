"use client";

import { useEffect, useEffectEvent, useMemo, useRef, useState } from "react";
import type { FeatureCollection, Point } from "geojson";
import type { FilterSpecification, GeoJSONSource } from "maplibre-gl";
import { useMap } from "@/components/ui/map";
import type { Theme } from "@/lib/levels";
import { MAP_COLORS, MAP_INK } from "@/lib/map-colors";
import type { Station } from "@/lib/types";
import { useMotion } from "@/lib/use-motion";
import { LIFTED_DOTS, risesWith } from "./region-lift";

type Dots = FeatureCollection<Point, { id: string; regionId: string; current: boolean }>;
/** Which stations ring. It plays once for each key. */
export type Ring = { ids: Set<string>; key: string };

const SOURCE = "station-dots";
const RINGS = "station-rings";
const DOTS = "station-dots";
const TWICE = 2;
const ONE_RING_MS = 800;
export const RING_MS = TWICE * ONE_RING_MS;
const NOTHING: Dots = { type: "FeatureCollection", features: [] };

/** Smaller in the view of the whole country on a phone, where the peninsula is 60px wide. */
const byZoom = (far: number, near: number) =>
  ["interpolate", ["linear"], ["zoom"], 3.5, far, 5.5, near] as never;

/**
 * Every station as a dot: filled with a current reading, hollow without one. The dots take no
 * press, which goes to the region below them.
 */
export function StationDots({
  stations,
  fresh,
  ring,
  theme,
  hiddenIds,
  liftedId = null,
}: {
  stations: Station[];
  /** The stations with a current reading. */
  fresh: Set<string>;
  ring: Ring | null;
  theme: Theme;
  /** The regions that show no dots. */
  hiddenIds?: Set<string>;
  liftedId?: string | null;
}) {
  const { map, isLoaded, styleLoads } = useMap();
  const { still } = useMotion();
  // Kept while the region sinks back. At rest it makes no difference.
  const [raisedId, setRaisedId] = useState(liftedId);
  if (liftedId && liftedId !== raisedId) setRaisedId(liftedId);

  const points = useMemo<Dots>(
    () => ({
      ...NOTHING,
      features: stations
        .filter(({ regionId }) => !hiddenIds?.has(regionId))
        .map(({ id, regionId, coordinates }) => ({
          type: "Feature",
          properties: { id, regionId, current: fresh.has(id) },
          geometry: { type: "Point", coordinates },
        })),
    }),
    [stations, fresh, hiddenIds],
  );

  useEffect(() => {
    if (!map?.style || !isLoaded) return;
    map.addSource(SOURCE, { type: "geojson", data: NOTHING });
    map.addLayer({
      id: RINGS,
      type: "circle",
      source: SOURCE,
      paint: {
        "circle-opacity": 0,
        "circle-stroke-width": 1.5,
        "circle-stroke-opacity": 0,
        "circle-stroke-opacity-transition": { duration: 0 },
        "circle-radius-transition": { duration: 0 },
      },
    });
    for (const id of [DOTS, LIFTED_DOTS])
      map.addLayer({
        id,
        type: "circle",
        source: SOURCE,
        // Where two stations share a place, the one with a current reading lies on top.
        layout: { "circle-sort-key": ["case", ["get", "current"], 1, 0] },
        paint: { "circle-radius": byZoom(2, 3), "circle-stroke-width": byZoom(0.8, 1.2) },
      });
    return () => {
      // The map is taken down before what lies on it, and its style with it.
      if (!map.style) return;
      for (const id of [LIFTED_DOTS, DOTS, RINGS]) if (map.getLayer(id)) map.removeLayer(id);
      if (map.getSource(SOURCE)) map.removeSource(SOURCE);
    };
  }, [map, isLoaded]);
  useEffect(() => {
    if (!map?.style || !isLoaded) return;
    map.getSource<GeoJSONSource>(SOURCE)?.setData(points);
  }, [map, isLoaded, styleLoads, points]);
  useEffect(() => {
    if (!map?.style || !isLoaded || !map.getLayer(DOTS)) return;
    const ink = MAP_INK[theme];
    const { ground } = MAP_COLORS[theme];
    for (const id of [DOTS, LIFTED_DOTS]) {
      map.setPaintProperty(id, "circle-color", ["case", ["get", "current"], ink, ground]);
      map.setPaintProperty(id, "circle-stroke-color", ["case", ["get", "current"], ground, ink]);
    }
    map.setPaintProperty(RINGS, "circle-stroke-color", ink);
  }, [map, isLoaded, styleLoads, theme]);
  useEffect(() => {
    if (!map?.style || !isLoaded || !map.getLayer(DOTS)) return;
    const raised = ["in", ["get", "regionId"], ["literal", raisedId ? risesWith(raisedId) : []]];
    map.setFilter(LIFTED_DOTS, raised as FilterSpecification);
    map.setFilter(DOTS, ["!", raised] as FilterSpecification);
  }, [map, isLoaded, styleLoads, raisedId]);

  const played = useRef<string | null>(null);
  const ringKey = ring?.key ?? null;
  const ringIds = useEffectEvent(() => [...(ring?.ids ?? [])]);
  useEffect(() => {
    if (!map?.style || !isLoaded || !ringKey || ringKey === played.current) return;
    if (still) {
      played.current = ringKey;
      return;
    }
    const draw = (radius: number, opacity: number) => {
      if (!map.style || !map.getLayer(RINGS)) return;
      map.setPaintProperty(RINGS, "circle-radius", byZoom(radius * 0.6, radius));
      map.setPaintProperty(RINGS, "circle-stroke-opacity", opacity);
    };
    if (map.getLayer(RINGS))
      map.setFilter(RINGS, [
        "all",
        ["get", "current"],
        ["in", ["get", "id"], ["literal", ringIds()]],
      ]);
    let start: number | undefined;
    let frame = requestAnimationFrame(function step(now) {
      // The map draws its shapes a moment after it has started.
      if (start === undefined && map.style && map.isSourceLoaded(SOURCE)) {
        start = now;
        played.current = ringKey;
      }
      if (start !== undefined) {
        const elapsed = now - start;
        if (elapsed >= RING_MS) return draw(4, 0);
        const part = (elapsed % ONE_RING_MS) / ONE_RING_MS;
        draw(4 + 10 * (1 - (1 - part) ** 2), 1 - part);
      }
      frame = requestAnimationFrame(step);
    });
    return () => {
      cancelAnimationFrame(frame);
      draw(4, 0);
    };
  }, [map, isLoaded, ringKey, still]);
  return null;
}
