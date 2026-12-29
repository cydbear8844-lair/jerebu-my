"use client";

import { useEffect, useRef } from "react";
import { useMap } from "@/components/ui/map";
import { strengthsAt, type Strengths } from "@/lib/region-strength";
import { isReduced } from "@/lib/use-motion";

const SOURCE = "geojson-source-regions";

/**
 * Paints each region as strongly as `target` says, by way of the state that MapLibre keeps for it.
 * MapLibre has no transition for such a value, so the way there is written frame by frame.
 */
export function RegionStrength({
  target,
  durationMs = 140,
  delays,
}: {
  target: Strengths;
  durationMs?: number;
  /** How long each region waits before it starts. */
  delays?: Record<string, number>;
}) {
  const { map, isLoaded, styleLoads } = useMap();
  const shown = useRef<Strengths>({});
  useEffect(() => {
    if (!map || !isLoaded) return;
    const from = shown.current;
    const write = (strengths: Strengths) => {
      shown.current = strengths;
      // Without a WebGL context there is no style. All is written again once it is back.
      if (!map.style || !map.getSource(SOURCE)) return;
      for (const [id, show] of Object.entries(strengths))
        map.setFeatureState({ source: SOURCE, id }, { show });
    };
    const duration = isReduced() ? 0 : durationMs;
    const same = Object.entries(target).every(([id, show]) => (from[id] ?? show) === show);
    if (!duration || same) return write(target);
    const lasts = duration + Math.max(0, ...Object.values(delays ?? {}));
    write(strengthsAt(from, target, 0, duration, delays));
    const start = performance.now();
    let frame = requestAnimationFrame(function step(now) {
      const elapsed = now - start;
      write(strengthsAt(from, target, elapsed, duration, delays));
      if (elapsed < lasts) frame = requestAnimationFrame(step);
    });
    return () => cancelAnimationFrame(frame);
    // A style that was loaded again has lost what was written.
  }, [map, isLoaded, styleLoads, target, durationMs, delays]);
  return null;
}
