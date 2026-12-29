// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { Suspense, type ComponentProps } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { SnapshotGate } from "@/components/snapshot-gate";
import {
  hoursBefore,
  KL_READINGS,
  NOON,
  testSnapshot,
  type TestReading,
} from "@/components/test-snapshots";
import { LEVELS, type LevelId } from "@/lib/levels";
import { readingFor, type HomePlace } from "@/lib/place";
import type { Snapshot } from "@/lib/types";
import { ReadingBlock } from "./reading-block";

const router = vi.hoisted(() => ({ refresh: vi.fn() }));
vi.mock("next/navigation", () => ({ useRouter: () => router }));
vi.mock("@/lib/reachable", () => ({ siteReachable: vi.fn(async () => false) }));

const live = testSnapshot("live", KL_READINGS);
const kl = { kind: "region", regionId: "kuala-lumpur", how: "chosen" } as const;
const cheras = { kind: "station", regionId: "kuala-lumpur", stationId: "cheras" } as const;

/** The gate holds `gate`; the block may be given a later view of the same readings. */
async function show(
  place: HomePlace,
  snapshot: Snapshot = live,
  gate = snapshot,
  more: Partial<ComponentProps<typeof ReadingBlock>> = {},
) {
  const promise = Promise.resolve(gate);
  await act(async () => {
    render(
      <Suspense>
        <SnapshotGate promise={promise}>
          <ReadingBlock
            place={place}
            reading={readingFor(place, snapshot)}
            snapshot={snapshot}
            heading="h1"
            {...more}
          />
        </SnapshotGate>
      </Suspense>,
    );
  });
  return screen.getByTestId("reading");
}
const heading = () => screen.getByRole("heading", { level: 1 });

