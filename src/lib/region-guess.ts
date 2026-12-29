// Cloudflare's regionCode for Malaysia is the numeric tail of the ISO 3166-2 code.
const REGION_BY_CODE: Record<string, string> = {
  "01": "johor",
  "02": "kedah",
  "03": "kelantan",
  "04": "melaka",
  "05": "negeri-sembilan",
  "06": "pahang",
  "07": "pulau-pinang",
  "08": "perak",
  "09": "perlis",
  "10": "selangor",
  "11": "terengganu",
  "12": "sabah",
  "13": "sarawak",
  "14": "kuala-lumpur",
  "15": "labuan",
  "16": "putrajaya",
};

export function regionFromCloudflare(
  cf: { country?: unknown; regionCode?: unknown } | undefined,
): string | null {
  if (cf?.country !== "MY" || typeof cf.regionCode !== "string") return null;
  const match = /^(?:MY-)?(\d{2})$/.exec(cf.regionCode);
  return (match && REGION_BY_CODE[match[1]]) ?? null;
}
