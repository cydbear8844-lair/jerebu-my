"use client";

import { usePreferences } from "@/components/preferences";
import { levelWord, type LevelId } from "@/lib/levels";
import { MAP_COLORS, regionFill, type MapMode } from "@/lib/map-colors";
import type { LevelCount } from "@/lib/region-readings";
import { useTheme } from "@/lib/use-theme";
import "./map-key.css";

/** A level in the colour that the map paints it. */
export function LevelSwatch({ level, mode }: { level: LevelId; mode: MapMode }) {
  const { theme } = useTheme();
  return (
    <span
      className="map-legend-swatch"
      aria-hidden="true"
      style={{
        background: regionFill(level, theme, mode),
        borderColor: MAP_COLORS[theme].outline,
      }}
    />
  );
}

const showWhole = (button: HTMLElement) =>
  button.scrollIntoView({ block: "nearest", inline: "nearest" });

/** The levels that regions have now. Each lights its regions up on the map, and a press holds it. */
export function MapKey({
  counts,
  scale,
  mode,
  held,
  onPoint,
  onHold,
}: {
  counts: LevelCount[];
  scale: string;
  mode: MapMode;
  held: LevelId | null;
  onPoint(level: LevelId | null): void;
  onHold(level: LevelId | null): void;
}) {
  const { t, lang } = usePreferences();
  return (
    <div className="map-key" role="group" aria-label={t("mapKey")} data-testid="map-key">
      {counts.map(({ level, count }) => (
        <button
          key={level}
          type="button"
          className="map-button"
          aria-pressed={level === held}
          // A finger leaves without a sign, so for one only the press counts.
          onPointerEnter={(event) => event.pointerType === "mouse" && onPoint(level)}
          onPointerLeave={(event) => event.pointerType === "mouse" && onPoint(null)}
          // Browsers do not bring a button that is only cut off into view for the keyboard.
          onFocus={({ currentTarget }) =>
            currentTarget.matches(":focus-visible") && showWhole(currentTarget)
          }
          onClick={({ currentTarget }) => {
            showWhole(currentTarget);
            // The mouse is still here, and would keep the level lit that was just let go.
            if (level === held) onPoint(null);
            onHold(level === held ? null : level);
          }}
        >
          <span className="press">
            <LevelSwatch level={level} mode={mode} />
            <span>
              {levelWord(level, scale, lang)} <b>{count}</b>{" "}
              <span className="sr-only">
                {t(count === 1 ? "regionCountOne" : "regionCountOther")}
              </span>
            </span>
          </span>
        </button>
      ))}
    </div>
  );
}
