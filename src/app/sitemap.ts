import type { MetadataRoute } from "next";
import { REGIONS } from "@/lib/regions";
import { dataMode } from "@/server/data-mode";
import { listedSite } from "@/server/search-engines";

export const dynamic = "force-dynamic";

const PAGES = ["/", "/map", "/places", "/about", "/privacy", "/support"];

export default function sitemap(): MetadataRoute.Sitemap {
  const site = listedSite(dataMode());
  if (!site) return [];
  return [...PAGES, ...REGIONS.map(({ slug }) => `/region/${slug}`)].map((path) => ({
    url: new URL(path, site).href,
  }));
}
