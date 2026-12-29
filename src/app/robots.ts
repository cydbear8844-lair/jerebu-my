import type { MetadataRoute } from "next";
import { dataMode } from "@/server/data-mode";
import { listedSite } from "@/server/search-engines";

export const dynamic = "force-dynamic";

/**
 * Pages of a site that is not listed say so themselves. Closing them here would keep a crawler from
 * reading that. The data routes stay closed: each call can cost a request to a provider.
 */
export default function robots(): MetadataRoute.Robots {
  const site = listedSite(dataMode());
  return {
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    ...(site && { sitemap: new URL("/sitemap.xml", site).href }),
  };
}
