import { indexDefinition } from "./domain";
import { dictionary, fill, type Language } from "./i18n";

export const LEVELS = [
  "good",
  "moderate",
  "sensitive",
  "unhealthy",
  "very-unhealthy",
  "hazardous",
  "none",
] as const;
export type LevelId = (typeof LEVELS)[number];
export type Theme = "light" | "dark";

const COLORS: Record<LevelId, Record<Theme, string>> = {
  good: { light: "#55bf87", dark: "#55bf87" },
  moderate: { light: "#f2c53c", dark: "#f2c53c" },
  sensitive: { light: "#ee9a4b", dark: "#ee9a4b" },
  unhealthy: { light: "#e2685b", dark: "#e2685b" },
  "very-unhealthy": { light: "#9d70cf", dark: "#9d70cf" },
  hazardous: { light: "#7c3f53", dark: "#b8788d" },
  none: { light: "#7b8b95", dark: "#8b9ba5" },
};

const SCALE_END = 500;

export function levelFor(value: number | null, scale: string): LevelId {
  const { categories, limits } = indexDefinition(scale);
  if (typeof value !== "number" || !Number.isFinite(value) || value < 0) return "none";
  const index = limits.findIndex((limit) => value <= limit);
  return (categories[index]?.id as LevelId | undefined) ?? "none";
}

export function levelWord(level: LevelId, scale: string, lang: Language): string {
  const category = indexDefinition(scale).categories.find(({ id }) => id === level);
  if (!category) return dictionary[lang].noData;
  return lang === "bm" ? category.labelBm : category.label;
}

/** The numbers that belong to a level, in words, such as "101 to 200". */
export function levelRange(level: LevelId, scale: string, lang: Language): string {
  const { categories, limits } = indexDefinition(scale);
  const index = categories.findIndex(({ id }) => id === level);
  if (index < 0) return "";
  const below = limits[index - 1];
  const words = dictionary[lang];
  return limits[index] === Infinity
    ? fill(words.rangeAbove, { from: below })
    : fill(words.rangeBetween, { from: below === undefined ? 0 : below + 1, to: limits[index] });
}

export function levelColor(level: LevelId, theme: Theme): string {
  return COLORS[level][theme];
}

export function scalePosition(value: number, scale: string): number {
  const { limits } = indexDefinition(scale);
  if (!limits.length || !Number.isFinite(value)) return 0;
  const bounds = [0, ...limits.slice(0, -1), SCALE_END];
  const clamped = Math.min(Math.max(value, 0), SCALE_END);
  const index = Math.min(
    bounds.findIndex((upper, i) => i > 0 && clamped <= upper) - 1,
    limits.length - 1,
  );
  const lower = bounds[index];
  return (index + (clamped - lower) / (bounds[index + 1] - lower)) / limits.length;
}