beforeEach(() => {
  localStorage.clear();
  vi.stubGlobal(
    "fetch",
    vi.fn(async () => ({ ok: false }) as Response),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("how the place was chosen", () => {
  const cases: [string, HomePlace, string, string][] = [
    [
      "guess",
      { ...kl, how: "guess" },
      "Probably near you: Kuala Lumpur",
      "Mungkin berdekatan anda: Kuala Lumpur",
    ],
    [
      "exact location",
      { ...cheras, how: "nearest", distanceKm: 3.2 },
      "Nearest station: Cheras, 3 km away",
      "Stesen terdekat: Cheras, 3 km dari anda",
    ],
    [
      "exact location beside a station",
      { ...cheras, how: "nearest", distanceKm: 0.4 },
      "Nearest station: Cheras, under 1 km away",
      "Stesen terdekat: Cheras, kurang daripada 1 km dari anda",
    ],
    [
      "last place",
      { ...kl, how: "last" },
      "Last place: Kuala Lumpur",
      "Tempat terakhir: Kuala Lumpur",
    ],
    ["chosen region", { ...kl, regionId: "selangor" }, "Selangor", "Selangor"],
    ["chosen station", { ...cheras, how: "chosen" }, "Cheras", "Cheras"],
    [
      "Malaysia",
      { kind: "malaysia" },
      "Highest in Malaysia now: Kuala Lumpur",
      "Tertinggi di Malaysia sekarang: Kuala Lumpur",
    ],
  ];
  it.each(cases)("%s, in English and Malay", async (_, place, en, bm) => {
    await show(place);
    expect(heading()).toHaveTextContent(new RegExp(`^${en}$`));
    cleanup();
    localStorage.setItem("jerebu-language", "bm");
    await show(place);
    expect(heading()).toHaveTextContent(new RegExp(`^${bm}$`));
  });

  it("offers to change a guess, and only a guess", async () => {
    await show({ ...kl, how: "guess" });
    expect(screen.getByRole("link", { name: "Not right? Change place" })).toHaveAttribute(
      "href",
      "/places",
    );
    cleanup();
    await show({ ...kl, how: "last" });
    expect(screen.queryByRole("link", { name: /Change place/ })).toBeNull();
    cleanup();
    localStorage.setItem("jerebu-language", "bm");
    await show({ ...kl, how: "guess" });
    expect(screen.getByRole("link", { name: "Bukan di sini? Tukar tempat" })).toBeVisible();
  });

  it("links to the place's own page where it is asked to", async () => {
    await show(kl);
    expect(screen.queryByRole("link", { name: /^See/ })).toBeNull();
    cleanup();
    await show({ ...kl, how: "guess" }, live, live, { seeLink: true });
    expect(screen.getByRole("link", { name: "See Kuala Lumpur" })).toHaveAttribute(
      "href",
      "/region/kuala-lumpur",
    );
    expect(screen.getByRole("link", { name: "Not right? Change place" })).toBeVisible();
    cleanup();
    localStorage.setItem("jerebu-language", "bm");
    await show({ ...cheras, how: "nearest", distanceKm: 3 }, live, live, { seeLink: true });
    expect(screen.getByRole("link", { name: "Lihat Cheras" })).toHaveAttribute(
      "href",
      "/station/cheras",
    );
    cleanup();
    await show({ kind: "malaysia" }, live, live, { seeLink: true });
    expect(screen.queryByRole("link", { name: /^Lihat/ })).toBeNull();
  });

  it("uses the heading level it is given", async () => {
    const promise = Promise.resolve(live);
    await act(async () => {
      render(
        <Suspense>
          <SnapshotGate promise={promise}>
            <ReadingBlock place={kl} reading={readingFor(kl, live)} snapshot={live} heading="h2" />
          </SnapshotGate>
        </Suspense>,
      );
    });
    expect(screen.getByRole("heading", { level: 2, name: "Kuala Lumpur" })).toBeVisible();
    expect(screen.queryByRole("heading", { level: 1 })).toBeNull();
  });
});

describe("a current reading", () => {
  it("gives the level, number, unit, one advice line and where the number is from", async () => {
    const block = await show(kl);
    expect(screen.getByText("Moderate")).toBeVisible();
    expect(screen.getByTestId("reading-value")).toHaveTextContent(/^81 AQI$/);
    expect(screen.getByTestId("level-marker")).toBeInTheDocument();
    expect(screen.getByText("It's a good day to be active outside.")).toBeVisible();
    expect(block).not.toHaveTextContent("Unusually sensitive people");
    expect(block).toHaveTextContent("Highest of 3 stations reporting: Cheras, 10:00");
    expect(block).not.toHaveTextContent("IPU");
  });

  it("does the same in Malay", async () => {
    localStorage.setItem("jerebu-language", "bm");
    const block = await show(kl);
    expect(screen.getByText("Sederhana")).toBeVisible();
    expect(screen.getByText("Hari yang baik untuk aktif di luar.")).toBeVisible();
    expect(block).toHaveTextContent("Tertinggi daripada 3 stesen yang melaporkan: Cheras, 10:00");
  });

  it("does not compare a single station with others", async () => {
    const block = await show({ ...kl, regionId: "selangor" });
    expect(block).toHaveTextContent("1 station reporting: Klang, 10:00");
    expect(block).not.toHaveTextContent("Highest of");
  });

  it("counts regions for Malaysia and gives only the time for a station", async () => {
    expect(await show({ kind: "malaysia" })).toHaveTextContent(
      "Highest of 2 regions with a reading: Cheras, 10:00",
    );
    cleanup();
    const block = await show({ ...cheras, how: "chosen" });
    expect(block).toHaveTextContent("Measured at 10:00");
    expect(block).not.toHaveTextContent("Highest of");
  });

  it("says that a nearest station is not the visitor's own position, and only then", async () => {
    const note = "This is a station reading, not a reading at your location.";
    expect(await show({ ...cheras, how: "nearest", distanceKm: 3 })).toHaveTextContent(note);
    cleanup();
    expect(await show({ ...cheras, how: "chosen" })).not.toHaveTextContent(note);
    cleanup();
    localStorage.setItem("jerebu-language", "bm");
    expect(await show({ ...cheras, how: "nearest", distanceKm: 3 })).toHaveTextContent(
      "Ini ialah bacaan stesen, bukan bacaan di lokasi anda.",
    );
  });

  it("treats zero as a reading", async () => {
    await show(kl, testSnapshot("live", [["Cheras", "kuala-lumpur", 0]]));
    expect(screen.getByText("Good")).toBeVisible();
    expect(screen.getByTestId("reading-value")).toHaveTextContent(/^0 AQI$/);
  });

  it("names the longest level in both languages", async () => {
    const snapshot = testSnapshot("live", [["Cheras", "kuala-lumpur", 125]]);
    await show(kl, snapshot);
    expect(screen.getByText("Unhealthy for sensitive groups")).toBeVisible();
    cleanup();
    localStorage.setItem("jerebu-language", "bm");
    await show(kl, snapshot);
    expect(screen.getByText("Tidak sihat untuk kumpulan sensitif")).toBeVisible();
  });
});

describe("an example of a level", () => {
  const example = (level: LevelId | null) => ({ level, show: vi.fn(), end: vi.fn() });
  const slider = () => screen.queryByRole("slider");
  /** The numbers in what can be read during an example. */
  const numbers = (block: HTMLElement) =>
    [...block.querySelectorAll(".reading-example")].flatMap((lines) =>
      (lines.textContent!.match(/\d+/g) ?? []).map(Number),
    );

  it("is offered under the scale of a reading, and changes nothing by itself", async () => {
    const block = await show(kl, live, live, { example: example(null) });
    expect(slider()).toHaveAccessibleName("See how each level looks");
    expect(screen.getByText("Moderate")).toBeVisible();
    expect(screen.getByTestId("reading-value")).toBeVisible();
    expect(block).not.toHaveTextContent("Example");
    expect(block.querySelector("[data-behind]")).toBeNull();
  });

  it("reads as an example, with the real reading in one line", async () => {
    const block = await show(kl, live, live, { example: example("hazardous") });
    expect(screen.getByText("Example, not a reading")).toBeVisible();
    expect(screen.getByText("Hazardous")).toBeVisible();
    expect(screen.getByText("above 300")).toBeVisible();
    expect(screen.getByText("Your reading: Kuala Lumpur, Moderate, 81 AQI")).toBeVisible();
    expect(screen.getByText("Moderate").closest("[data-behind]")).not.toBeNull();
    expect(screen.getByTestId("reading-value").closest("[data-behind]")).not.toBeNull();
    expect(screen.getByText(/^Highest of 3/).closest("[data-behind]")).not.toBeNull();
    // Still the name of the page for a screen reader.
    expect(heading()).toHaveTextContent("Kuala Lumpur");
    expect(block.querySelectorAll(".reading-real[data-behind]")).toHaveLength(2);
  });

  it("speaks Malay", async () => {
    localStorage.setItem("jerebu-language", "bm");
    await show(kl, live, live, { example: example("unhealthy") });
    expect(slider()).toHaveAccessibleName("Lihat rupa setiap tahap");
    expect(slider()).toHaveAttribute("aria-valuetext", "Tidak Sihat, 151 hingga 200, contoh");
    expect(screen.getByText("Contoh, bukan bacaan")).toBeVisible();
    expect(screen.getByText("Bacaan anda: Kuala Lumpur, Sederhana, 81 AQI")).toBeVisible();
    expect(screen.getByRole("button", { name: "Kembali ke bacaan" })).toBeVisible();
  });

  it("names the highest place for Malaysia as a whole, which is not the visitor's", async () => {
    await show({ kind: "malaysia" }, live, live, { example: example("good") });
    expect(
      screen.getByText("Highest in Malaysia now: Kuala Lumpur, Moderate, 81 AQI"),
    ).toBeVisible();
  });

  it.each(LEVELS.filter((level) => level !== "none"))(
    "holds no number for %s but the reading and the limits of the level",
    async (level) => {
      const allowed = [0, 50, 51, 100, 101, 150, 151, 200, 201, 300, 81];
      const found = numbers(await show(kl, live, live, { example: example(level) }));
      expect(found).toContain(81);
      expect(found.length).toBeGreaterThan(1);
      expect(found.filter((number) => !allowed.includes(number))).toEqual([]);
    },
  );

  it("is not offered without a reading", async () => {
    const gone = testSnapshot("live", [["Cheras", "kuala-lumpur", null]]);
    await show(kl, gone, gone, { example: example(null) });
    expect(slider()).toBeNull();
  });
});

describe("no current reading", () => {
  const old: TestReading[] = [
    ["Cheras", "kuala-lumpur", 81, hoursBefore(5)],
    ["Klang", "selangor", 33],
  ];
  it("says so, with the last reading and no level word, marker or advice", async () => {
    const block = await show(kl, testSnapshot("live", old));
    expect(screen.getByText("No reading right now")).toBeVisible();
    expect(screen.getByText("Last reading: 81 at 07:00, Cheras")).toBeVisible();
    expect(block).not.toHaveTextContent(/Moderate|active outside|Highest of|Unavailable/);
    expect(screen.queryByTestId("reading-value")).toBeNull();
    expect(screen.queryByTestId("level-marker")).toBeNull();
    cleanup();
    localStorage.setItem("jerebu-language", "bm");
    await show(kl, testSnapshot("live", old));
    expect(screen.getByText("Tiada bacaan buat masa ini")).toBeVisible();
    expect(screen.getByText("Bacaan terakhir: 81 pada 07:00, Cheras")).toBeVisible();
  });

  it("gives the date of a last reading from another day", async () => {
    await show(kl, testSnapshot("live", [["Cheras", "kuala-lumpur", 81, hoursBefore(29)]]));
    expect(screen.getByText("Last reading: 81 at 20 Dec, 07:00, Cheras")).toBeVisible();
  });

  it("leaves the last reading out when there is none", async () => {
    const block = await show(kl, testSnapshot("live", [["Cheras", "kuala-lumpur", null]]));
    expect(screen.getByText("No reading right now")).toBeVisible();
    expect(block).not.toHaveTextContent("Last reading");
  });

  it("offers to get the latest readings, and says when that fails, in live mode only", async () => {
    const none = (mode: "live" | "demo") => testSnapshot(mode, [["Klang", "selangor", 33]]);
    await show(kl, none("live"));
    const button = screen.getByRole("button", { name: "Get the latest readings" });
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("status")).toHaveTextContent(/so these readings were kept/);
    cleanup();
    await show(kl, none("demo"));
    expect(screen.queryByRole("button")).toBeNull();
    cleanup();
    await show(kl);
    expect(screen.queryByRole("button")).toBeNull();
  });

  it("does not name a highest place in Malaysia when nothing reports", async () => {
    await show({ kind: "malaysia" }, testSnapshot("live", []));
    expect(heading()).toHaveTextContent(/^Malaysia$/);
    expect(screen.getByText("No reading right now")).toBeVisible();
  });
});

describe("where the reading comes from", () => {
  it("credits WAQI in live mode with the time of retrieval, not the present time", async () => {
    const later = { ...live, asOf: new Date(Date.parse(NOON) + 40 * 60_000).toISOString() };
    const block = await show({ ...kl, how: "chosen" }, later, live);
    expect(block).toHaveTextContent("Retrieved 21 Dec 2026, 12:00 MYT");
    expect(block).toHaveTextContent(/unvalidated/i);
    expect(screen.getByRole("link", { name: "World Air Quality Index project" })).toHaveAttribute(
      "href",
      "https://waqi.info/",
    );
    expect(screen.getByText(/Agency without a link/).closest("a")).toBeNull();
    expect(block).not.toHaveTextContent(/demo/i);
    cleanup();
    localStorage.setItem("jerebu-language", "bm");
    expect(await show(kl)).toHaveTextContent(/Diperoleh 21 Dis 2026, 12:00 MYT.*belum disahkan/);
  });

  it("lists the sources under a label, in English and Malay", async () => {
    for (const [lang, name] of [
      ["en", "Data attribution:"],
      ["bm", "Atribusi data:"],
    ]) {
      localStorage.setItem("jerebu-language", lang);
      await show(kl);
      const sources = within(screen.getByRole("list", { name })).getAllByRole("listitem");
      expect(sources.map((source) => source.textContent)).toEqual([
        "World Air Quality Index project",
        "Agency without a link",
      ]);
      cleanup();
    }
  });

  it("can name the sources in one line of text, for a page that links them elsewhere", async () => {
    expect(await show(kl, live, live, { sources: "names" })).toHaveTextContent(
      "Data: World Air Quality Index project, Agency without a link. Unvalidated. Retrieved 21 Dec 2026, 12:00 MYT.",
    );
    expect(screen.queryByRole("link")).toBeNull();
    cleanup();
    localStorage.setItem("jerebu-language", "bm");
    expect(await show(kl, live, live, { sources: "names" })).toHaveTextContent(
      "Data: World Air Quality Index project, Agency without a link. Belum disahkan. Diperoleh 21 Dis 2026, 12:00 MYT.",
    );
  });

  it("keeps the credit when there is no current reading", async () => {
    const block = await show(kl, testSnapshot("live", [["Klang", "selangor", 33]]));
    expect(block).toHaveTextContent(/unvalidated/i);
    expect(screen.getByRole("link", { name: "World Air Quality Index project" })).toBeVisible();
  });

  it("labels demo mode first, with the Malaysian scale and without EPA advice", async () => {
    const block = await show(kl, testSnapshot("demo", KL_READINGS));
    expect(block.textContent).toMatch(/^Demo: simulated readings/);
    expect(screen.getByTestId("reading-value")).toHaveTextContent(/^81 IPU$/);
    expect(block).not.toHaveTextContent(/active outside|unvalidated|WAQI|AQI/);
    cleanup();
    localStorage.setItem("jerebu-language", "bm");
    expect((await show(kl, testSnapshot("demo", KL_READINGS))).textContent).toMatch(
      /^Demo: bacaan simulasi/,
    );
  });
});
