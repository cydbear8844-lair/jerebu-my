"use client";

import { useEffect, useRef, type ReactNode } from "react";
import { MotionButton } from "@/components/motion-button";
import { Landscape } from "@/components/sky/landscape";
import { PageSettled } from "@/components/tiles/use-arrival";
import type { LevelId } from "@/lib/levels";
import type { Example } from "@/lib/use-example";
import { useFitsWindow } from "@/lib/use-fits-window";
import "./place-layout.css";

/**
 * A reading on its sky, and the tiles below it or beside it. The first child is the text on the
 * sky, in a PlaceSwiper or a `place-still` element. `below` is one more tile, which is as wide as
 * both columns where there are two.
 */
export function PlaceLayout({
  level,
  example,
  tiles,
  below,
  children,
}: {
  /** The level of the reading. */
  level: LevelId;
  example: Example;
  tiles: ReactNode;
  below?: ReactNode;
  children: ReactNode;
}) {
  const { fits, watch } = useFitsWindow();
  const settled = useRef(false);
  useEffect(() => {
    settled.current = true;
    return () => {
      settled.current = false;
    };
  }, []);
  return (
    <main id="main" className="place-page">
      <div className="place-layout">
        <div ref={watch} className="sky-stage sky-stage-peek" data-fits={fits}>
          <Landscape level={example.level ?? level} alive onAway={example.end} />
          {children}
          {/* Without a level nothing in the sky moves. */}
          {level !== "none" && <MotionButton className="sky-motion" />}
        </div>
        <div className="place-tiles">
          <PageSettled value={settled}>{tiles}</PageSettled>
        </div>
      </div>
      {/* Outside the layout, because the sky stays in view for as long as that lasts. */}
      {below && <div className="place-below">{below}</div>}
    </main>
  );
}
