import "server-only";
import type { Metadata } from "next";
import type { Snapshot } from "../lib/types";
import { dataMode } from "./data-mode";

/**
 * The address under which search engines may list the site, or null. Only the published live site
 * sets SITE_URL, so demo data, previews and local copies stay out of search results.
 */
export function listedSite(mode: Snapshot["mode"], address = process.env.SITE_URL): URL | null {
  const site = mode === "live" && address ? URL.parse(address) : null;
  return site?.protocol === "https:" ? site : null;
}

export function searchMetadata(): Metadata {
  const site = listedSite(dataMode());
  if (!site) return { robots: { index: false, follow: false } };
  const google = process.env.GOOGLE_SITE_VERIFICATION;
  return {
    metadataBase: site,
    // Next.js puts the path of each page here.
    alternates: { canonical: "./" },
    // WAQI does not allow stored readings to be passed on, and an old copy would mislead.
    robots: { index: true, follow: true, noarchive: true },
    ...(google && { verification: { google } }),
  };
}
