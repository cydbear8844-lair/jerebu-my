import { expect, it } from "vitest";
import { hoursBefore, NOON, testSnapshot, type TestReading } from "@/components/test-snapshots";
import { freshStations, newlyRead } from "./new-readings";

const at = (hours: number, readings: TestReading[]) =>
  testSnapshot("live", readings, { asOf: hoursBefore(hours) });

it("counts a station as current only while its reading is", () => {
  const snapshot = testSnapshot("live", [
    ["Klang", "selangor", 80],
    ["Ipoh", "perak", 0],
    ["Muar", "johor", 60, hoursBefore(4)],
    ["Kangar", "perlis", null],
  ]);
  expect(freshStations(snapshot)).toEqual(new Set(["klang", "ipoh"]));
});

it("finds the stations with a later current reading, and only those", () => {
  const before = testSnapshot("live", [
    ["Klang", "selangor", 80, hoursBefore(2)],
    ["Ipoh", "perak", 40, hoursBefore(2)],
    ["Muar", "johor", 60, hoursBefore(9)],
    ["Kangar", "perlis", 30, hoursBefore(2)],
    ["Kuching", "sarawak", 30, hoursBefore(9)],
  ]);
  const after = testSnapshot("live", [
    ["Klang", "selangor", 80, hoursBefore(1)],
    ["Ipoh", "perak", 45, hoursBefore(2)],
    // Later than before, and still too old to be current.
    ["Muar", "johor", 60, hoursBefore(5)],
    ["Kangar", "perlis", null, hoursBefore(1)],
    ["Kuching", "sarawak", 35, hoursBefore(1)],
    ["Tawau", "sabah", 20, hoursBefore(1)],
  ]);
  expect(newlyRead(before, after)).toEqual(new Set(["klang", "kuching", "tawau"]));
  expect(newlyRead(after, before)).toEqual(new Set());
});

it("finds nothing new in readings that have only grown older", () => {
  const readings: TestReading[] = [["Klang", "selangor", 80, hoursBefore(3)]];
  expect(newlyRead(at(1, readings), testSnapshot("live", readings, { asOf: NOON }))).toEqual(
    new Set(),
  );
});
