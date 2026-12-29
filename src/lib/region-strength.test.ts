import { describe, expect, it } from "vitest";
import type { LevelId } from "./levels";
import { levelCounts, type RegionReading } from "./region-readings";
import { REGIONS } from "./regions";
import { FADED, STEPPED_BACK, strengthsAt, strengthsFor } from "./region-strength";

const levels: Record<string, LevelId> = {
  perak: "unhealthy",
  kedah: "unhealthy",
  johor: "good",
  perlis: "none",
};

describe("how strongly each region is painted", () => {
  it("is full for every region while nothing is picked out", () => {
    expect(strengthsFor({ levels, lit: null, pointedId: null })).toEqual({
      perak: 1,
      kedah: 1,
      johor: 1,
      perlis: 1,
    });
  });

  it("fades the regions at other levels than the lit one", () => {
    expect(strengthsFor({ levels, lit: "unhealthy", pointedId: null })).toEqual({
      perak: 1,
      kedah: 1,
      johor: FADED,
      perlis: FADED,
    });
    expect(strengthsFor({ levels, lit: "none", pointedId: null })).toMatchObject({
      perlis: 1,
      perak: FADED,
    });
  });

  it("lets the other regions step back from the one that is pointed at", () => {
    expect(strengthsFor({ levels, lit: null, pointedId: "johor" })).toEqual({
      perak: STEPPED_BACK,
      kedah: STEPPED_BACK,
      johor: 1,
      perlis: STEPPED_BACK,
    });
  });

  it("shows a region that is pointed at in full, also when another level is lit", () => {
    expect(strengthsFor({ levels, lit: "good", pointedId: "perak" })).toEqual({
      perak: 1,
      kedah: FADED,
      johor: STEPPED_BACK,
      perlis: FADED,
    });
  });

  it("does not fade for the pointer beside an open region, but still for the key", () => {
    expect(strengthsFor({ levels, lit: null, pointedId: "johor", openId: "perak" })).toEqual(
      strengthsFor({ levels, lit: null, pointedId: null }),
    );
    expect(strengthsFor({ levels, lit: "good", pointedId: null, openId: "perak" })).toMatchObject({
      johor: 1,
      perak: FADED,
    });
  });
});

describe("the way from one strength to another", () => {
  it("starts at the old one, ends at the new one and lies between them on the way", () => {
    expect(strengthsAt({ a: 0 }, { a: 1 }, 0, 140).a).toBe(0);
    const middle = strengthsAt({ a: 0 }, { a: 1 }, 70, 140).a;
    expect(middle).toBeGreaterThan(0);
    expect(middle).toBeLessThan(1);
    expect(strengthsAt({ a: 0 }, { a: 1 }, 999, 140).a).toBe(1);
  });

  it("waits for a region's own delay", () => {
    const delays = { a: 100 };
    expect(strengthsAt({ a: 0, b: 0 }, { a: 1, b: 1 }, 100, 140, delays).a).toBe(0);
    expect(strengthsAt({ a: 0, b: 0 }, { a: 1, b: 1 }, 140, 140, delays).b).toBe(1);
    expect(strengthsAt({ a: 0 }, { a: 1 }, 240, 140, delays).a).toBe(1);
  });

  it("is there at once without a length, and for a region it has not painted before", () => {
    expect(strengthsAt({ a: 0 }, { a: 1 }, 0, 0).a).toBe(1);
    expect(strengthsAt({}, { a: FADED }, 0, 140).a).toBe(FADED);
  });
});

describe("the levels that regions have now", () => {
  const readings = (list: LevelId[]): RegionReading[] =>
    list.map((level, i) => ({ region: REGIONS[i], value: null, level, old: false }));

  it("go from the worst to the best, and regions without a level come last", () => {
    const counts = levelCounts(
      readings(["none", "good", "moderate", "good", "hazardous", "unhealthy", "very-unhealthy"]),
      "MY_IPU",
    );
    expect(counts).toEqual([
      { level: "hazardous", count: 1 },
      { level: "very-unhealthy", count: 1 },
      { level: "unhealthy", count: 1 },
      { level: "moderate", count: 1 },
      { level: "good", count: 2 },
      { level: "none", count: 1 },
    ]);
  });

  it("follow the levels of the live scale, and leave out those without a region", () => {
    expect(levelCounts(readings(["good", "sensitive", "good"]), "WAQI_AQI")).toEqual([
      { level: "sensitive", count: 1 },
      { level: "good", count: 2 },
    ]);
  });
});
