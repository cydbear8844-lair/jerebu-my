import type { Language } from "./i18n";

/** Malay versions of the messages that the server and the data hooks produce in English. */
const BM: Record<string, string> = {
  "Set DATA_MODE=demo to view clearly labelled synthetic data.":
    "Tetapkan DATA_MODE=demo untuk melihat data sintetik yang dilabel dengan jelas.",
  "Live request budget reached for this server process (six requests per minute). Try again after the current window expires.":
    "Had permintaan langsung pelayan ini telah dicapai (enam permintaan seminit). Cuba lagi selepas tempoh semasa tamat.",
  "Configure a private WAQI_API_TOKEN in .env.local to request live observations. No demo readings are substituted.":
    "Tetapkan WAQI_API_TOKEN peribadi dalam .env.local untuk meminta pemerhatian langsung. Bacaan demo tidak digunakan sebagai ganti.",
  "WAQI_MAX_REQUESTS must be an integer from 1 to 162.":
    "WAQI_MAX_REQUESTS mestilah nombor bulat dari 1 hingga 162.",
  "WAQI request cancelled or hydration deadline reached. No demo readings are substituted.":
    "Permintaan WAQI dibatalkan atau had masa dicapai. Bacaan demo tidak digunakan sebagai ganti.",
  "WAQI returned invalid metadata or the Malaysia boundary file is unavailable.":
    "WAQI memulangkan metadata tidak sah atau fail sempadan Malaysia tidak tersedia.",
  "WAQI request cancelled or hydration deadline reached.":
    "Permintaan WAQI dibatalkan atau had masa dicapai.",
  "WAQI upstream request budget reached.": "Had permintaan kepada WAQI telah dicapai.",
  "WAQI rejected the configured credential.": "WAQI menolak kelayakan akses yang ditetapkan.",
  "WAQI rate limit reached; try again later.": "Had kadar WAQI telah dicapai. Cuba lagi kemudian.",
  "WAQI request failed.": "Permintaan WAQI gagal.",
  "WAQI rejected the request or returned unavailable data.":
    "WAQI menolak permintaan atau datanya tidak tersedia.",
  "WAQI request timed out or returned an invalid response.":
    "Permintaan WAQI tamat masa atau respons tidak sah.",
  "Live history and replay are unavailable: no authorised station-history endpoint or retention contract is configured. WAQI API terms restrict cached and archived redistribution.":
    "Sejarah dan main balik langsung tidak tersedia: tiada sumber sejarah stesen yang dibenarkan atau kontrak penyimpanan ditetapkan. Terma API WAQI mengehadkan pengedaran semula data cache dan arkib.",
  "Use an ISO timestamp with an explicit timezone.":
    "Gunakan cap masa ISO dengan zon masa yang dinyatakan.",
  "Provide stationId, start and end with explicit ISO timezones.":
    "Berikan stationId, masa mula dan masa tamat dengan zon masa ISO yang dinyatakan.",
  "History range must be ordered and at most 30 days.":
    "Julat sejarah mesti mengikut urutan dan tidak melebihi 30 hari.",
  "The requested location is unavailable in the current provider response. No synthetic data is substituted.":
    "Lokasi yang diminta tidak tersedia dalam respons pembekal semasa. Tiada data sintetik digunakan sebagai gantian.",
  "Unknown demo station.": "Stesen demo tidak dikenali.",
  "Data source unavailable.": "Sumber data tidak tersedia.",
  "History unavailable": "Sejarah tidak tersedia.",
  "Start must be before end. Enter valid Malaysian times.":
    "Masa mula mesti sebelum masa tamat. Masukkan waktu Malaysia yang sah.",
  "History request failed": "Permintaan sejarah gagal.",
  "Wind provider returned an invalid hourly field.":
    "Pembekal angin memulangkan data setiap jam yang tidak sah.",
  "Wind provider coordinates or valid times do not match the supported grid.":
    "Koordinat atau masa daripada pembekal angin tidak sepadan dengan grid yang disokong.",
  "Public live-data proxy disabled. Current observations are available through the dashboard's bounded server-rendered requests.":
    "Proksi data langsung awam dimatikan. Pemerhatian semasa boleh didapati melalui papan pemuka.",
  "Wind unavailable for this time.": "Angin tidak tersedia untuk masa ini.",
  "Wind unavailable for this time. Supported archive starts 2024-02-03; future times are excluded.":
    "Angin tidak tersedia untuk masa ini. Arkib bermula pada 2024-02-03 dan tidak meliputi masa hadapan.",
  "Wind request budget reached. Try again later.":
    "Had permintaan angin telah dicapai. Cuba lagi kemudian.",
  "Wind provider unavailable. No synthetic replacement was used.":
    "Pembekal angin tidak tersedia. Data sintetik tidak digunakan sebagai ganti.",
  "Choose demo or open-meteo wind.": "Pilih angin demo atau open-meteo.",
  "Unknown demo wind scenario.": "Senario angin demo tidak dikenali.",
  "Demo wind unavailable for this time.": "Angin demo tidak tersedia untuk masa ini.",
  "Wind response does not match the selected time/source.":
    "Respons angin tidak sepadan dengan masa atau sumber yang dipilih.",
  "Synthetic regular 49 × 25 grid, south-to-north rows; approximately 0.54° spacing":
    "Grid sintetik sekata 49 × 25, baris dari selatan ke utara; jarak kira-kira 0.54°",
  "JEREBU deterministic synthetic demo": "Demo sintetik JEREBU, sama pada setiap paparan",
  "2° samples (~220 km); native 0.25° (~28 km). Components interpolated; hourly values may be temporally interpolated.":
    "Sampel 2° (~220 km); asal 0.25° (~28 km). Komponen diinterpolasi; nilai setiap jam mungkin diinterpolasi mengikut masa.",
  "Wind unavailable.": "Angin tidak tersedia.",
  "Invalid wind time.": "Masa angin tidak sah.",
};

