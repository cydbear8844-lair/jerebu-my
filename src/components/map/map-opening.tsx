"use client";

import type { Map } from "maplibre-gl";
import { useCallback, useEffect, useEffectEvent, useState } from "react";
import { useMap } from "@/components/ui/map";
import {
  ENTRANCE_MS,
  NO_OPENING,
  openingPlan,
  openingSeen,
  rememberOpening,
  viewKept,
} from "@/lib/map-opening";
import type { HomePlace } from "@/lib/place";
import { useMotion } from "@/lib/use-motion";
import { RING_MS } from "./station-dots";

type Step = "loading" | "waiting" | "entrance" | "ring" | "flight" | "done";
export type Opening = ReturnType<typeof useMapOpening>;

const TOUCHES = ["pointerdown", "wheel", "keydown", "touchstart"];

/**
 * The opening of the map on this visit, step by step. The first touch anywhere on the page ends it,
 * and does what it would have done without it.
 */
export function useMapOpening({
  home,
  starting,
  covered = false,
  regionId,
  elsewhere = false,
}: {
  /** Without it the map has no opening. */
  home?: HomePlace;
  /** The map has all it needs, and is about to start. */
  starting: boolean;
  /** The drawing from Home lies over the map, with the regions in colour. */
  covered?: boolean;
  regionId?: string;
  /** The visitor is looking at another region or place. */
  elsewhere?: boolean;
}) {
  const { still } = useMotion();
  const [step, go] = useState<Step>(home ? "loading" : "done");
  const [plan, setPlan] = useState(NO_OPENING);
  const [markedId, setMarkedId] = useState<string | null>(null);
  if (step === "loading" && home && starting) {
    const planned = openingPlan({
      seen: openingSeen(),
      still,
      regionInAddress: Boolean(regionId),
      cameraKept: viewKept(),
      fromTile: covered,
      home,
    });
    setPlan(planned);
    go(planned.ring ? "waiting" : "done");
  }
  const playing = step !== "done";
  if (playing && still) go("done");
  if (markedId && (elsewhere || regionId)) setMarkedId(null);

  // Any map that opens counts, also one without an opening.
  const opens = Boolean(home) && starting;
  useEffect(() => {
    if (opens) rememberOpening();
  }, [opens]);
  useEffect(() => {
    if (!playing) return;
    const stop = () => go("done");
    // Before anything on the page can keep the touch for itself.
    const options = { capture: true, passive: true };
    for (const type of TOUCHES) document.addEventListener(type, stop, options);
    return () => {
      for (const type of TOUCHES) document.removeEventListener(type, stop, options);
    };
  }, [playing]);

  const { flyTo } = plan;
  return {
    step,
    plan,
    playing,
    covered,
    /** The visitor's region, from the end of the flight until they look elsewhere. */
    markedId,
    guess: home?.kind === "region" && home.how === "guess",
    go,
    land: useCallback(() => {
      go("done");
      setMarkedId(flyTo);
    }, [flyTo]),
    unmark: useCallback(() => setMarkedId(null), []),
  };
}

/** The regions are drawn a moment after the map has started. */
function whenDrawn(map: Map, then: () => void) {
  let frame = requestAnimationFrame(function look() {
    if (map.style && map.isSourceLoaded("geojson-source-regions")) return then();
    frame = requestAnimationFrame(look);
  });
  return () => cancelAnimationFrame(frame);
}

/** Says when the map shows its regions. */
export function RegionsDrawn({ onDrawn }: { onDrawn(): void }) {
  const { map, isLoaded } = useMap();
  useEffect(() => {
    if (!map || !isLoaded) return;
    const stop = whenDrawn(map, () => {
      map.once("render", onDrawn);
      map.triggerRepaint();
    });
    return () => {
      stop();
      map.off("render", onDrawn);
    };
  }, [map, isLoaded, onDrawn]);
  return null;
}

/** Moves the opening on. The flight ends when the map arrives, see MapController. */
export function MapOpening({ opening: { step, plan, covered, go } }: { opening: Opening }) {
  const { map, isLoaded } = useMap();
  const next = useEffectEvent(() => {
    if (step === "waiting") go(plan.entrance ? "entrance" : "ring");
    if (step === "entrance") go("ring");
    if (step === "ring") go(plan.flyTo ? "flight" : "done");
  });
  useEffect(() => {
    if (!map || !isLoaded || covered) return;
    if (step === "waiting") return whenDrawn(map, () => next());
    const lasts = { entrance: ENTRANCE_MS, ring: RING_MS }[step as string];
    if (!lasts) return;
    const timer = setTimeout(() => next(), lasts);
    return () => clearTimeout(timer);
  }, [map, isLoaded, covered, step]);
  return null;
}
