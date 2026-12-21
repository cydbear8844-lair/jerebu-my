import { readFileSync } from "node:fs";
import type { FeatureCollection, Geometry } from "geojson";
import { describe, expect, it } from "vitest";
import { landRows } from "./land-rows";
import { pointInMalaysia } from "./nearest-station";
import { REGIONS } from "./regions";

const geography = JSON.parse(
  readFileSync("public/data/malaysia-regions.geojson", "utf8"),
) as FeatureCollection<Geometry, { regionId: string }>;

describe("landRows", () => {
  it("agrees with the full boundary check across the country", () => {
    const regionAt = landRows(geography);
    const differences: string[] = [];
    let onLand = 0;
    for (let latitude = 0.5; latitude <= 7.5; latitude += 0.25)
      for (let longitude = 99.5; longitude <= 119.5; longitude += 0.17) {
        const expected =
          geography.features.find((feature) =>
            pointInMalaysia([longitude, latitude], { ...geography, features: [feature] }),
          )?.properties.regionId ?? null;
        if (expected) onLand++;
        if (regionAt(longitude, latitude, 6) !== expected)
          differences.push(`${longitude},${latitude}`);
      }
    expect(onLand).toBeGreaterThan(300);
    expect(differences).toEqual([]);
  });
  it("finds every region at its centre, enclaves included", () => {
    const regionAt = landRows(geography);
    for (const { id, center } of REGIONS) expect(regionAt(center[0], center[1], 12)).toBe(id);
  });
  it("returns null at sea", () => {
    expect(landRows(geography)(107, 4, 6)).toBeNull();
  });
});
