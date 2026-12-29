import "server-only";
import { getCloudflareContext } from "@opennextjs/cloudflare";
import { headers } from "next/headers";
import { regionFromCloudflare } from "@/lib/region-guess";

/** The visitor's likely region from Cloudflare's rough location, or null. */
export async function guessRegion(): Promise<string | null> {
  if (process.env.DATA_MODE === "demo") {
    // Local development has no Cloudflare data; the header exists only in demo mode.
    try {
      const test = (await headers()).get("x-jerebu-test-region");
      if (test) return regionFromCloudflare({ country: "MY", regionCode: test });
    } catch {
      // Outside a request there are no headers.
    }
  }
  try {
    const { cf } = getCloudflareContext();
    return regionFromCloudflare({ country: cf?.country, regionCode: cf?.regionCode });
  } catch {
    return null;
  }
}
