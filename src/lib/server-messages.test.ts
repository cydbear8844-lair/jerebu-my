import { readFileSync } from "node:fs";
import { describe, expect, it, vi } from "vitest";

vi.mock("server-only", () => ({}));

import { getSnapshot } from "../server/data";
import { DEMO_CLOCK } from "./demo-time";
import { serverMessage, unavailableReason } from "./server-messages";
import { createDemoWindField } from "./wind";

/** Every fixed message the server files can send, read from their source. */
function sentMessages() {
  const files = [
    "src/server/data.ts",
    "src/server/waqi.ts",
    "src/server/wind-provider.ts",
    "src/app/api/history/route.ts",
    "src/app/api/overview/route.ts",
    "src/app/api/wind/route.ts",
    "src/lib/use-wind.ts",
    "src/components/history.tsx",
  ];
  return files.flatMap((file) => {
    const source = readFileSync(file, "utf8");
    return [...source.matchAll(/"((?:[^"\\\n]|\\.)+[.])"/g)].map((match) => match[1]);
  });
}

describe("server messages in Malay", () => {
  it("has a translation for every fixed message in the server source", () => {
    const messages = sentMessages().filter((message) => /^[A-Z].* /.test(message));
    expect(messages.length).toBeGreaterThan(25);
    expect(messages.filter((message) => serverMessage(message, "bm").lang === "en")).toEqual([]);
  });
  it("translates the messages shown when data is unavailable", () => {
    for (const mode of ["live", undefined])
      expect(serverMessage(getSnapshot(undefined, mode).message, "bm").lang).toBe("ms");
  });
  it.each(["varied", "calm"] as const)("translates what the %s demo wind says", (pattern) => {
    const { model, resolution, attribution } = createDemoWindField(DEMO_CLOCK, pattern)!;
    for (const text of [model, resolution, attribution[0].name])
      expect(serverMessage(text, "bm").lang, text).toBe("ms");
  });
  it("keeps the values inside a translated message", () => {
    expect(serverMessage("Wind provider unavailable (HTTP 502).", "bm").text).toContain("HTTP 502");
    const live = (partial: string) =>
      serverMessage(
        `WAQI latest observations. 40 provider locations received; 3 failed; 2 outside or ambiguously assigned. 5 missing originating-agency credit; affected readings withheld. ${partial}Freshness uses a two-hour application policy, not a verified source cadence.`,
        "bm",
      );
    expect(live("").text).toMatch(/40 lokasi.*3 gagal.*2 di luar.*5 tanpa kredit/);
    expect(live("").text).not.toContain("separa");
    expect(
      live("Partial coverage: request limit or provider rejection stopped remaining candidates. ")
        .text,
    ).toContain("had permintaan");
    expect(
      live(
        "Partial coverage: request cancelled or hydration deadline reached; unfinished candidates remain unavailable. ",
      ).text,
    ).toContain("had masa dicapai");
  });
  it("leaves English alone and marks an unknown message as English", () => {
    expect(serverMessage("WAQI request failed.", "en").text).toBe("WAQI request failed.");
    expect(serverMessage("Something new.", "bm")).toEqual({ text: "Something new.", lang: "en" });
  });
});

describe("the reason live readings are unavailable", () => {
  it.each([
    ["WAQI rate limit reached; try again later.", "reasonBusy"],
    ["WAQI upstream request budget reached.", "reasonBusy"],
    [
      "Live request budget reached for this server process (six requests per minute). Try again after the current window expires.",
      "reasonBusy",
    ],
    ["Set DATA_MODE=demo to view clearly labelled synthetic data.", "reasonNotSetUp"],
    ["WAQI rejected the configured credential.", "reasonNotSetUp"],
    ["WAQI_MAX_REQUESTS must be an integer from 1 to 162.", "reasonNotSetUp"],
    [
      "Configure a private WAQI_API_TOKEN in .env.local to request live observations. No demo readings are substituted.",
      "reasonNotSetUp",
    ],
    ["WAQI request timed out or returned an invalid response.", "reasonNoAnswer"],
    ["WAQI request cancelled or hydration deadline reached.", "reasonNoAnswer"],
    ["Something new.", "reasonNoAnswer"],
  ])("sorts %j", (message, reason) => {
    expect(unavailableReason(message)).toBe(reason);
  });
});
