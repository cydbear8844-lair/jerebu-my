import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";
import {
  levelColor,
  levelFor,
  levelRange,
  scalePosition,
  type LevelId,
  type Theme,
} from "./levels";
import { MAP_COLORS } from "./map-colors";

const LEVELS: LevelId[] = [
  "good",
  "moderate",
  "sensitive",
  "unhealthy",
  "very-unhealthy",
  "hazardous",
  "none",
];
const THEMES: Theme[] = ["light", "dark"];
const css = readFileSync(path.join(import.meta.dirname, "../app/tokens.css"), "utf8");

function block(selector: string) {
  const match = new RegExp(`^${selector.replace(/[[\]().]/g, "\\$&")} \\{`, "m").exec(css);
  if (!match) throw new Error(`Missing ${selector} in tokens.css`);
  const start = match.index;
  const end = css.indexOf("}", start);
  return Object.fromEntries(
    [...css.slice(start, end).matchAll(/(--[\w-]+):\s*([^;]+);/g)].map((m) => [m[1], m[2].trim()]),
  );
}

function themeTokens(theme: Theme) {
  return block(theme === "light" ? ":root" : ':root[data-theme="dark"]');
}

function levelTokens(level: LevelId, theme: Theme) {
  return block(
    theme === "light"
      ? `[data-level="${level}"]`
      : `:root[data-theme="dark"] [data-level="${level}"]`,
  );
}

function luminance(hex: string) {
  const [r, g, b] = [1, 3, 5]
    .map((i) => parseInt(hex.slice(i, i + 2), 16) / 255)
    .map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrast(a: string, b: string) {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
}

describe("levelRange", () => {
  it.each([
    ["good", "0 to 50", "0 hingga 50"],
    ["moderate", "51 to 100", "51 hingga 100"],
    ["unhealthy", "101 to 200", "101 hingga 200"],
    ["very-unhealthy", "201 to 300", "201 hingga 300"],
    ["hazardous", "above 300", "melebihi 300"],
  ] as const)("gives the numbers of %s on the Malaysian scale", (level, en, bm) => {
    expect(levelRange(level, "MY_IPU", "en")).toBe(en);
    expect(levelRange(level, "MY_IPU", "bm")).toBe(bm);
  });

  it.each([
    ["good", "0 to 50", "0 hingga 50"],
    ["moderate", "51 to 100", "51 hingga 100"],
    ["sensitive", "101 to 150", "101 hingga 150"],
    ["unhealthy", "151 to 200", "151 hingga 200"],
    ["very-unhealthy", "201 to 300", "201 hingga 300"],
    ["hazardous", "above 300", "melebihi 300"],
  ] as const)("gives the numbers of %s on the WAQI scale", (level, en, bm) => {
    expect(levelRange(level, "WAQI_AQI", "en")).toBe(en);
    expect(levelRange(level, "WAQI_AQI", "bm")).toBe(bm);
  });
});

describe("levelFor", () => {
  it.each([
    [0, "good"],
    [50, "good"],
    [51, "moderate"],
    [100, "moderate"],
    [101, "sensitive"],
    [150, "sensitive"],
    [151, "unhealthy"],
    [200, "unhealthy"],
    [201, "very-unhealthy"],
    [300, "very-unhealthy"],
    [301, "hazardous"],
  ])("WAQI %i is %s", (v, id) => expect(levelFor(v, "WAQI_AQI")).toBe(id));

  it("uses five IPU levels", () =>
    expect([101, 200, 201].map((v) => levelFor(v, "MY_IPU"))).toEqual([
      "unhealthy",
      "unhealthy",
      "very-unhealthy",
    ]));

  it("has no level for null or an unknown scale", () =>
    expect([levelFor(null, "WAQI_AQI"), levelFor(20, "X")]).toEqual(["none", "none"]));
});

describe("scalePosition", () => {
  it("places values on the scale", () => {
    expect(scalePosition(0, "WAQI_AQI")).toBe(0);
    expect(scalePosition(50, "WAQI_AQI")).toBeCloseTo(1 / 6);
    expect(scalePosition(900, "WAQI_AQI")).toBe(1);
  });

  it("is linear inside a level and ends the last level at 500", () => {
    expect(scalePosition(75, "WAQI_AQI")).toBeCloseTo(1.5 / 6);
    expect(scalePosition(400, "WAQI_AQI")).toBeCloseTo(5.5 / 6);
    expect(scalePosition(100, "MY_IPU")).toBeCloseTo(2 / 5);
  });
});

describe("tokens.css", () => {
  it.each(THEMES.flatMap((theme) => LEVELS.map((level) => [level, theme] as const)))(
    "%s in %s meets the contrast limits",
    (level, theme) => {
      const core = themeTokens(theme);
      const t = levelTokens(level, theme);
      for (const sky of ["--sky-top", "--sky-low", "--veil"])
        expect(contrast(core["--ink"], t[sky]), sky).toBeGreaterThanOrEqual(4.5);
      expect(contrast("#10222e", t["--fill"])).toBeGreaterThanOrEqual(4.5);
      for (const text of ["--ink", "--soft", "--link"])
        expect(contrast(core[text], core["--tile"]), text).toBeGreaterThanOrEqual(4.5);
      if (theme === "dark")
        expect(contrast(levelColor(level, theme), core["--tile"])).toBeGreaterThanOrEqual(3);
    },
  );

  it.each(THEMES.flatMap((theme) => LEVELS.map((level) => [level, theme] as const)))(
    "levelColor matches --level for %s in %s",
    (level, theme) => {
      expect(levelTokens(level, theme)["--level"]).toBe(levelColor(level, theme));
    },
  );

  it.each(THEMES)("--soft outlines stand out from a tile and a bar's track in %s", (theme) => {
    const core = themeTokens(theme);
    for (const behind of ["--tile", "--line"])
      expect(contrast(core["--soft"], core[behind]), behind).toBeGreaterThanOrEqual(3);
  });

  it.each(THEMES)(
    "neutral land is that of the station map, and --ink stands out in %s",
    (theme) => {
      const core = themeTokens(theme);
      expect(core["--land"]).toBe(MAP_COLORS[theme].stationLand);
      for (const behind of ["--land", "--tile"])
        expect(contrast(core["--ink"], core[behind]), behind).toBeGreaterThanOrEqual(3);
    },
  );

  it("defines every token", () => {
    for (const theme of THEMES)
      expect(Object.keys(themeTokens(theme))).toEqual(
        expect.arrayContaining(["--ink", "--soft", "--link", "--tile", "--page", "--line"]),
      );
    for (const theme of THEMES)
      for (const level of LEVELS)
        expect(Object.keys(levelTokens(level, theme))).toEqual(
          expect.arrayContaining([
            "--sky-top",
            "--sky-low",
            "--fill",
            "--far",
            "--mid",
            "--near",
            "--disc",
            "--veil",
          ]),
        );
  });
});
