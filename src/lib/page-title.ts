"use client";

import { useEffect } from "react";
import { dictionary, type Language, type TranslationKey } from "./i18n";
import { getRegion } from "./regions";

/** The headings of the pages with a title of their own. The metadata of each page has the same. */
const TITLES: Record<string, TranslationKey | undefined> = {
  "/": "siteTitle",
  "/map": "map",
  "/places": "places",
  "/about": "howThisWorks",
  "/privacy": "privacy",
  "/support": "supportProject",
};

function pageTitle(path: string, lang: Language) {
  const slug = /^\/region\/([^/]+)$/.exec(path)?.[1];
  const region = slug && getRegion(slug);
  // Only the readings know the name of a station, and they come later.
  const key = path.startsWith("/station/") ? "station" : (TITLES[path] ?? "pageNotFound");
  // The region names are the same in English and Malay.
  return `${region ? region.name : dictionary[lang][key]} | JEREBU / MY`;
}

/** Keeps the tab in the language of the page. The server sends every title in English. */
export function usePageTitle(path: string, lang: Language) {
  useEffect(() => {
    const title = pageTitle(path, lang);
    const correct = () => {
      if (document.title !== title) document.title = title;
    };
    correct();
    // Next.js brings the English title of a page in its own time, which can be after this.
    const observer = new MutationObserver(correct);
    observer.observe(document.head, { childList: true, subtree: true, characterData: true });
    return () => observer.disconnect();
  }, [path, lang]);
}
