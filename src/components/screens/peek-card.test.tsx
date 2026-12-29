// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it } from "vitest";
import { hoursBefore, NOON, testSnapshot } from "@/components/test-snapshots";
import { REGIONS } from "@/lib/regions";
import { PeekCard } from "./peek-card";

const region = (id: string) => REGIONS.find((item) => item.id === id)!;
const SNAPSHOT = testSnapshot("demo", [
  ["Batu Pahat", "johor", 31],
  ["Kluang", "johor", 49, hoursBefore(1)],
  ["Muar", "johor", null],
  ["Kota Bharu", "kelantan", 80, hoursBefore(30)],
]);
const lines = (id: string, snapshot = SNAPSHOT) => {
  render(<PeekCard region={region(id)} snapshot={snapshot} />);
  return screen.getByTestId("peek-card");
};

beforeEach(() => localStorage.clear());
afterEach(cleanup);

it("tells the highest reading, its level, its time and how many stations report", () => {
  const card = lines("johor");
  expect(card).toHaveTextContent(
    /^Johor ?49 IPU ?Good ?2 of 3 stations reporting ?Highest reading: 11:00 ?Press to open$/,
  );
  // The plate that it lies in has all of this as its name.
  expect(card).toHaveAttribute("aria-hidden", "true");
  expect(card).toHaveAttribute("data-level", "good");
});

it("says so in Malay", () => {
  localStorage.setItem("jerebu-language", "bm");
  expect(lines("johor")).toHaveTextContent(
    /^Johor ?49 IPU ?Baik ?2 daripada 3 stesen melaporkan ?Bacaan tertinggi: 11:00 ?Tekan untuk buka$/,
  );
});

it.each(["kelantan", "perlis"])("has no number for %s, which has no current reading", (id) => {
  const card = lines(id);
  expect(card).toHaveTextContent(/No reading right now ?Press to open$/);
  expect(card.textContent).not.toMatch(/\d/);
});

it("gives the unit of the live readings", () => {
  const live = testSnapshot("live", [["Muar", "johor", 58, NOON]]);
  expect(lines("johor", live)).toHaveTextContent(/58 AQI ?Moderate/);
});
