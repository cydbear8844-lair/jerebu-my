import { formatMYT } from "@/lib/domain";
import type { Language } from "@/lib/i18n";

/** The time in Malaysia, with the date when it is not the snapshot's own day. */
export function readingTime(at: string, asOf: string, lang: Language) {
  const day = (time: string) => formatMYT(time, "en", { hour: undefined, minute: undefined });
  return formatMYT(
    at,
    lang,
    day(at) === day(asOf)
      ? { day: undefined, month: undefined, year: undefined }
      : { year: undefined },
  );
}
