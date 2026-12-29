import { readFileSync } from "node:fs";
import { expect, it } from "vitest";
import { regionFromCloudflare } from "./region-guess";

it("maps Cloudflare codes with and without the country prefix", () => {
  expect(regionFromCloudflare({ country: "MY", regionCode: "14" })).toBe("kuala-lumpur");
  expect(regionFromCloudflare({ country: "MY", regionCode: "MY-14" })).toBe("kuala-lumpur");
});

it.each([
  [{ country: "MY", regionCode: "1" }],
  [{ country: "MY", regionCode: "17" }],
  [{ country: "MY", regionCode: "00" }],
  [{ country: "MY", regionCode: 14 }],
  [{ country: "SG", regionCode: "01" }],
  [{ country: "SG", regionCode: "SG" }],
  [{ country: "MY" }],
  [{ regionCode: "14" }],
  [{}],
  [undefined],
])("gives no guess for %j", (cf) => {
  expect(regionFromCloudflare(cf)).toBeNull();
});

it("covers every region in the boundary file", () => {
  const geography = JSON.parse(readFileSync("public/data/malaysia-regions.geojson", "utf8"));
  const features = geography.features as { properties: { shapeISO: string; regionId: string } }[];
  expect(features).toHaveLength(16);
  for (const { properties } of features) {
    expect(regionFromCloudflare({ country: "MY", regionCode: properties.shapeISO })).toBe(
      properties.regionId,
    );
    expect(regionFromCloudflare({ country: "MY", regionCode: properties.shapeISO.slice(3) })).toBe(
      properties.regionId,
    );
  }
});
