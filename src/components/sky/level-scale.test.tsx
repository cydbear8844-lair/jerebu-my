// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, expect, it } from "vitest";
import { scalePosition } from "@/lib/levels";
import { LevelScale } from "./level-scale";

afterEach(cleanup);
const levels = () =>
  [...screen.getByTestId("level-scale").querySelectorAll("[data-level]")].map((step) =>
    step.getAttribute("data-level"),
  );

it("has one step per WAQI level, with the marker at the value", () => {
  render(<LevelScale value={81} scale="WAQI_AQI" />);
  expect(levels()).toEqual([
    "good",
    "moderate",
    "sensitive",
    "unhealthy",
    "very-unhealthy",
    "hazardous",
  ]);
  expect(screen.getByTestId("level-marker").style.getPropertyValue("--at")).toBe(
    String(scalePosition(81, "WAQI_AQI")),
  );
});

it("has five steps on the Malaysian IPU scale", () => {
  render(<LevelScale value={81} scale="MY_IPU" />);
  expect(levels()).toEqual(["good", "moderate", "unhealthy", "very-unhealthy", "hazardous"]);
});

it("marks zero, which is a reading, but not a missing value", () => {
  const { rerender } = render(<LevelScale value={0} scale="WAQI_AQI" />);
  expect(screen.getByTestId("level-marker").style.getPropertyValue("--at")).toBe("0");
  rerender(<LevelScale value={null} scale="WAQI_AQI" />);
  expect(levels()).toHaveLength(6);
  expect(screen.queryByTestId("level-marker")).toBeNull();
});

it("shows nothing for a scale it does not know", () => {
  render(<LevelScale value={81} scale="unknown" />);
  expect(screen.queryByTestId("level-scale")).toBeNull();
});

it("leaves the level to the words beside it", () => {
  render(<LevelScale value={81} scale="WAQI_AQI" />);
  expect(screen.getByTestId("level-scale")).toHaveAttribute("aria-hidden", "true");
});
