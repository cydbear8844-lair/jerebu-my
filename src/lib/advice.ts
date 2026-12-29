import type { Language } from "./i18n";
import type { LevelId } from "./levels";

export type Advice = { most: string; sensitive: string; heatCaution: boolean };

type Text = { most: string; sensitive: string };
type Level = Exclude<LevelId, "none">;

const ADVICE: Record<Level, Record<Language, Text>> = {
  good: {
    en: {
      most: "It's a great day to be active outside.",
      sensitive: "It's a great day to be active outside.",
    },
    bm: {
      most: "Hari yang sangat baik untuk aktif di luar.",
      sensitive: "Hari yang sangat baik untuk aktif di luar.",
    },
  },
  moderate: {
    en: {
      most: "It's a good day to be active outside.",
      sensitive:
        "Unusually sensitive people: consider making outdoor activities shorter and less intense. Watch for coughing or shortness of breath.",
    },
    bm: {
      most: "Hari yang baik untuk aktif di luar.",
      sensitive:
        "Orang yang luar biasa sensitif: pertimbangkan untuk memendekkan dan meringankan aktiviti luar. Perhatikan jika ada batuk atau sesak nafas.",
    },
  },
  sensitive: {
    en: {
      most: "The general public is less likely to be affected.",
      sensitive:
        "Make outdoor activities shorter and less intense. Take more breaks. Watch for coughing or shortness of breath.",
    },
    bm: {
      most: "Orang awam kurang berkemungkinan terjejas.",
      sensitive:
        "Pendekkan dan ringankan aktiviti luar. Berehat lebih kerap. Perhatikan jika ada batuk atau sesak nafas.",
    },
  },
  unhealthy: {
    en: {
      most: "Reduce long or intense activities. Take more breaks outdoors.",
      sensitive:
        "Avoid long or intense outdoor activities. Consider rescheduling or moving indoors.",
    },
    bm: {
      most: "Kurangkan aktiviti yang lama atau berat. Berehat lebih kerap semasa beraktiviti di luar.",
      sensitive:
        "Elakkan aktiviti luar yang lama atau berat. Pertimbangkan untuk menjadualkan semula atau melakukannya di dalam bangunan.",
    },
  },
  "very-unhealthy": {
    en: {
      most: "Avoid long or intense activities. Consider rescheduling or moving indoors.",
      sensitive: "Avoid all physical activity outdoors. Reschedule or move indoors.",
    },
    bm: {
      most: "Elakkan aktiviti yang lama atau berat. Pertimbangkan untuk menjadualkan semula atau melakukannya di dalam bangunan.",
      sensitive:
        "Elakkan semua aktiviti fizikal di luar. Jadualkan semula atau lakukan di dalam bangunan.",
    },
  },
  hazardous: {
    en: {
      most: "Avoid all physical activity outdoors.",
      sensitive: "Remain indoors and keep activity levels low.",
    },
    bm: {
      most: "Elakkan semua aktiviti fizikal di luar.",
      sensitive: "Kekal di dalam bangunan dan kekalkan tahap aktiviti yang rendah.",
    },
  },
};

const HEAT_LEVELS: LevelId[] = ["unhealthy", "very-unhealthy", "hazardous"];

export const HEAT_CAUTION: Record<Language, string> = {
  en: "Staying inside with windows closed can be dangerous in extreme heat without air conditioning.",
  bm: "Berada di dalam bangunan dengan tingkap tertutup boleh membahayakan ketika cuaca panas melampau tanpa penyaman udara.",
};

const SENSITIVE_GROUPS: Record<Language, readonly string[]> = {
  en: [
    "People with heart or lung disease",
    "Older adults",
    "Children and teenagers",
    "Pregnant women",
    "Outdoor workers",
  ],
  bm: [
    "Orang yang menghidap penyakit jantung atau paru-paru",
    "Warga emas",
    "Kanak-kanak dan remaja",
    "Wanita hamil",
    "Pekerja di luar bangunan",
  ],
};

export const ADVICE_SOURCE = {
  name: "US EPA AirNow, Air Quality Guide for Particle Pollution",
  url: "https://document.airnow.gov/air-quality-guide-for-particle-pollution.pdf",
};

export const MORE_ADVICE: { name: string; host: Record<Language, string>; url: string } = {
  name: "Kementerian Kesihatan Malaysia, Jerebu: Panduan kesihatan untuk anda",
  host: {
    en: "hosted by the Department of Environment",
    bm: "dihoskan oleh Jabatan Alam Sekitar",
  },
  url: "https://www.doe.gov.my/wp-content/uploads/2022/03/What-to-do-when-API-reach-certain-levels-1.pdf",
};

export function adviceFor(level: LevelId, scale: string, lang: Language): Advice | null {
  if (scale !== "WAQI_AQI" || level === "none") return null;
  return { ...ADVICE[level][lang], heatCaution: HEAT_LEVELS.includes(level) };
}

export function sensitiveGroups(lang: Language): readonly string[] {
  return SENSITIVE_GROUPS[lang];
}
