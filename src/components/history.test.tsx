// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DEMO_START } from "@/lib/demo-time";
import type { Station } from "@/lib/types";
import { CurrentObservationsNote, History } from "./history";

vi.mock("./history-chart", () => ({
  HistoryChart: ({ points, label }: { points: unknown[]; label: string }) => (
    <p role="img" aria-label={label}>
      {points.length} points
    </p>
  ),
}));

const NOON = "2026-09-21T04:00:00.000Z";
const at = (hoursBefore: number) =>
  new Date(Date.parse(NOON) - hoursBefore * 3_600_000).toISOString();
const stations: Station[] = ["Selangor A", "Selangor B"].map((name) => ({
  id: name.toLowerCase().replace(" ", "-"),
  name,
  regionId: "selangor",
  coordinates: [101.5, 3],
}));
let points: { observedAt: string; value: number | null }[];
let failure: string | null;

/** What the page asked the server for, last first. */
const asked = () =>
  vi
    .mocked(fetch)
    .mock.calls.map(([url]) =>
      Object.fromEntries(new URL(String(url), "http://localhost").searchParams),
    )
    .reverse();
async function open(asOf = NOON, shown = stations) {
  let view!: ReturnType<typeof render>;
  const page = (time: string, first = "selangor-b") => (
    <History stations={shown} initialStationId={first} asOf={time} />
  );
  await act(async () => {
    view = render(page(asOf));
  });
  return {
    moveTo: (time: string, first?: string) => act(async () => view.rerender(page(time, first))),
  };
}
const press = (name: string) =>
  act(async () => fireEvent.click(screen.getByRole("button", { name })));

