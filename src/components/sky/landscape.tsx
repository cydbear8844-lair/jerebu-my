"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import type { LevelId } from "@/lib/levels";
import "./sky.css";

// Phones show the middle third of this drawing, wide screens all of it.
const FAR =
  "M0 150C70 120 130 105 200 140C270 100 350 96 410 150C450 140 500 165 540 184C592 138 638 122 693 156C735 112 795 89 849 141C901 117 969 112 1060 169C1120 120 1190 108 1250 146C1310 104 1400 92 1460 140C1510 122 1560 124 1600 140V320H0Z";
const MID =
  "M0 226C60 200 130 196 190 214V186H212V212H230V170H246V212H262V194H286V216C340 196 400 194 450 212C480 204 515 214 540 232C597 200 649 195 699 219V187H717V216H730V169H745V213H761V195H782V219C834 190 914 187 969 211C1003 198 1034 200 1060 213C1110 190 1180 190 1230 212C1290 188 1370 186 1430 208C1490 192 1550 194 1600 210V320H0Z";
const NEAR =
  "M0 278C100 246 190 250 280 270C370 246 460 252 540 281C631 245 722 252 800 273C891 245 982 250 1060 276C1160 246 1260 250 1340 272C1430 250 1520 252 1600 270V320H0Z";

function Picture({
  level,
  arriving,
  onShown,
}: {
  level: LevelId;
  arriving: boolean;
  /** Nothing below the picture can be seen any more. */
  onShown(): void;
}) {
  const element = useRef<HTMLDivElement>(null);
  const shown = useRef(onShown);
  useEffect(() => {
    shown.current = onShown;
  });
  useEffect(() => {
    if (!arriving) return;
    // Asked and not awaited as an event, because the first fade can end before React starts.
    const fade = element.current?.getAnimations?.()[0];
    if (!fade) return shown.current();
    let gone = false;
    const end = () => {
      if (!gone) shown.current();
    };
    fade.finished.then(end, end);
    return () => {
      gone = true;
    };
  }, [arriving]);
  return (
    <div
      ref={element}
      className="sky-picture"
      data-level={level}
      data-arriving={arriving || undefined}
    >
      <span className="sky-disc" data-testid="sky-disc" />
      <svg className="sky-land" viewBox="0 0 1600 320" preserveAspectRatio="xMidYMax slice">
        <path className="sky-far" data-testid="sky-far" d={FAR} />
        <path className="sky-mid" data-testid="sky-mid" d={MID} />
        <path className="sky-near" data-testid="sky-near" d={NEAR} />
      </svg>
      <span className="sky-haze sky-haze-high" data-testid="sky-haze" />
      <span className="sky-haze sky-haze-low" data-testid="sky-haze" />
    </div>
  );
}

/** Whether the element that gets `watch` as its ref is out of the window. */
function useAway() {
  const [away, setAway] = useState(false);
  const watch = useCallback((element: Element | null) => {
    if (!element || typeof IntersectionObserver === "undefined") return;
    const observer = new IntersectionObserver((looks) =>
      setAway(!looks[looks.length - 1].isIntersecting),
    );
    observer.observe(element);
    return () => observer.disconnect();
  }, []);
  return { away, watch };
}

/**
 * Shows the level, not what can be seen outside. A new level fades in over the sky that was there
 * before. With `alive` the haze wanders and the sun sinks, which needs a MotionButton beside it.
 */
export function Landscape({
  level,
  alive = false,
  onAway,
}: {
  level: LevelId;
  alive?: boolean;
  /** Called each time the sky goes out of view. */
  onAway?(): void;
}) {
  // The last one is the sky of now. All others lie below it.
  const [pictures, setPictures] = useState<{ id: number; level: LevelId }[]>([
    { id: 0, level: "none" },
  ]);
  const top = pictures[pictures.length - 1];
  if (top.level !== level) setPictures([...pictures, { id: top.id + 1, level }]);
  const { away, watch } = useAway();
  useEffect(() => {
    if (away) onAway?.();
  }, [away, onAway]);
  return (
    <div
      ref={watch}
      className="sky-scene"
      data-testid="landscape"
      data-level={level}
      data-alive={alive || undefined}
      data-away={away || undefined}
      aria-hidden="true"
    >
      {pictures.map((picture, index) => (
        <Picture
          key={picture.id}
          level={picture.level}
          arriving={index > 0}
          onShown={() => setPictures((all) => all.filter(({ id }) => id >= picture.id))}
        />
      ))}
    </div>
  );
}
