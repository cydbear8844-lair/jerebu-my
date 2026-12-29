import { regionReadings } from "@/lib/region-readings";
import type { Language } from "@/lib/i18n";
import type { LevelId } from "@/lib/levels";
import type { Region, Snapshot } from "@/lib/types";

/** Other names that people search by. They only widen the search; nothing shown changes. */
const OTHER_NAMES: Record<string, string[]> = {
  "pulau-pinang": ["Penang"],
  melaka: ["Malacca"],
  "kuala-lumpur": ["KL"],
  johor: ["Johore"],
};

export type RegionRow = {
  region: Region;
  name: string;
  /** Null without a current reading. */
  value: number | null;
  level: LevelId;
  /** What a search looks through. */
  names: string[];
};

/** All 16 regions by name, for a list. */
export function regionRows(snapshot: Snapshot, lang: Language): RegionRow[] {
  return regionReadings(snapshot)
    .map(({ region, value, level, old }) => {
      const current = snapshot.status === "available" && !old && value !== null;
      return {
        region,
        name: lang === "bm" ? region.nameBm : region.name,
        value: current ? value : null,
        level: current ? level : ("none" as const),
        names: [region.name, region.nameBm, ...(OTHER_NAMES[region.id] ?? [])],
      };
    })
    .sort((a, b) => a.name.localeCompare(b.name, lang === "bm" ? "ms" : "en"));
}
