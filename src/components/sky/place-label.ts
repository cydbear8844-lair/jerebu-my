import { dictionary, fill, type Language } from "@/lib/i18n";
import type { HomePlace, PlaceReading } from "@/lib/place";
import { REGIONS } from "@/lib/regions";
import type { Station } from "@/lib/types";

export function regionName(id: string | undefined, lang: Language) {
  const region = REGIONS.find((item) => item.id === id);
  return region && (lang === "bm" ? region.nameBm : region.name);
}

/** Only the name, for a control that leads to the place. */
export function placeName(
  place: Exclude<HomePlace, { kind: "malaysia" }>,
  lang: Language,
  stations: Station[],
): string {
  const station =
    place.kind === "station" ? stations.find(({ id }) => id === place.stationId) : undefined;
  const kept = place.kind === "station" ? place.name : undefined;
  return station?.name ?? kept ?? regionName(place.regionId, lang) ?? place.regionId;
}

/** The place, and how it was chosen, so that a guess never looks like a known location. */
export function placeLabel(
  place: HomePlace,
  lang: Language,
  stations: Station[] = [],
  reading?: PlaceReading,
): string {
  const words = dictionary[lang];
  if (place.kind === "malaysia") {
    const highest = regionName(reading?.station?.regionId, lang);
    return highest ? fill(words.highestInMalaysia, { place: highest }) : words.malaysia;
  }
  const name = placeName(place, lang, stations);
  if (place.kind === "region") {
    if (place.how === "guess") return fill(words.nearGuess, { place: name });
    if (place.how === "last") return fill(words.lastPlace, { place: name });
    return name;
  }
  if (place.how !== "nearest" || place.distanceKm === undefined) return name;
  return place.distanceKm < 1
    ? fill(words.nearestStationClose, { place: name })
    : fill(words.nearestStation, { place: name, km: Math.round(place.distanceKm) });
}
