// @vitest-environment jsdom
import { readFileSync } from "node:fs";
import {
  act,
  cleanup,
  fireEvent,
  render,
  renderHook,
  screen,
  within,
} from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { startTransition } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import config from "../../../next.config";
import { usePreferences } from "@/components/preferences";
import { AppShell } from "@/components/shell/app-shell";
import { hoursBefore, testSnapshot, type TestReading } from "@/components/test-snapshots";
import { siteReachable } from "@/lib/reachable";
import { REGIONS } from "@/lib/regions";
import type { Snapshot } from "@/lib/types";
import { PlacesScreen } from "./places-screen";

const { router } = vi.hoisted(() => ({ router: { refresh: vi.fn(), push: vi.fn() } }));
vi.mock("next/navigation", async (original) => ({
  ...(await original<typeof import("next/navigation")>()),
  usePathname: () => "/places",
  useRouter: () => router,
}));
vi.mock("@/lib/reachable", () => ({ siteReachable: vi.fn() }));

const READINGS: TestReading[] = [
  ["Cheras", "kuala-lumpur", 81],
  ["Klang", "selangor", 33],
  ["Petaling Jaya", "selangor", 20],
  ["Kuching", "sarawak", 0],
  ["Larkin", "johor", 120, hoursBefore(5)],
  ["Ipoh", "perak", null],
];
const live = testSnapshot("live", READINGS);
const page = (snapshot: Snapshot, promise: Promise<Snapshot>) => (
  <AppShell promise={promise} guess={null} mode={snapshot.mode}>
    <PlacesScreen />
  </AppShell>
);
async function open(snapshot: Snapshot = live) {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(page(snapshot, Promise.resolve(snapshot)));
  });
  return {
    unmount: view.unmount,
    /** New readings arrive as from a refresh. */
    async readings(next: Snapshot) {
      await act(async () =>
        startTransition(() => view.rerender(page(next, Promise.resolve(next)))),
      );
    },
  };
}
const saved = (...ids: string[]) => localStorage.setItem("jerebu-saved", JSON.stringify(ids));
const savedList = () => within(screen.getByRole("region", { name: /^(Saved|Disimpan)$/ }));
const allRegions = () =>
  within(screen.getByRole("region", { name: /^(All regions|Semua wilayah)$/ }));
const search = () => screen.getByRole("searchbox");
const type = (text: string) => fireEvent.change(search(), { target: { value: text } });
const stored = (key: string) => localStorage.getItem(key);
const noStorage = () =>
  vi.spyOn(Storage.prototype, "setItem").mockImplementation(() => {
    throw new DOMException("blocked", "SecurityError");
  });

beforeEach(() => {
  localStorage.clear();
  router.refresh.mockReset();
  router.push.mockReset();
  vi.mocked(siteReachable).mockReset().mockResolvedValue(true);
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  // A write that works ends a value held for a visit after a refused one.
  localStorage.clear();
  const reset = renderHook(() => usePreferences());
  act(() => reset.result.current.toggleSaved("reset"));
  act(() => reset.result.current.toggleSaved("reset"));
  reset.unmount();
});

