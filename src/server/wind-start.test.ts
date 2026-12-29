import { afterEach, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
import { windStartsOn } from "./wind-start";

afterEach(() => vi.unstubAllEnvs());

it("starts the wind by itself in the demo, and with live readings only when it is set so", () => {
  expect(windStartsOn("demo", undefined)).toBe(true);
  expect(windStartsOn("live", "on")).toBe(true);
  for (const setting of [undefined, "", "ON", "true", "off"])
    expect(windStartsOn("live", setting), String(setting)).toBe(false);
  expect(windStartsOn("unconfigured", "on")).toBe(false);
});

it("reads its setting from the server", () => {
  vi.stubEnv("WIND_START", "on");
  expect(windStartsOn("live")).toBe(true);
  vi.stubEnv("WIND_START", "off");
  expect(windStartsOn("live")).toBe(false);
});
