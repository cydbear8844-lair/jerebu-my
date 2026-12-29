import { describe, expect, it } from "vitest";
import { levelColor, LEVELS, type Theme } from "./levels";
import {
  edgeColor,
  MAP_COLORS,
  mixColor,
  regionFill,
  MAP_INK,
  WIND_INK_STRENGTH,
  type MapMode,
} from "./map-colors";
import { WIND_COLOR_STOPS } from "./wind";

function luminance(color: string) {
  const [r, g, b] = [1, 3, 5].map((at) => {
    const part = parseInt(color.slice(at, at + 2), 16) / 255;
    return part <= 0.03928 ? part / 12.92 : ((part + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}
function contrast(a: string, b: string) {
  const [light, dark] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (light + 0.05) / (dark + 0.05);
}

it("mixes two colours", () => {
  expect(mixColor("#000000", "#ffffff", 0)).toBe("#000000");
  expect(mixColor("#000000", "#ffffff", 0.5)).toBe("#808080");
  expect(mixColor("#102030", "#ffffff", 1)).toBe("#ffffff");
});

describe.each(["light", "dark"] as Theme[])("the map in the %s theme", (theme) => {
  const colors = MAP_COLORS[theme];

  it("paints a level as its own colour, weaker while wind crosses it", () => {
    for (const level of LEVELS) {
      const air = contrast(regionFill(level, theme, "air"), levelColor(level, theme));
      const combined = contrast(regionFill(level, theme, "combined"), levelColor(level, theme));
      expect(air).toBeLessThanOrEqual(combined);
      expect(regionFill(level, theme, "wind")).toBe(colors.windLand);
    }
    expect(new Set(LEVELS.map((level) => regionFill(level, theme, "air"))).size).toBe(7);
  });

  it("has a darker edge for a region at every level", () => {
    for (const mode of ["air", "wind", "combined"] as MapMode[])
      for (const level of LEVELS) {
        const [edge, fill] = [edgeColor(level, theme, mode), regionFill(level, theme, mode)];
        expect(luminance(edge), `${level} ${mode}`).toBeLessThan(luminance(fill));
      }
  });

  it("has region outlines of 3:1 on the ground and on every fill", () => {
    const fills = LEVELS.flatMap((level) => [
      regionFill(level, theme, "air"),
      regionFill(level, theme, "combined"),
    ]);
    for (const behind of [colors.ground, colors.windLand, ...fills])
      expect(contrast(colors.outline, behind), behind).toBeGreaterThanOrEqual(3);
    // The outline of the selected region has a band of ground colour around it.
    expect(contrast(colors.selected, colors.ground)).toBeGreaterThanOrEqual(3);
    for (const line of [colors.stationOutline, colors.selected])
      expect(contrast(line, colors.stationLand), line).toBeGreaterThanOrEqual(3);
  });

  it("has the ink of the wind at 3:1 over every level, and over the sea", () => {
    const fills = LEVELS.map((level) => regionFill(level, theme, "combined"));
    for (const behind of [colors.ground, ...fills])
      expect(
        contrast(mixColor(behind, MAP_INK[theme], WIND_INK_STRENGTH), behind),
        behind,
      ).toBeGreaterThanOrEqual(3);
    // As strong as the ink allows: the levels are what the map is for.
    const share = theme === "light" ? 0.6 : 0.5;
    expect(regionFill("good", theme, "combined")).toBe(
      mixColor(colors.ground, levelColor("good", theme), share),
    );
  });

  it("has station dots of 3:1 against every level, filled or hollow", () => {
    for (const mode of ["air", "combined"] as MapMode[])
      for (const level of LEVELS)
        expect(
          contrast(MAP_INK[theme], regionFill(level, theme, mode)),
          `${level} ${mode}`,
        ).toBeGreaterThanOrEqual(3);
    // The ring of a hollow one also stands out from what it encloses.
    expect(contrast(MAP_INK[theme], colors.ground)).toBeGreaterThanOrEqual(3);
  });

  it("has wind colours of 3:1 on the ground, also at the usual trail opacity", () => {
    for (const [, color] of WIND_COLOR_STOPS[theme]) {
      expect(contrast(color, colors.ground), color).toBeGreaterThanOrEqual(3);
      expect(contrast(mixColor(colors.ground, color, 0.8), colors.ground)).toBeGreaterThanOrEqual(
        3,
      );
    }
  });
});
