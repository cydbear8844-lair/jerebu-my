"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { useMap } from "../ui/map";
import { WindRenderer, type WindRenderOptions } from "./renderer";
import type { WindController } from "./controls";
import { usePreferences } from "../preferences";
import type { Theme } from "@/lib/levels";
import { WIND_INK_STRENGTH } from "@/lib/map-colors";
import type { MapMouseEvent } from "maplibre-gl";

export function WindMapLayer({ wind, theme }: { wind: WindController; theme: Theme }) {
  const { map, isLoaded } = useMap();
  const renderer = useRef<WindRenderer | null>(null);
  const [error, setError] = useState("");
  const { lang } = usePreferences();
  const { preferences: p } = wind;
  const { inspecting, setPoint } = wind;
  const ink = p.mode === "combined";
  const options = useMemo<WindRenderOptions>(
    () => ({
      paused: wind.still,
      quality: p.quality,
      theme,
      ink,
      // Weaker than this, the ink would not stand out from the colours of the levels.
      opacity: ink ? WIND_INK_STRENGTH : p.opacity,
      shading: !ink && p.shading,
    }),
    [wind.still, p.quality, theme, ink, p.opacity, p.shading],
  );
  const initial = useRef(options);
  useEffect(() => {
    if (!map || !isLoaded) return;
    let errorFrame = 0;
    try {
      renderer.current = new WindRenderer(map, initial.current);
    } catch (reason) {
      errorFrame = requestAnimationFrame(() =>
        setError(reason instanceof Error ? reason.message : "Wind renderer unavailable."),
      );
    }
    return () => {
      cancelAnimationFrame(errorFrame);
      renderer.current?.destroy();
      renderer.current = null;
    };
  }, [map, isLoaded]);
  useEffect(() => {
    renderer.current?.setField(wind.field);
  }, [wind.field, isLoaded]);
  useEffect(() => {
    renderer.current?.configure(options);
  }, [options, isLoaded]);
  useEffect(() => {
    if (!map || !inspecting) return;
    const inspect = (event: MapMouseEvent) =>
      setPoint({ lng: event.lngLat.lng, lat: event.lngLat.lat });
    map.on("click", inspect);
    return () => {
      map.off("click", inspect);
    };
  }, [map, inspecting, setPoint]);
  // Always there, because what a new one already says may not be read out.
  return (
    <div role="status">
      {error && wind.chosen && (
        <p className="wind-renderer-error">
          {lang === "bm"
            ? "Animasi angin tidak tersedia. Gunakan Periksa angin untuk nilai angka."
            : error}
        </p>
      )}
    </div>
  );
}