/** Messages that carry a value from the server. */
const BM_PATTERNS: [RegExp, (...values: string[]) => string][] = [
  [
    /^Wind provider unavailable \(HTTP (\d+)\)\.$/,
    (status) => `Pembekal angin tidak tersedia (HTTP ${status}).`,
  ],
  [/^Deterministic synthetic \w+ field$/, () => "Medan angin sintetik, sama pada setiap paparan"],
  [
    /^Available demo coverage: (\S+) to (\S+)\.$/,
    (start, end) => `Liputan demo yang tersedia: ${start} hingga ${end}.`,
  ],
  [
    /^WAQI latest observations\. (\d+) provider locations received; (\d+) failed; (\d+) outside or ambiguously assigned\. (?:(\d+) missing originating-agency credit; affected readings withheld\. )?(?:Partial coverage: (request cancelled|request limit)[^.]*\. )?Freshness uses a two-hour application policy, not a verified source cadence\.$/,
    (received, failed, omitted, uncredited, partial) =>
      [
        `Pemerhatian terkini WAQI. ${received} lokasi pembekal diterima; ${failed} gagal; ${omitted} di luar kawasan atau tidak dapat dipadankan dengan jelas.`,
        uncredited && `${uncredited} tanpa kredit agensi asal; bacaan berkenaan tidak dipaparkan.`,
        partial === "request cancelled" &&
          "Liputan separa: permintaan dibatalkan atau had masa dicapai; lokasi yang belum selesai kekal tidak tersedia.",
        partial === "request limit" &&
          "Liputan separa: had permintaan atau penolakan pembekal menghentikan lokasi yang selebihnya.",
        "Status terkini berdasarkan had dua jam yang ditetapkan oleh aplikasi, bukan jadual sumber yang disahkan.",
      ]
        .filter(Boolean)
        .join(" "),
  ],
];

/**
 * Why the readings are unavailable, as the name of a plain sentence for visitors. The messages
 * themselves name settings and limits that only the site's owner can act on.
 */
export function unavailableReason(message: string) {
  if (/budget reached|rate limit/i.test(message)) return "reasonBusy";
  if (/DATA_MODE|WAQI_MAX_REQUESTS|WAQI_API_TOKEN|configured credential/.test(message))
    return "reasonNotSetUp";
  return "reasonNoAnswer";
}

/** The message in the chosen language, with the language it is really in when no translation exists. */
export function serverMessage(
  message: string,
  lang: Language,
): { text: string; lang: "en" | "ms" } {
  if (lang === "en") return { text: message, lang: "en" };
  if (Object.hasOwn(BM, message)) return { text: BM[message], lang: "ms" };
  for (const [pattern, translate] of BM_PATTERNS) {
    const match = message.match(pattern);
    if (match) return { text: translate(...match.slice(1)), lang: "ms" };
  }
  return { text: message, lang: "en" };
}
