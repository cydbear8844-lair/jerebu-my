import { afterEach, expect, it, vi } from "vitest";
import { generateMetadata as layout } from "@/app/layout";
import { generateMetadata as region } from "@/app/region/[slug]/page";
import { metadata as station } from "@/app/station/[stationId]/page";
import robots from "@/app/robots";
import sitemap from "@/app/sitemap";
import { REGIONS } from "@/lib/regions";
import { listedSite } from "./search-engines";

vi.mock("server-only", () => ({}));

const SITE = "https://jerebu.example";
const env = (mode: string, address: string) => {
  vi.stubEnv("DATA_MODE", mode);
  vi.stubEnv("SITE_URL", address);
};
afterEach(() => vi.unstubAllEnvs());

it("lists only a live site with an https address of its own", () => {
  expect(listedSite("live", SITE)?.origin).toBe(SITE);
  expect(listedSite("demo", SITE)).toBeNull();
  expect(listedSite("unconfigured", SITE)).toBeNull();
  for (const address of [undefined, "", "jerebu.example", "http://jerebu.example"])
    expect(listedSite("live", address)).toBeNull();
});

it("opens the pages of the live site, each at its own address and without a stored copy", () => {
  env("live", SITE);
  const { robots, alternates, metadataBase } = layout();
  expect(robots).toEqual({ index: true, follow: true, noarchive: true });
  expect(alternates).toEqual({ canonical: "./" });
  expect(String(metadataBase)).toBe(`${SITE}/`);
});

it.each([
  ["demo", SITE],
  ["live", ""],
])("keeps search engines out of %s with the address '%s'", (mode, address) => {
  env(mode, address);
  expect(layout()).toMatchObject({ robots: { index: false, follow: false } });
  expect(layout().alternates).toBeUndefined();
  expect(sitemap()).toEqual([]);
  expect(robots().sitemap).toBeUndefined();
});

it("shows Google's ownership code only where one is set", () => {
  env("live", SITE);
  vi.stubEnv("GOOGLE_SITE_VERIFICATION", "");
  expect(layout().verification).toBeUndefined();
  vi.stubEnv("GOOGLE_SITE_VERIFICATION", "code-from-google");
  expect(layout().verification).toEqual({ google: "code-from-google" });
});

it("keeps station pages out, because stations come and go", () => {
  expect(station.robots).toEqual({ index: false, follow: false });
});

it("names the main pages and every region in the sitemap", () => {
  env("live", SITE);
  const paths = sitemap().map(({ url }) => url.slice(SITE.length));
  expect(paths).toEqual([
    "/",
    "/map",
    "/places",
    "/about",
    "/privacy",
    "/support",
    ...REGIONS.map(({ slug }) => `/region/${slug}`),
  ]);
  expect(REGIONS).toHaveLength(16);
});

it("points to the sitemap and keeps crawlers from asking for data", () => {
  env("live", SITE);
  expect(robots()).toEqual({
    rules: { userAgent: "*", allow: "/", disallow: "/api/" },
    sitemap: `${SITE}/sitemap.xml`,
  });
});

it("describes each region in words that hold without its readings", async () => {
  const texts = await Promise.all(
    REGIONS.map(
      async ({ slug }) => (await region({ params: Promise.resolve({ slug }) })).description,
    ),
  );
  expect(new Set(texts).size).toBe(16);
  REGIONS.forEach(({ name }, i) => {
    expect(texts[i]).toContain(`Air quality in ${name}`);
    expect(texts[i]).toContain("Not official IPU readings.");
  });
});
