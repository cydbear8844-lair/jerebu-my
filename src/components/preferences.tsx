"use client";

import { useSyncExternalStore } from "react";
import { read, subscribe, write } from "@/lib/browser-storage";
import { dictionary, type Language, type TranslationKey } from "@/lib/i18n";
import { LANGUAGE_KEY } from "@/lib/storage-keys";
import { visitStore } from "@/lib/visit-store";

export { read, subscribe, write };

const languageStore = visitStore(LANGUAGE_KEY);
const savedStore = visitStore("jerebu-saved");

export function usePreferences() {
  const storedLanguage = useSyncExternalStore(
    subscribe,
    () => languageStore.read("en"),
    () => "en",
  );
  const storedSaved = useSyncExternalStore(
    subscribe,
    () => savedStore.read("[]"),
    () => "[]",
  );
  const lang: Language = storedLanguage === "bm" ? "bm" : "en";
  let saved: string[] = [];
  try {
    const parsed: unknown = JSON.parse(storedSaved);
    if (Array.isArray(parsed))
      saved = [...new Set(parsed.filter((item): item is string => typeof item === "string"))];
  } catch {
    /* Ignore malformed browser preferences. */
  }
  return {
    lang,
    saved,
    t: (key: TranslationKey) => dictionary[lang][key],
    setLanguage: (value: Language) => languageStore.write(value),
    toggleSaved: (id: string) =>
      savedStore.write(
        JSON.stringify(saved.includes(id) ? saved.filter((value) => value !== id) : [...saved, id]),
      ),
  };
}