beforeEach(() => {
  localStorage.clear();
  points = [
    { observedAt: at(3), value: 0 },
    { observedAt: at(2), value: null },
    { observedAt: at(1), value: 120 },
    { observedAt: at(0), value: 80 },
  ];
  failure = null;
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      const query = new URL(input, "http://localhost").searchParams;
      return failure
        ? Response.json({ error: failure }, { status: 400 })
        : Response.json({
            points,
            sourceId: "demo-mys-ipu",
            indexScale: "MY_IPU",
            start: query.get("start"),
            end: query.get("end"),
          });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe("the period", () => {
  it("is the 24 hours up to the time shown, in words and not with a dash", async () => {
    await open();
    expect(asked()).toEqual([{ stationId: "selangor-b", start: at(24), end: at(0) }]);
    expect(screen.getByText(/20 Sept 2026, 12:00 to 21 Sept 2026, 12:00 MYT/)).toBeVisible();
    expect(screen.getByTestId("tile-history")).not.toHaveTextContent("–");
  });

  it("can be 7 or 30 days, but does not start before the demo does", async () => {
    const view = await open();
    await press("7d");
    expect(asked()[0]).toMatchObject({ start: at(168), end: at(0) });
    expect(screen.getByRole("button", { name: "7d" })).toHaveAttribute("aria-pressed", "true");
    await press("30d");
    expect(asked()[0]).toMatchObject({ start: at(720), end: at(0) });
    // 30 days before this time is 5 hours before the demo starts.
    await view.moveTo(at(5));
    expect(asked()[0]).toMatchObject({ start: DEMO_START, end: at(5) });
  });

  it("has the same short names in Malay as the timeline of the map", async () => {
    localStorage.setItem("jerebu-language", "bm");
    await open();
    const names = within(screen.getByRole("group", { name: "Sejarah" })).getAllByRole("button");
    expect(names.map((button) => button.textContent)).toEqual(["24j", "7h", "30h", "Tersuai"]);
    await press("7h");
    expect(asked()[0]).toMatchObject({ start: at(168), end: at(0) });
  });

  it("can be the visitor's own, in Malaysian time", async () => {
    await open();
    await press("Custom");
    // Starts from the period that was shown.
    expect(screen.getByLabelText("From (MYT)")).toHaveValue("2026-09-20T12:00");
    expect(screen.getByLabelText("To (MYT)")).toHaveValue("2026-09-21T12:00");
    fireEvent.change(screen.getByLabelText("From (MYT)"), {
      target: { value: "2026-09-21T09:00" },
    });
    fireEvent.change(screen.getByLabelText("To (MYT)"), { target: { value: "2026-09-21T11:00" } });
    await press("Apply range");
    expect(asked()[0]).toMatchObject({ start: at(3), end: at(1) });
    // The answer holds a later point, which is outside the period.
    await screen.findByRole("img");
    expect(screen.getByRole("img")).toHaveTextContent("3 points");
  });

  it("is refused when it ends before it starts, without losing the chart", async () => {
    await open();
    await press("Custom");
    fireEvent.change(screen.getByLabelText("To (MYT)"), { target: { value: "2026-09-19T11:00" } });
    await press("Apply range");
    expect(screen.getByRole("alert")).toHaveTextContent("Start must be before end.");
    expect(await screen.findByRole("img")).toBeVisible();
    expect(asked()).toHaveLength(1);
  });

  it("follows the station the page shows until the visitor picks one", async () => {
    const view = await open();
    await view.moveTo(at(2), "selangor-a");
    expect(screen.getByLabelText("Selected station")).toHaveValue("selangor-a");
    expect(asked()[0]).toMatchObject({ stationId: "selangor-a", end: at(2) });
    fireEvent.change(screen.getByLabelText("Selected station"), {
      target: { value: "selangor-b" },
    });
    await view.moveTo(at(1), "selangor-a");
    expect(asked()[0]).toMatchObject({ stationId: "selangor-b", end: at(1) });
  });

  it("never reaches past the demo's time after that has moved back", async () => {
    const view = await open();
    await press("Custom");
    await press("Apply range");
    await view.moveTo(at(2));
    expect(asked()[0]).toMatchObject({ end: at(2) });
    // The server's answer still has the later points.
    await waitFor(() => expect(screen.getByRole("img")).toHaveTextContent("2 points"));
    expect(screen.getByText(/to 21 Sept 2026, 10:00 MYT/)).toBeVisible();
  });
});

describe("the readings", () => {
  it("name the station, count the gaps and give the peak", async () => {
    await open();
    expect(await screen.findByRole("img")).toHaveAccessibleName(
      "Selangor B. Simulated hourly observations. 3 of 4 hourly observations available. Gaps are missing observations. Lines do not bridge them.",
    );
    expect(screen.getByText(/Selected-period peak:/)).toHaveTextContent(
      "Selected-period peak: 120 IPU, 21 Sept 2026, 11:00",
    );
  });

  it("are all in the table, where a missing value is not zero", async () => {
    await open();
    await press("View data table");
    expect(screen.queryByRole("img")).toBeNull();
    const table = screen.getByRole("table", {
      name: "Simulated hourly observations: Selangor B",
    });
    expect(
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => [...row.children].map((cell) => cell.textContent)),
    ).toEqual([
      ["21 Sept 2026, 09:00", "0", "Good"],
      ["21 Sept 2026, 10:00", "No data", "No data"],
      ["21 Sept 2026, 11:00", "120", "Unhealthy"],
      ["21 Sept 2026, 12:00", "80", "Moderate"],
    ]);
    // The table scrolls, so the keyboard must reach it.
    expect(table.parentElement).toHaveAttribute("tabindex", "0");
  });

  it("can be those of another station of the region", async () => {
    await open();
    fireEvent.change(screen.getByLabelText("Selected station"), {
      target: { value: "selangor-a" },
    });
    await waitFor(() => expect(asked()[0].stationId).toBe("selangor-a"));
    cleanup();
    await open(NOON, [stations[0]]);
    expect(screen.queryByLabelText("Selected station")).toBeNull();
  });

  it("say so when the period has none", async () => {
    points = [{ observedAt: at(1), value: null }];
    await open();
    expect(screen.getByText(/^No observations in this range/)).toBeVisible();
    expect(screen.queryByText(/peak/)).toBeNull();
  });

  it("can be asked for again when they do not come", async () => {
    failure = "Unknown demo station.";
    localStorage.setItem("jerebu-language", "bm");
    await open();
    expect(screen.getByRole("alert")).toHaveTextContent("Stesen demo tidak dikenali.");
    failure = null;
    await press("Cuba lagi");
    expect(await screen.findByRole("img")).toBeVisible();
    expect(screen.queryByRole("alert")).toBeNull();
  });
});

it.each([
  [
    "en",
    "Chart points use observation time. Map replay uses only readings received by the selected time.",
  ],
  [
    "bm",
    "Titik carta mengikut masa pemerhatian. Peta ulang tayang hanya menggunakan bacaan yang diterima sebelum atau pada masa dipilih.",
  ],
])("explains the different history and replay clocks in %s", async (lang, text) => {
  localStorage.setItem("jerebu-language", lang);
  await open();
  expect(screen.getByText(text, { exact: false })).toBeVisible();
});

it.each([
  ["en", "Current observations only.", "History & coverage"],
  ["bm", "Pemerhatian terkini sahaja.", "Sejarah & liputan"],
])("says in %s that live readings have no history", (lang, text, link) => {
  localStorage.setItem("jerebu-language", lang);
  const { container } = render(<CurrentObservationsNote />);
  expect(screen.getByText(text, { exact: false })).toBeVisible();
  expect(screen.getByRole("link", { name: link })).toHaveAttribute("href", "/about#history");
  expect(container).not.toHaveTextContent(/\bIPU\b|simulated|demo/i);
  expect(fetch).not.toHaveBeenCalled();
});