describe("the page", () => {
  it("has one main and one heading, 'Places', then Saved above All regions", async () => {
    saved("selangor");
    await open();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1, name: "Places" })).toBeVisible();
    const headings = screen.getAllByRole("heading", { level: 2 }).map((h) => h.textContent);
    expect(headings).toEqual(["Saved", "All regions"]);
  });

  it("lists all 16 regions with value, level word and No data where there is none", async () => {
    await open();
    const rows = allRegions().getAllByRole("listitem");
    expect(rows).toHaveLength(16);
    const row = (name: string) => within(rows.find((r) => r.textContent!.startsWith(name))!);
    expect(row("Selangor").getByRole("button", { name: /^Selangor/ })).toHaveTextContent(
      "33 AQI Good",
    );
    expect(row("Kuala Lumpur").getByRole("button", { name: /^Kuala Lumpur/ })).toHaveTextContent(
      "81 AQI Moderate",
    );
    // Zero is a reading, not a missing one.
    expect(row("Sarawak").getByRole("button", { name: /^Sarawak/ })).toHaveTextContent(
      "0 AQI Good",
    );
    // An old reading and a missing value both read as No data, never as a number.
    expect(row("Johor").getByRole("button", { name: /^Johor/ })).toHaveTextContent("No data");
    expect(row("Johor").getByRole("button", { name: /^Johor/ })).not.toHaveTextContent("120");
    expect(row("Perak").getByRole("button", { name: /^Perak/ })).toHaveTextContent("No data");
    expect(row("Kedah").getByRole("button", { name: /^Kedah/ })).toHaveTextContent("No data");
  });

  it("keeps all 16 in name order, also when some are saved", async () => {
    saved("sabah", "johor");
    await open();
    const names = allRegions()
      .getAllByRole("listitem")
      .map((row) => within(row).getAllByRole("button")[0].textContent!);
    expect(names).toHaveLength(16);
    const regionNames = REGIONS.map((r) => r.name).sort((a, b) => a.localeCompare(b, "en"));
    names.forEach((text, i) => expect(text.startsWith(regionNames[i])).toBe(true));
    expect(savedList().getAllByRole("listitem")).toHaveLength(2);
  });

  it("labels the demo mode at the top and shows IPU words", async () => {
    await open(testSnapshot("demo", [["Cheras", "kuala-lumpur", 120]]));
    expect(screen.getByText("Demo: simulated readings")).toBeVisible();
    expect(allRegions().getByRole("button", { name: /^Kuala Lumpur/ })).toHaveTextContent(
      "120 IPU Unhealthy",
    );
  });

  it("shows the labels of its rows in Malay", async () => {
    localStorage.setItem("jerebu-language", "bm");
    saved("klang");
    await open();
    expect(screen.getByRole("heading", { level: 1, name: "Tempat" })).toBeVisible();
    expect(screen.getByRole("heading", { level: 2, name: "Disimpan" })).toBeVisible();
    expect(screen.getByRole("heading", { level: 2, name: "Semua wilayah" })).toBeVisible();
    expect(screen.getByRole("searchbox", { name: "Cari tempat" })).toBeVisible();
    expect(savedList().getByRole("link", { name: "Lihat butiran Klang" })).toBeVisible();
    expect(savedList().getByRole("button", { name: "Simpan Klang" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    expect(allRegions().getByRole("button", { name: /^Johor/ })).toHaveTextContent("Tiada data");
    expect(allRegions().getByRole("button", { name: /^Selangor/ })).toHaveTextContent(
      "33 AQI Baik",
    );
  });
});

describe("saved places", () => {
  it("lists regions and stations in saved order, each with its reading", async () => {
    saved("klang", "selangor", "cheras");
    await open();
    const rows = savedList().getAllByRole("listitem");
    expect(rows.map((row) => within(row).getAllByRole("button")[0].textContent)).toEqual([
      expect.stringMatching(/^Klang.*33 AQI.*Good/),
      expect.stringMatching(/^Selangor.*33 AQI Good/),
      expect.stringMatching(/^Cheras.*81 AQI.*Moderate/),
    ]);
  });

  it("says how to save one when there are none, and treats junk as none", async () => {
    await open();
    expect(screen.getByText(/No saved places yet\. Press the bookmark/)).toBeVisible();
    cleanup();
    localStorage.setItem("jerebu-saved", "{not json");
    await open();
    expect(screen.getByText(/No saved places yet/)).toBeVisible();
    expect(within(screen.getByRole("main")).queryAllByRole("list")).toHaveLength(1);
  });

  it("shows a place saved twice once and ignores entries that are not text", async () => {
    localStorage.setItem("jerebu-saved", JSON.stringify(["selangor", null, 42, "selangor"]));
    await open();
    expect(savedList().getAllByRole("listitem")).toHaveLength(1);
  });

  it("keeps legacy region ids, with their region page as details", async () => {
    saved("selangor");
    await open();
    expect(savedList().getByRole("link", { name: "See details of Selangor" })).toHaveAttribute(
      "href",
      "/region/selangor",
    );
  });

  it("saves and removes per row, and keeps the row in All regions", async () => {
    await open();
    const save = () => allRegions().getByRole("button", { name: "Save Selangor" });
    expect(save()).toHaveAttribute("aria-pressed", "false");
    fireEvent.click(save());
    expect(JSON.parse(stored("jerebu-saved")!)).toEqual(["selangor"]);
    expect(save()).toHaveAttribute("aria-pressed", "true");
    expect(savedList().getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("Selangor saved")).toBeVisible();
    fireEvent.click(savedList().getByRole("button", { name: "Save Selangor" }));
    expect(JSON.parse(stored("jerebu-saved")!)).toEqual([]);
    expect(save()).toHaveAttribute("aria-pressed", "false");
    expect(allRegions().getAllByRole("listitem")).toHaveLength(16);
    expect(screen.getByText("Selangor removed from saved")).toBeVisible();
    expect(screen.getByText(/No saved places yet/)).toBeVisible();
  });

  it("springs only the bookmark that was pressed, and only to save", async () => {
    saved("johor");
    await open();
    const springing = () =>
      [...document.querySelectorAll("[data-just-saved]")].map((mark) =>
        mark.closest("button")!.getAttribute("aria-label"),
      );
    const button = () => allRegions().getByRole("button", { name: "Save Selangor" });
    expect(springing()).toEqual([]);
    fireEvent.click(button());
    expect(springing()).toEqual(["Save Selangor"]);
    expect(button().querySelector("[data-just-saved]")).not.toBeNull();
    fireEvent.animationEnd(button().querySelector("svg")!);
    expect(springing()).toEqual([]);
    fireEvent.click(button());
    expect(springing()).toEqual([]);
  });

  it("moves the focus to the next remove button, then the previous one, then the heading", async () => {
    saved("klang", "selangor", "cheras");
    await open();
    const button = (name: string) => savedList().getByRole("button", { name });
    fireEvent.click(button("Save Selangor"));
    expect(button("Save Cheras")).toHaveFocus();
    fireEvent.click(button("Save Cheras"));
    expect(button("Save Klang")).toHaveFocus();
    fireEvent.click(button("Save Klang"));
    expect(screen.getByRole("heading", { level: 2, name: "Saved" })).toHaveFocus();
    expect(screen.getByText("Klang removed from saved")).toBeVisible();
  });

  it("leaves the focus on the button when it is pressed in All regions", async () => {
    saved("selangor");
    await open();
    const button = allRegions().getByRole("button", { name: "Save Selangor" });
    button.focus();
    fireEvent.click(button);
    expect(button).toHaveFocus();
  });

  it("still saves for the visit when the browser refuses storage", async () => {
    noStorage();
    await open();
    fireEvent.click(allRegions().getByRole("button", { name: "Save Perak" }));
    expect(stored("jerebu-saved")).toBeNull();
    expect(savedList().getAllByRole("listitem")).toHaveLength(1);
    expect(allRegions().getByRole("button", { name: "Save Perak" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
  });
});

describe("a saved station that is not in the list", () => {
  it("shows its id, can be removed, cannot be chosen and has no details", async () => {
    saved("waqi-saved", "selangor");
    await open();
    const row = within(
      savedList()
        .getAllByRole("listitem")
        .find((item) => item.textContent!.includes("waqi-saved"))!,
    );
    expect(row.getByText("waqi-saved")).toBeVisible();
    expect(row.getByText("Not in the current station list")).toBeVisible();
    expect(row.queryByRole("link")).not.toBeInTheDocument();
    expect(row.getAllByRole("button")).toHaveLength(1);
    fireEvent.click(row.getByRole("button", { name: "Save waqi-saved" }));
    expect(JSON.parse(stored("jerebu-saved")!)).toEqual(["selangor"]);
  });

  it("returns when the station comes back, and survives a station list from another mode", async () => {
    saved("klang");
    const view = await open(testSnapshot("live", [["Other", "selangor", 40]]));
    expect(savedList().getByText("klang")).toBeVisible();
    expect(stored("jerebu-saved")).toBe('["klang"]');
    await view.readings(live);
    expect(savedList().getByRole("button", { name: /^Klang/ })).toHaveTextContent(/33 AQI.*Good/);
    expect(savedList().queryByText(/Not in the current station list/)).not.toBeInTheDocument();
    expect(savedList().getByRole("link", { name: "See details of Klang" })).toHaveAttribute(
      "href",
      "/station/klang",
    );
  });

  it("says the reading is unavailable now, not that the station is gone, when the list is incomplete", async () => {
    saved("waqi-saved");
    await open(
      testSnapshot("live", READINGS, {
        coverage: {
          discovered: 80,
          requested: 45,
          received: 20,
          omitted: 0,
          failed: 0,
          limited: true,
        },
      }),
    );
    expect(savedList().getByText("Its reading isn't available right now")).toBeVisible();
    expect(screen.queryByText(/Not in the current station list/)).not.toBeInTheDocument();
  });

  it("says the same while live readings are unavailable", async () => {
    saved("klang");
    await open(
      testSnapshot("live", [], { status: "unavailable", message: "WAQI request failed." }),
    );
    expect(savedList().getByText("Its reading isn't available right now")).toBeVisible();
    expect(savedList().getByRole("button", { name: "Save klang" })).toBeVisible();
  });

  it("translates its status and removal in Malay", async () => {
    localStorage.setItem("jerebu-language", "bm");
    saved("waqi-saved");
    await open();
    expect(savedList().getByText("Tiada dalam senarai stesen semasa")).toBeVisible();
    fireEvent.click(savedList().getByRole("button", { name: "Simpan waqi-saved" }));
    expect(stored("jerebu-saved")).toBe("[]");
    expect(screen.getByText("waqi-saved dibuang daripada simpanan")).toBeVisible();
  });
});

describe("choosing a place", () => {
  it("stores a region and opens Home", async () => {
    await open();
    fireEvent.click(allRegions().getByRole("button", { name: /^Selangor/ }));
    expect(JSON.parse(stored("jerebu-place")!)).toEqual({ kind: "region", regionId: "selangor" });
    expect(router.push).toHaveBeenCalledWith("/");
  });

  it("stores a saved station, with its region, and opens Home", async () => {
    saved("klang");
    await open();
    fireEvent.click(savedList().getByRole("button", { name: /^Klang/ }));
    expect(JSON.parse(stored("jerebu-place")!)).toEqual({
      kind: "station",
      regionId: "selangor",
      stationId: "klang",
    });
    expect(router.push).toHaveBeenCalledWith("/");
  });

  it("still lets people choose and remove while live readings are unavailable", async () => {
    saved("selangor");
    await open(
      testSnapshot("live", [], { status: "unavailable", message: "WAQI request failed." }),
    );
    fireEvent.click(allRegions().getByRole("button", { name: /^Johor/ }));
    expect(JSON.parse(stored("jerebu-place")!)).toEqual({ kind: "region", regionId: "johor" });
    fireEvent.click(savedList().getByRole("button", { name: "Save Selangor" }));
    expect(stored("jerebu-saved")).toBe("[]");
  });

  it("marks the place Home shows only when the visitor chose it", async () => {
    saved("selangor");
    localStorage.setItem("jerebu-place", '{"kind":"region","regionId":"selangor"}');
    await open();
    expect(screen.getAllByText("Shown on Home")).toHaveLength(2);
    const mark = (list: ReturnType<typeof savedList>) =>
      list.getByRole("button", { name: /^Selangor/ });
    expect(mark(savedList())).toHaveTextContent("Shown on Home");
    expect(mark(allRegions())).toHaveTextContent("Shown on Home");
    expect(allRegions().getByRole("button", { name: /^Johor/ })).not.toHaveTextContent(
      "Shown on Home",
    );
  });

  it("does not mark a place that is only the last known area", async () => {
    localStorage.setItem("jerebu-place", '{"kind":"near-me","regionId":"selangor"}');
    await open();
    expect(screen.queryByText("Shown on Home")).not.toBeInTheDocument();
  });

  it("marks a chosen station in the saved list", async () => {
    saved("klang");
    localStorage.setItem(
      "jerebu-place",
      '{"kind":"station","regionId":"selangor","stationId":"klang"}',
    );
    await open();
    expect(savedList().getByRole("button", { name: /^Klang/ })).toHaveTextContent("Shown on Home");
    expect(allRegions().getByRole("button", { name: /^Selangor/ })).not.toHaveTextContent(
      "Shown on Home",
    );
  });
});

describe("while searching", () => {
  it.each([
    ["a neighbour is hidden by the search", ["selangor", "klang"], "selangor", "Save Selangor"],
    ["the last match of two saved places", ["selangor", "klang"], "klang", "Save Klang"],
    ["the only saved place", ["klang"], "klang", "Save Klang"],
  ])("keeps the focus in the page when %s is removed", async (_, ids, query, button) => {
    saved(...ids);
    await open();
    type(query);
    const press = savedList().getByRole("button", { name: button });
    press.focus();
    fireEvent.click(press);
    expect(document.body).not.toHaveFocus();
    expect(search()).toHaveFocus();
  });

  it("still goes to the next saved place that matches", async () => {
    saved("klang", "selangor", "cheras");
    await open();
    type("e");
    // Selangor and Cheras match; Klang does not.
    const press = savedList().getByRole("button", { name: "Save Selangor" });
    press.focus();
    fireEvent.click(press);
    expect(savedList().getByRole("button", { name: "Save Cheras" })).toHaveFocus();
  });
});

describe("the line about what happened", () => {
  it("is translated when shown, so that it follows a language switch", async () => {
    saved("klang");
    await open();
    fireEvent.click(savedList().getByRole("button", { name: "Save Klang" }));
    expect(screen.getByText("Klang removed from saved")).toBeInTheDocument();
    await act(async () => {
      localStorage.setItem("jerebu-language", "bm");
      window.dispatchEvent(new Event("jerebu-preferences"));
    });
    expect(screen.getByText("Klang dibuang daripada simpanan")).toBeInTheDocument();
    expect(screen.queryByText("Klang removed from saved")).not.toBeInTheDocument();
  });

  it("is a live region that is always rendered, so that the first message is heard", async () => {
    await open();
    expect(screen.getAllByRole("status").length).toBeGreaterThanOrEqual(2);
    const css = readFileSync("src/components/search-box.css", "utf8");
    // display: none would take an empty live region out of the page.
    expect(css).not.toMatch(/:empty\s*\{[^}]*display:\s*none/);
  });
});

it("says what pressing a row does", async () => {
  await open();
  expect(screen.getByText("Choose a place to show it on Home.")).toBeVisible();
  cleanup();
  localStorage.setItem("jerebu-language", "bm");
  await open();
  expect(screen.getByText("Pilih tempat untuk dipaparkan di Utama.")).toBeVisible();
});

it("keeps the pressed button where it is when saving adds a row above it", async () => {
  const scroll = vi.spyOn(window, "scrollBy").mockImplementation(() => {});
  await open();
  const press = allRegions().getByRole("button", { name: "Save Perak" });
  const top = vi
    .spyOn(press, "getBoundingClientRect")
    .mockReturnValueOnce({ top: 500 } as DOMRect)
    .mockReturnValue({ top: 560 } as DOMRect);
  fireEvent.click(press);
  expect(top).toHaveBeenCalled();
  expect(scroll).toHaveBeenCalledWith({ top: 60, behavior: "instant" });
});

describe("details and structure", () => {
  it("links each region and station to its page by a name that includes the place", async () => {
    saved("klang");
    await open();
    expect(allRegions().getByRole("link", { name: "See details of Kuala Lumpur" })).toHaveAttribute(
      "href",
      "/region/kuala-lumpur",
    );
    expect(savedList().getByRole("link", { name: "See details of Klang" })).toHaveAttribute(
      "href",
      "/station/klang",
    );
    expect(savedList().getByRole("link", { name: /See details of Klang/ })).toHaveTextContent(
      "See details",
    );
  });

  it("never puts a button or link inside another", async () => {
    saved("klang", "waqi-saved");
    await open();
    for (const control of within(screen.getByRole("main")).getAllByRole("button")) {
      expect(control.querySelector("a, button, input")).toBeNull();
    }
    for (const link of within(screen.getByRole("main")).getAllByRole("link")) {
      expect(link.querySelector("a, button, input")).toBeNull();
    }
  });
});

describe("search", () => {
  it("filters both lists by name, ignoring case, spaces and accents", async () => {
    saved("selangor", "cheras", "klang");
    await open();
    type("  SELÁNGOR ");
    expect(allRegions().getAllByRole("listitem")).toHaveLength(1);
    expect(savedList().getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("1 place matches")).toBeVisible();
    type("a");
    expect(screen.getByText(/^\d+ places match$/)).toBeVisible();
    type("pulau");
    expect(allRegions().getAllByRole("listitem")).toHaveLength(1);
    expect(screen.getByText("1 place matches")).toBeVisible();
  });

  it("matches a saved station by its name", async () => {
    saved("selangor", "cheras");
    await open();
    type("cher");
    expect(savedList().getByRole("button", { name: /^Cheras/ })).toBeVisible();
    expect(savedList().queryByRole("button", { name: /^Selangor/ })).not.toBeInTheDocument();
    // A list with nothing in it is not shown under its heading.
    expect(screen.queryByRole("region", { name: "All regions" })).not.toBeInTheDocument();
  });

  it("finds regions by their common other names, whichever language is shown", async () => {
    await open();
    for (const [text, region] of [
      ["Penang", "Pulau Pinang"],
      ["malacca", "Melaka"],
      ["KL", "Kuala Lumpur"],
      ["Johore", "Johor"],
    ]) {
      type(text);
      const rows = allRegions().getAllByRole("listitem");
      expect(rows).toHaveLength(1);
      expect(within(rows[0]).getByRole("button", { name: new RegExp(`^${region}`) })).toBeVisible();
    }
    cleanup();
    localStorage.setItem("jerebu-language", "bm");
    await open();
    type("Penang");
    expect(allRegions().getAllByRole("listitem")).toHaveLength(1);
    // The names shown do not change.
    expect(allRegions().getByRole("button", { name: /^Pulau Pinang/ })).toBeVisible();
  });

  it("says when nothing matches, and a button clears it and returns to the field", async () => {
    saved("selangor");
    await open();
    type("zzz");
    expect(screen.getByText("No place matches your search.")).toBeVisible();
    expect(screen.queryAllByRole("listitem")).toHaveLength(0);
    fireEvent.click(screen.getByRole("button", { name: "Clear search" }));
    expect(search()).toHaveValue("");
    expect(search()).toHaveFocus();
    expect(allRegions().getAllByRole("listitem")).toHaveLength(16);
    expect(screen.queryByText("No place matches your search.")).not.toBeInTheDocument();
  });

  it("has no clear button while the field is empty, and loads nothing when typing", async () => {
    const fetched = vi.fn();
    vi.stubGlobal("fetch", fetched);
    await open();
    expect(screen.queryByRole("button", { name: "Clear search" })).not.toBeInTheDocument();
    type("sel");
    expect(fetched).not.toHaveBeenCalled();
    expect(router.refresh).not.toHaveBeenCalled();
    vi.unstubAllGlobals();
  });
});

describe("live readings unavailable", () => {
  const down = testSnapshot("live", [], {
    status: "unavailable",
    message: "WAQI rate limit reached; try again later.",
  });

  it("says so once at the top with Try again, and shows No data, never demo values", async () => {
    await open(down);
    expect(screen.getByText("Live readings aren't available right now")).toBeVisible();
    expect(
      screen.getByText(
        "Too many requests were made in a short time. Wait a minute, then try again.",
      ),
    ).toBeVisible();
    expect(allRegions().getAllByText("No data")).toHaveLength(16);
    expect(screen.getByRole("main")).not.toHaveTextContent(/AQI|IPU|demo/i);
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(router.refresh).toHaveBeenCalledTimes(1);
  });

  it("gives the focus to the page's heading when another try brings the readings", async () => {
    const view = await open(down);
    const button = screen.getByRole("button", { name: "Try again" });
    button.focus();
    await act(async () => fireEvent.click(button));
    await view.readings(live);
    expect(button).not.toBeInTheDocument();
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("shows nothing about it when the readings are fine", async () => {
    await open();
    expect(screen.queryByText("Live readings aren't available right now")).not.toBeInTheDocument();
  });
});

describe("the old Saved page", () => {
  it("redirects permanently to Places, before any page renders", async () => {
    expect(await config.redirects!()).toEqual([
      { source: "/saved", destination: "/places", permanent: true },
    ]);
  });
});
