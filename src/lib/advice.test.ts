import { existsSync, readFileSync } from "node:fs";
import { describe, expect, it } from "vitest";
import { adviceFor, ADVICE_SOURCE, HEAT_CAUTION, MORE_ADVICE, sensitiveGroups } from "./advice";
import { levelFor, type LevelId } from "./levels";

const EN: Record<string, { most: string; sensitive: string }> = {
  good: {
    most: "It's a great day to be active outside.",
    sensitive: "It's a great day to be active outside.",
  },
  moderate: {
    most: "It's a good day to be active outside.",
    sensitive:
      "Unusually sensitive people: consider making outdoor activities shorter and less intense. Watch for coughing or shortness of breath.",
  },
  sensitive: {
    most: "The general public is less likely to be affected.",
    sensitive:
      "Make outdoor activities shorter and less intense. Take more breaks. Watch for coughing or shortness of breath.",
  },
  unhealthy: {
    most: "Reduce long or intense activities. Take more breaks outdoors.",
    sensitive: "Avoid long or intense outdoor activities. Consider rescheduling or moving indoors.",
  },
  "very-unhealthy": {
    most: "Avoid long or intense activities. Consider rescheduling or moving indoors.",
    sensitive: "Avoid all physical activity outdoors. Reschedule or move indoors.",
  },
  hazardous: {
    most: "Avoid all physical activity outdoors.",
    sensitive: "Remain indoors and keep activity levels low.",
  },
};

const BOUNDARIES: [number, LevelId][] = [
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
];

const LEVELS = Object.keys(EN) as LevelId[];

describe("adviceFor", () => {
  it.each(BOUNDARIES)("returns the table's English text at %i", (value, level) => {
    const advice = adviceFor(levelFor(value, "WAQI_AQI"), "WAQI_AQI", "en");
    expect(advice).toMatchObject(EN[level]);
  });

  it("returns null for the Malaysian IPU scale and for no level", () => {
    expect(adviceFor("unhealthy", "MY_IPU", "en")).toBeNull();
    expect(adviceFor("none", "WAQI_AQI", "en")).toBeNull();
    expect(adviceFor("none", "WAQI_AQI", "bm")).toBeNull();
  });

  it("flags the heat caution from unhealthy up only", () => {
    const flags = LEVELS.map((level) => adviceFor(level, "WAQI_AQI", "en")?.heatCaution);
    expect(flags).toEqual([false, false, false, true, true, true]);
  });

  it("has Malay text for every level that differs from English", () => {
    for (const level of LEVELS) {
      const bm = adviceFor(level, "WAQI_AQI", "bm");
      expect(bm?.most).toBeTruthy();
      expect(bm?.sensitive).toBeTruthy();
      expect(bm?.most).not.toBe(EN[level].most);
      expect(bm?.sensitive).not.toBe(EN[level].sensitive);
    }
  });

  const malayLines = () =>
    LEVELS.flatMap((level) => {
      const { most, sensitive } = adviceFor(level, "WAQI_AQI", "bm")!;
      return [most, sensitive];
    });

  // The published source does not have the methodology.
  it.skipIf(!existsSync("docs/METHODOLOGY.md"))("says in Malay what the methodology lists", () => {
    const table = readFileSync("docs/METHODOLOGY.md", "utf8");
    for (const line of [...malayLines(), HEAT_CAUTION.bm, ...sensitiveGroups("bm")])
      expect(table).toContain(`| ${line} |`);
  });

  it("uses the reviewed Malay wording", () => {
    expect(malayLines().join(" ")).not.toMatch(
      /Orang ramai|berpindah ke dalam|lebih kerap di luar/,
    );
    expect(adviceFor("sensitive", "WAQI_AQI", "bm")!.most).toBe(
      "Orang awam kurang berkemungkinan terjejas.",
    );
    expect(sensitiveGroups("bm")).toContain("Pekerja di luar bangunan");
    expect(HEAT_CAUTION.bm).toBe(
      "Berada di dalam bangunan dengan tingkap tertutup boleh membahayakan ketika cuaca panas melampau tanpa penyaman udara.",
    );
  });

  it("mentions windows only in the heat caution", () => {
    for (const lang of ["en", "bm"] as const) {
      for (const level of LEVELS) {
        const advice = adviceFor(level, "WAQI_AQI", lang);
        expect(`${advice?.most} ${advice?.sensitive}`).not.toMatch(/window|tingkap/i);
      }
    }
    expect(HEAT_CAUTION.en).toBe(
      "Staying inside with windows closed can be dangerous in extreme heat without air conditioning.",
    );
    expect(HEAT_CAUTION.bm).toMatch(/tingkap/i);
  });
});

describe("sensitiveGroups", () => {
  it("lists the five groups from the guide", () => {
    expect(sensitiveGroups("en")).toEqual([
      "People with heart or lung disease",
      "Older adults",
      "Children and teenagers",
      "Pregnant women",
      "Outdoor workers",
    ]);
    expect(sensitiveGroups("bm")).toHaveLength(5);
  });
});

describe("links", () => {
  it("names the sources and their addresses", () => {
    expect(ADVICE_SOURCE.url).toBe(
      "https://document.airnow.gov/air-quality-guide-for-particle-pollution.pdf",
    );
    expect(ADVICE_SOURCE.name).toContain("AirNow");
    expect(ADVICE_SOURCE.name).toContain("Air Quality Guide for Particle Pollution");
    expect(MORE_ADVICE.url).toBe(
      "https://www.doe.gov.my/wp-content/uploads/2022/03/What-to-do-when-API-reach-certain-levels-1.pdf",
    );
    expect(MORE_ADVICE.name).toBe(
      "Kementerian Kesihatan Malaysia, Jerebu: Panduan kesihatan untuk anda",
    );
    expect(MORE_ADVICE.host).toEqual({
      en: "hosted by the Department of Environment",
      bm: "dihoskan oleh Jabatan Alam Sekitar",
    });
  });
});
