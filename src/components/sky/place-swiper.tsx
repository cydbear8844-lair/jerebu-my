"use client";

import { ChevronLeft, ChevronRight } from "lucide-react";
import {
  useLayoutEffect,
  useRef,
  useState,
  type MouseEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { usePreferences } from "@/components/preferences";
import { useSnapshotView } from "@/components/snapshot-gate";
import { indexDefinition } from "@/lib/domain";
import { levelWord } from "@/lib/levels";
import { placeKey, readingFor, useStoredPlace, type HomePlace } from "@/lib/place";
import { placeLabel, placeName } from "./place-label";
import "./place-swiper.css";

const SWIPE_PX = 60;
/** Less movement than this is still a tap. */
const TAP_PX = 10;
/** Phones use a drag from the edge of the screen for Back. */
const EDGE_PX = 24;

/** The children show the place at `index`. Looking around stores nothing. */
export function PlaceSwiper({
  places,
  index,
  onChange,
  children,
}: {
  places: HomePlace[];
  index: number;
  onChange(index: number): void;
  children: ReactNode;
}) {
  const content = useRef<HTMLDivElement>(null);
  const direction = useRef(0);
  const go = (next: number) => {
    if (next === index || !places[next]) return;
    direction.current = Math.sign(next - index);
    onChange(next);
  };
  const drag = useDrag((step) => go(index + step));
  // By place, because leaving one that is only kept while viewed can leave the index as it was.
  const key = placeKey(places[index]);
  useLayoutEffect(() => {
    const from = direction.current;
    direction.current = 0;
    if (from) slideIn(content.current, from);
  }, [key]);
  return (
    <div className="place-swiper" {...drag}>
      <div ref={content} className="sky-copy">
        {children}
      </div>
      {places.length > 1 && <Controls places={places} index={index} go={go} />}
      <Announcement place={places[index]} />
    </div>
  );
}

/** Moves what is there instead of replacing it, so that nothing inside loses the focus. */
function slideIn(element: HTMLElement | null, from: number) {
  if (!element?.animate || matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  element.animate([{ transform: `translateX(${from * 48}px)`, opacity: 0 }, {}], {
    duration: 320,
    easing: "cubic-bezier(0.2, 0.7, 0.2, 1)",
  });
}

/** Reports a sideways drag by finger or pen. A mouse drag selects text, as anywhere else. */
function useDrag(onSwipe: (step: 1 | -1) => void) {
  const start = useRef<{ x: number; y: number } | null>(null);
  const moved = useRef(false);
  return {
    onPointerDown({ pointerType, isPrimary, clientX: x, clientY: y, target }: PointerEvent) {
      moved.current = false;
      const atEdge = x < EDGE_PX || x > window.innerWidth - EDGE_PX;
      const onSlider = (target as Element).matches("input[type=range]");
      start.current =
        pointerType !== "mouse" && isPrimary && !atEdge && !onSlider ? { x, y } : null;
    },
    onPointerCancel() {
      start.current = null;
    },
    onPointerUp({ clientX, clientY }: PointerEvent) {
      if (!start.current) return;
      const across = clientX - start.current.x;
      const down = clientY - start.current.y;
      start.current = null;
      moved.current = Math.hypot(across, down) > TAP_PX;
      if (Math.abs(across) >= SWIPE_PX && Math.abs(across) > Math.abs(down))
        onSwipe(across < 0 ? 1 : -1);
    },
    // A pen would otherwise pick a link up instead of swiping.
    onDragStart(event: MouseEvent) {
      if (start.current) event.preventDefault();
    },
    // Stops the click that ends a drag. A click from the keyboard has detail 0.
    onClickCapture(event: MouseEvent) {
      if (!moved.current || event.detail === 0) return;
      moved.current = false;
      event.preventDefault();
      event.stopPropagation();
    },
  };
}

function Controls({
  places,
  index,
  go,
}: {
  places: HomePlace[];
  index: number;
  go(index: number): void;
}) {
  const { t, lang } = usePreferences();
  const { stations } = useSnapshotView().snapshot;
  const name = (place: HomePlace | undefined) =>
    place &&
    (place.kind === "malaysia" ? placeLabel(place, lang) : placeName(place, lang, stations));
  const arrow = (step: 1 | -1) => {
    const to = name(places[index + step]);
    const label = t(step < 0 ? "previousPlace" : "nextPlace");
    const Icon = step < 0 ? ChevronLeft : ChevronRight;
    return (
      // Not `disabled` at the ends, which would drop the keyboard focus.
      <button
        type="button"
        className="place-arrow"
        aria-label={to ? `${label}: ${to}` : label}
        aria-disabled={!to}
        onClick={() => go(index + step)}
      >
        <span className="press">
          <Icon aria-hidden="true" />
        </span>
      </button>
    );
  };
  return (
    <div className="place-controls" role="group" aria-label={t("otherPlaces")}>
      {arrow(-1)}
      <div className="place-dots">
        {places.map((place, at) => (
          <button
            key={placeKey(place)}
            type="button"
            className="place-dot"
            aria-label={name(place)}
            aria-current={at === index ? "true" : undefined}
            onClick={() => go(at)}
          />
        ))}
      </div>
      {arrow(1)}
    </div>
  );
}

/**
 * Speaks once when the place changes: not on arrival, nor when a returning visitor's stored place
 * takes over from the guess. A sentence that is no longer true goes without a word.
 */
function Announcement({ place }: { place: HomePlace }) {
  const { t, lang } = usePreferences();
  const { ready } = useStoredPlace();
  const { snapshot } = useSnapshotView();
  const { stations, indexScale } = snapshot;
  const key = placeKey(place);
  const reading = readingFor(place, snapshot);
  const { level, value } = reading;
  const words =
    value === null
      ? t("noReadingNow")
      : `${levelWord(level, indexScale, lang)}, ${value} ${indexDefinition(indexScale).unit}`;
  const now = `${placeLabel(place, lang, stations, reading)}. ${words}`;
  const [said, setSaid] = useState({ ready, key, now, text: "" });
  if (said.ready !== ready || said.key !== key || said.now !== now)
    setSaid({ ready, key, now, text: said.ready && said.key !== key ? now : "" });
  return (
    <p className="sr-only" role="status">
      {said.text}
    </p>
  );
}
