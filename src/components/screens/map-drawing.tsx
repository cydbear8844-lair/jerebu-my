import { useCallback, useEffect, useState, ViewTransition } from "react";
import { usePreferences } from "@/components/preferences";
import { StillMap } from "@/components/still-map";
import { cameFromTile } from "@/lib/from-tile";
import type { Theme } from "@/lib/levels";
import { MAP_COLORS } from "@/lib/map-colors";
import type { Snapshot } from "@/lib/types";
import "./map-drawing.css";

type Step = "growing" | "grown" | "leaving" | "gone";
/** The same times are in still-map.css and map-drawing.css. */
const LASTS: Partial<Record<Step, { ms: number; next: Step }>> = {
  growing: { ms: 400, next: "grown" },
  leaving: { ms: 180, next: "gone" },
};

/** The drawing that grew out of its tile on Home. It covers the map until the regions are drawn. */
export function useMapDrawing() {
  const [step, go] = useState<Step>(() => (cameFromTile() ? "growing" : "gone"));
  const [drawn, setDrawn] = useState(false);
  if (step === "grown" && drawn) go("leaving");
  useEffect(() => {
    const now = LASTS[step];
    if (!now) return;
    const timer = setTimeout(() => go(now.next), now.ms);
    return () => clearTimeout(timer);
  }, [step]);
  return {
    step,
    covers: step === "growing" || step === "grown",
    onDrawn: useCallback(() => setDrawn(true), []),
  };
}

export function MapDrawing({
  step,
  snapshot,
  theme,
}: {
  step: Step;
  snapshot: Snapshot;
  theme: Theme;
}) {
  const { t } = usePreferences();
  if (step === "gone") return null;
  return (
    // The map below it has the same message, for screen readers.
    <div
      className="map-drawing"
      data-testid="map-drawing"
      data-leaving={step === "leaving" || undefined}
      style={{ background: MAP_COLORS[theme].ground }}
      aria-hidden="true"
    >
      <p>{t("loadingMap")}</p>
      <ViewTransition name="malaysia-map" share="map-grow" default="none">
        <StillMap snapshot={snapshot} />
      </ViewTransition>
    </div>
  );
}
