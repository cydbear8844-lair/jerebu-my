"use client";

import { useId, useRef, type CSSProperties, type PointerEvent, type RefObject } from "react";
import { usePreferences } from "@/components/preferences";
import { indexDefinition } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import { levelFor, levelRange, levelWord, type LevelId } from "@/lib/levels";
import type { Example } from "@/lib/use-example";
import { pageHeading, useHandOnFocus } from "@/lib/use-hand-on-focus";
import { LevelScale } from "./level-scale";
import "./level-play.css";

/** A finger that has gone this far across is on the slider, and not scrolling the page. */
const ACROSS_PX = 6;

/** The scale of a reading, as a slider that stops at levels and never at a number. */
export function LevelPlay({
  value,
  scale,
  example: { level, show, end },
}: {
  value: number;
  scale: string;
  example: Example;
}) {
  const { t, lang } = usePreferences();
  const label = useId();
  // The reading can go while the slider has the focus.
  const slider = useHandOnFocus<HTMLInputElement>(pageHeading);
  const finger = useRef<{ x: number; y: number; across: boolean } | null>(null);

  const levels = indexDefinition(scale).categories.map(({ id }) => id as LevelId);
  if (!levels.length) return null;
  const own = levelFor(value, scale);
  const word = levelWord(level ?? own, scale, lang);
  const range = levelRange(level ?? own, scale, lang);

  const showAt = (x: number) => {
    const { left, width } = slider.current!.getBoundingClientRect();
    const step = Math.floor(((x - left) / width) * levels.length);
    show(levels[Math.min(Math.max(step, 0), levels.length - 1)]);
  };
  const drop = () => {
    finger.current = null;
  };
  return (
    <div className="level-play" style={{ "--steps": levels.length } as CSSProperties}>
      <input
        ref={slider}
        type="range"
        className="level-slider"
        min={0}
        max={levels.length - 1}
        step={1}
        value={levels.indexOf(level ?? own)}
        aria-labelledby={label}
        aria-valuetext={
          level ? fill(t("exampleStep"), { level: word, range }) : `${word}, ${range}`
        }
        onChange={({ target }) => {
          // Chrome moves it as soon as a finger lands, which may be there to scroll the page.
          if (!finger.current) show(levels[Number(target.value)]);
        }}
        // Safari on a phone moves the slider only by its handle, which nobody can see here.
        onClick={({ detail, clientX }) => {
          if (detail) showAt(clientX);
        }}
        onPointerDown={({ pointerType, clientX: x, clientY: y }: PointerEvent) => {
          finger.current = pointerType === "mouse" ? null : { x, y, across: false };
        }}
        onPointerMove={({ clientX, clientY }: PointerEvent) => {
          const from = finger.current;
          if (!from) return;
          const across = Math.abs(clientX - from.x);
          from.across ||= across > ACROSS_PX && across > Math.abs(clientY - from.y);
          if (from.across) showAt(clientX);
        }}
        onPointerUp={drop}
        onPointerCancel={drop}
      />
      <LevelScale value={value} scale={scale} chosen={level} />
      <div className="level-note">
        {/* It keeps its room, and the slider its name, while the button is in its place. */}
        <span id={label} data-behind={level ? "" : undefined}>
          {t("tryLevels")}
        </span>
        {level && <Back onPress={end} slider={slider} />}
      </div>
    </div>
  );
}

/** It goes when it is pressed, and also when the example ends by itself. */
function Back({
  onPress,
  slider,
}: {
  onPress(): void;
  slider: RefObject<HTMLInputElement | null>;
}) {
  const { t } = usePreferences();
  const own = useHandOnFocus<HTMLButtonElement>(slider);
  return (
    <button
      ref={own}
      type="button"
      className="level-back"
      onClick={() => {
        // Safari does not give a pressed button the focus, so there is none to hand on.
        slider.current?.focus({ preventScroll: true });
        onPress();
      }}
    >
      <span>{t("backToReading")}</span>
    </button>
  );
}
