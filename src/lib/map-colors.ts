import type { ExpressionSpecification } from "maplibre-gl";
import { levelColor, LEVELS, type LevelId, type Theme } from "./levels";

/** `from` at 0, `to` at 1. Both are #rrggbb. */
export function mixColor(from: string, to: string, fraction: number): string {
  return (
    "#" +
    [1, 3, 5]
      .map((offset) => {
        const a = parseInt(from.slice(offset, offset + 2), 16);
        const b = parseInt(to.slice(offset, offset + 2), 16);
        return Math.round(a + (b - a) * fraction)
          .toString(16)
          .padStart(2, "0");
      })
      .join("")
  );
}

type MapColors = {
  /** The sea, and everything around Malaysia. */
  ground: string;
  outline: string;
  /** Matches --link. */
  selected: string;
  /** Every region while only wind is shown. */
  windLand: string;
  /**
   * Every region on the small map of a station, which only shows where the station is. A level's
   * colour there would have no word beside it, and would be the region's level, not the station's.
   */
  stationLand: string;
  stationOutline: string;
};

export const MAP_COLORS: Record<Theme, MapColors> = {
  light: {
    ground: "#dfe9ee",
    outline: "#2b3f4b",
    selected: "#17509a",
    windLand: "#c9d6dd",
    stationLand: "#c1d0d8",
    stationOutline: "#4f636f",
  },
  dark: {
    ground: "#10191c",
    outline: "#dbe6eb",
    selected: "#8ec1ff",
    windLand: "#1e2a2f",
    stationLand: "#3d5055",
    stationOutline: "#c3d3d2",
  },
};

export type MapMode = "air" | "wind" | "combined";

/** What is drawn over regions in the colours of their levels: wind and stations. Matches --ink. */
export const MAP_INK: Record<Theme, string> = { light: "#10222e", dark: "#eef4f7" };
export const WIND_INK_STRENGTH = 0.75;

/**
 * The colour of a region at a level: strong enough to tell levels apart, and in the dark theme
 * weaker where the ink of the wind crosses it, which needs 3:1. It is mixed with the ground here
 * and painted solid, because a see-through fill is painted twice where its triangles overlap, which
 * leaves lines across a state.
 */
export function regionFill(level: LevelId, theme: Theme, mode: MapMode): string {
  const { ground, windLand } = MAP_COLORS[theme];
  if (mode === "wind") return windLand;
  const share = mode === "combined" && theme === "dark" ? 0.5 : 0.6;
  return mixColor(ground, levelColor(level, theme), share);
}

/** The side of a region that is raised: its own colour, darker. */
export const edgeColor = (level: LevelId, theme: Theme, mode: MapMode) =>
  mixColor(regionFill(level, theme, mode), "#000000", 0.35);

/**
 * Paints each shape in the colour of its level, which is in its data. `strength` is an expression
 * for how far it goes there from the colour of the ground, from 0 to 1.
 */
export function levelPaint(
  theme: Theme,
  mode: MapMode,
  strength: unknown[],
  colorOf: typeof regionFill = regionFill,
): ExpressionSpecification {
  const pairs = LEVELS.flatMap((level) => [level, colorOf(level, theme, mode)]);
  const color = ["match", ["get", "level"], ...pairs, colorOf("none", theme, mode)];
  const { ground } = MAP_COLORS[theme];
  return ["interpolate", ["linear"], strength, 0, ground, 1, color] as never;
}
