// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, waitFor, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { startTransition, useEffect, type ReactNode } from "react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import MapPage from "@/app/map/page";
import { AppShell } from "@/components/shell/app-shell";
import { useSnapshotView } from "@/components/snapshot-gate";
import {
  hoursBefore,
  KL_READINGS,
  NOON,
  testSnapshot,
  type TestReading,
} from "@/components/test-snapshots";
import { DEMO_CLOCK } from "@/lib/demo-time";
import { leaveFromTile, leftHome } from "@/lib/from-tile";
import { siteReachable } from "@/lib/reachable";
import { REGIONS } from "@/lib/regions";
import type { Snapshot } from "@/lib/types";
import { createDemoWindField } from "@/lib/wind";

type MapProps = {
  regionId?: string;
  highlightedId?: string | null;
  lit?: string | null;
  card?: ReactNode;
  dots: { fresh: Set<string>; ring: { ids: Set<string>; key: string } | null };
  home: { regionId?: string; how?: string };
  panel?: string;
  theme: string;
  stations: { name: string }[];
  covered: boolean;
  fallback: ReactNode;
  onReady(): void;
  onDrawn(): void;
  onHover(regionId: string | null): void;
  onSelect(regionId: string, byKeyboard: boolean): void;
};
const { map, router } = vi.hoisted(() => ({
  map: { fails: false },
  router: { refresh: vi.fn(), push: vi.fn() },
}));

// Next.js gives new search params after each change of the address that it makes or follows.
vi.mock("next/navigation", async () => {
  const { useSyncExternalStore } = await import("react");
  let params = new URLSearchParams();
  const subscribe = (callback: () => void) => {
    const renew = () => {
      params = new URLSearchParams(window.location.search);
      callback();
    };
    window.addEventListener("next", renew);
    return () => window.removeEventListener("next", renew);
  };
  return {
    usePathname: () => "/map",
    useRouter: () => router,
    useSearchParams: () =>
      useSyncExternalStore(
        subscribe,
        () => params,
        () => params,
      ),
  };
});
vi.mock("@/lib/reachable", () => ({ siteReachable: vi.fn() }));
// WebGL does not run here. The browser check covers the map itself.
vi.mock("next/dynamic", () => ({
  default: () =>
    function MapDouble(props: MapProps) {
      const { regionId, highlightedId, lit, panel, theme, stations, dots, home } = props;
      const { covered, fallback, card, onReady, onDrawn, onHover, onSelect } = props;
      useEffect(() => {
        if (!map.fails) onReady();
      }, [onReady]);
      if (map.fails) return fallback;
      return (
        <div
          data-testid="map"
          data-region={regionId}
          data-highlighted={highlightedId ?? "none"}
          data-lit={lit ?? "nothing"}
          data-panel={panel}
          data-theme={theme}
          data-covered={covered}
          data-fresh={[...dots.fresh].join(" ")}
          data-home={[home.regionId ?? "malaysia", home.how].join(" ")}
          data-ring={dots.ring ? `${dots.ring.key}: ${[...dots.ring.ids].join(" ")}` : "none"}
        >
          {["selangor", "sabah", "labuan"].map((id) => (
            <button
              key={id}
              onMouseEnter={() => onHover(id)}
              onMouseLeave={() => onHover(null)}
              onClick={(event) => onSelect(id, event.detail === 0)}
            >
              {`Map ${id}`}
            </button>
          ))}
          <button onClick={onDrawn}>Regions are drawn</button>
          {card}
          <ul aria-label="Station points">
            {stations.map(({ name }) => (
              <li key={name}>{name}</li>
            ))}
          </ul>
        </div>
      );
    },
}));

const EARLIER = hoursBefore(4);
let requests: string[];
let boundary: () => Promise<Response>;
const nothingThere = { type: "FeatureCollection", features: [] };
const everywhere = {
  type: "FeatureCollection",
  features: [
    {
      geometry: {
        type: "Polygon",
        coordinates: [
          [
            [95, -5],
            [125, -5],
            [125, 15],
            [95, 15],
            [95, -5],
          ],
        ],
      },
    },
  ],
};
const windRequests = () => requests.filter((url) => url.startsWith("/api/wind"));

function Elsewhere() {
  const { snapshot, playback } = useSnapshotView();
  return <p data-testid="elsewhere">{`${snapshot.asOf} ${playback.playing}`}</p>;
}
let windStart = false;
const shell = (snapshot: Snapshot, content: ReactNode, promise = Promise.resolve(snapshot)) => (
  <AppShell promise={promise} guess={null} mode={snapshot.mode} windStart={windStart}>
    {content}
  </AppShell>
);
async function open(
  address = "/map",
  snapshot: Snapshot = testSnapshot("demo", KL_READINGS),
  lang = "en",
) {
  localStorage.setItem("jerebu-language", lang);
  window.history.replaceState({ made: "by Next.js" }, "", address);
  const promise = Promise.resolve(snapshot);
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(shell(snapshot, <MapPage />, promise));
  });
  return {
    async leave() {
      await act(async () => view.rerender(shell(snapshot, <Elsewhere />, promise)));
    },
    async refresh(next: Snapshot) {
      const arriving = Promise.resolve(next);
      await act(async () =>
        startTransition(() => view.rerender(shell(next, <MapPage />, arriving))),
      );
    },
  };
}
const address = () => window.location.pathname + window.location.search + window.location.hash;
/** What Next.js does for a link: a new entry, without an event of the browser. */
const followLink = (href: string) =>
  act(() => {
    window.history.pushState({ made: "by Next.js" }, "", href);
    window.dispatchEvent(new Event("next"));
  });
const panel = () => screen.getByTestId("region-panel");
const noPanel = () => expect(screen.queryByTestId("region-panel")).toBeNull();
const button = (name: string | RegExp) => screen.getByRole("button", { name });
/** A mouse press, which gives the button the focus as a browser does. */
function press(element: HTMLElement) {
  element.focus();
  fireEvent.click(element, { detail: 1 });
}
function pressKey(element: HTMLElement) {
  element.focus();
  fireEvent.click(element, { detail: 0 });
}
async function travel(go: () => void) {
  await act(async () => {
    const arrived = new Promise((resolve) =>
      window.addEventListener("popstate", resolve, { once: true }),
    );
    go();
    await arrived;
  });
}
const goBack = () => travel(() => window.history.back());
const list = () => screen.getByRole("region", { name: "All regions" });
const rows = () =>
  within(list())
    .getAllByRole("listitem")
    .map((row) => row.textContent!.replace(/\s+/g, " ").trim());

beforeEach(() => {
  localStorage.clear();
  sessionStorage.clear();
  map.fails = false;
  Element.prototype.scrollIntoView = vi.fn();
  router.refresh.mockReset();
  router.push.mockReset();
  vi.mocked(siteReachable).mockReset().mockResolvedValue(true);
  // Drops the entries that an earlier test went back from.
  window.history.pushState(null, "", "/map");
  requests = [];
  windStart = false;
  boundary = async () => Response.json(everywhere);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (input: string) => {
      requests.push(input);
      const { pathname, searchParams: query } = new URL(input, "http://localhost");
      if (pathname.endsWith(".geojson")) return boundary();
      if (pathname === "/api/wind")
        return Response.json({ ...createDemoWindField(DEMO_CLOCK), validAt: query.get("at") });
      const at = query.get("at");
      if (at)
        return Response.json({ ...testSnapshot("demo", KL_READINGS), asOf: at, observations: [] });
      return Response.json({
        start: hoursBefore(48),
        end: NOON,
        frames: [{ at: NOON, freshCount: 4 }],
      });
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("the address", () => {
  it("opens on the region it names, with that region's stations", async () => {
    await open("/map#region=selangor");
    expect(panel()).toHaveTextContent("Selangor");
    expect(screen.getByTestId("map")).toHaveAttribute("data-region", "selangor");
    expect(screen.getByRole("list", { name: "Station points" })).toHaveTextContent(/^Klang$/);
    expect(address()).toBe("/map#region=selangor");
  });

  it.each([
    "#region=atlantis",
    "#region=",
    "#region=selangor&region=sabah",
    "#region=selangor&region=selangor",
    "#region=Selangor%00",
  ])("ignores %s and removes it, without a history entry", async (hash) => {
    const before = window.history.length;
    await open(`/map${hash}`);
    noPanel();
    expect(address()).toBe("/map");
    expect(window.history.length).toBe(before);
  });

  it("no longer names a region in the query", async () => {
    await open("/map?region=selangor");
    noPanel();
  });

  // Next.js 16.5.3 can hang Back and Forward after a changed query and a refresh.
  it("never changes its query, whatever is opened and closed", async () => {
    const entries = ["pushState", "replaceState"].map((name) =>
      vi.spyOn(window.history, name as "pushState" | "replaceState"),
    );
    await open("/map?from=home");
    press(button("Map selangor"));
    press(button("Map sabah"));
    expect(address()).toBe("/map?from=home#region=sabah");
    press(button("Close"));
    await waitFor(noPanel);
    expect(address()).toBe("/map?from=home");
    press(button("List"));
    press(within(list()).getByRole("button", { name: /Sabah/ }));
    await goBack();
    await travel(() => (window.location.hash = "region=atlantis"));
    expect(address()).toBe("/map?from=home");
    const urls = entries.flatMap(({ mock }) => mock.calls.map(([, , url]) => url ?? ""));
    expect(urls.length).toBeGreaterThan(5);
    for (const url of urls) expect(new URL(url, window.location.href).search).toBe("?from=home");
  });

  it("follows a region typed while the page is open", async () => {
    await open();
    await travel(() => (window.location.hash = "region=sabah"));
    expect(panel()).toHaveTextContent("Sabah");
    press(button("Close"));
    noPanel();
    expect(address()).toBe("/map");
  });

  it("closes the region on the Map link, and Back opens it again", async () => {
    await open();
    press(button("Map selangor"));
    followLink("/map");
    noPanel();
    expect(screen.getByTestId("map")).not.toHaveAttribute("data-region");
    await goBack();
    expect(panel()).toHaveTextContent("Selangor");
    press(button("Close"));
    await waitFor(noPanel);
    expect(address()).toBe("/map");
  });

  it.each(["Close", "Escape"])("%s closes a panel that the address does not name", async (way) => {
    await open();
    press(button("Map selangor"));
    window.history.pushState({ made: "by Next.js" }, "", "/map");
    expect(panel()).toBeVisible();
    if (way === "Close") press(button("Close"));
    else fireEvent.keyDown(document.body, { key: "Escape" });
    noPanel();
    expect(address()).toBe("/map");
  });

  it("asks for no readings when it changes", async () => {
    await open();
    const before = requests.length;
    press(button("Map selangor"));
    press(button("Close"));
    await waitFor(noPanel);
    expect(requests).toHaveLength(before);
    expect(router.refresh).not.toHaveBeenCalled();
    expect(router.push).not.toHaveBeenCalled();
  });
});

describe("selecting a region", () => {
  it("stays on the map with one new history entry and shows the reading", async () => {
    await open();
    const before = window.history.length;
    press(button("Map selangor"));
    expect(address()).toBe("/map#region=selangor");
    expect(window.history.length).toBe(before + 1);
    expect(panel()).toHaveTextContent("33 IPU");
    expect(panel()).toHaveTextContent("Good");
    expect(panel()).toHaveTextContent("1 station reporting: Klang, 10:00");
    expect(within(panel()).getByRole("link", { name: /See details/ })).toHaveAttribute(
      "href",
      "/region/selangor",
    );
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Map$/);
  });

  it("gives the time of the highest station, not of a newer one", async () => {
    await open(
      "/map#region=selangor",
      testSnapshot("demo", [
        ["Station A", "selangor", 200, hoursBefore(2)],
        ["Station B", "selangor", 20, hoursBefore(0)],
      ]),
    );
    expect(panel()).toHaveTextContent("200 IPU");
    expect(panel()).toHaveTextContent("Station A, 10:00");
  });

  it("replaces the entry when another region is open, so Back returns in one step", async () => {
    await open();
    press(button("Map selangor"));
    const entries = window.history.length;
    press(button("Map sabah"));
    expect(address()).toBe("/map#region=sabah");
    expect(window.history.length).toBe(entries);
    expect(panel()).toHaveTextContent("Sabah");
    await goBack();
    noPanel();
    expect(address()).toBe("/map");
  });

  it("comes back with Forward", async () => {
    await open();
    press(button("Map selangor"));
    await goBack();
    noPanel();
    await travel(() => window.history.forward());
    expect(panel()).toHaveTextContent("Selangor");
  });

  it("stays open when the skip link moves the focus to the content", async () => {
    await open("/map#region=selangor");
    fireEvent.click(screen.getByRole("link", { name: "Skip to content" }));
    expect(screen.getByRole("main")).toHaveFocus();
    expect(panel()).toHaveTextContent("Selangor");
    expect(address()).toBe("/map#region=selangor");
  });

  // Before the scripts run, the skip link is a plain one.
  it("goes back to an entry that the skip link made", async () => {
    await open();
    await travel(() => (window.location.hash = "main"));
    press(button("Map selangor"));
    expect(panel()).toHaveTextContent("Selangor");
    await goBack();
    noPanel();
  });

  it("closes by going back when it was opened here", async () => {
    await open();
    press(button("Map selangor"));
    const back = vi.spyOn(window.history, "back");
    press(button("Close"));
    expect(back).toHaveBeenCalledOnce();
    await waitFor(noPanel);
    expect(address()).toBe("/map");
  });

  it("closes a direct visit by replacing the address", async () => {
    await open("/map#region=selangor");
    const back = vi.spyOn(window.history, "back");
    const before = window.history.length;
    press(button("Close"));
    noPanel();
    expect(back).not.toHaveBeenCalled();
    expect(address()).toBe("/map");
    expect(window.history.length).toBe(before);
  });

  it("says so when there is no current reading, with the last one in small print", async () => {
    await open(
      "/map#region=selangor",
      testSnapshot("live", [["Klang", "selangor", 90, hoursBefore(5)]]),
    );
    expect(panel()).toHaveTextContent("No reading right now");
    expect(panel()).toHaveTextContent("Last reading: 90 at 07:00, Klang");
    expect(panel()).not.toHaveTextContent("Moderate");
  });
});

describe("focus", () => {
  it("moves to the panel's heading from the keyboard, and back to what opened it", async () => {
    await open();
    pressKey(button("Map selangor"));
    expect(screen.getByRole("heading", { name: "Selangor" })).toHaveFocus();
    pressKey(button("Close"));
    await waitFor(noPanel);
    await waitFor(() => expect(button("Map selangor")).toHaveFocus());
  });

  it("stays on the map after a mouse or finger", async () => {
    await open();
    press(button("Map selangor"));
    expect(button("Map selangor")).toHaveFocus();
  });

  it("goes from the list to the region, and to the List button after Escape", async () => {
    await open();
    pressKey(button("List"));
    expect(screen.getByRole("heading", { name: "All regions" })).toHaveFocus();
    pressKey(within(list()).getByRole("button", { name: /Sabah/ }));
    expect(screen.getByRole("heading", { name: "Sabah" })).toHaveFocus();
    expect(screen.queryByRole("region", { name: "All regions" })).toBeNull();
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    await waitFor(noPanel);
    await waitFor(() => expect(button("List")).toHaveFocus());
    expect(button("List")).toHaveAttribute("aria-expanded", "false");
  });

  it("returns to the List button when Back closes the panel", async () => {
    await open();
    pressKey(button("List"));
    pressKey(within(list()).getByRole("button", { name: /Sabah/ }));
    await goBack();
    await waitFor(() => expect(button("List")).toHaveFocus());
  });
});

describe("the list", () => {
  it("has all 16 regions with a value and level, or No data", async () => {
    await open();
    expect(button("List")).toHaveAttribute("aria-expanded", "false");
    press(button("List"));
    expect(button("List")).toHaveAttribute("aria-expanded", "true");
    expect(rows()).toHaveLength(16);
    expect(rows()).toContain("Kuala Lumpur 81 IPU Moderate");
    expect(rows()).toContain("Sabah No data");
    expect(within(list()).queryByRole("button", { name: /Save/ })).toBeNull();
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(screen.queryByRole("region", { name: "All regions" })).toBeNull();
  });

  it("searches by the common names too, and clears a search before it closes", async () => {
    await open();
    press(button("List"));
    const field = screen.getByRole("searchbox");
    fireEvent.change(field, { target: { value: "penang" } });
    expect(rows()).toEqual(["Pulau Pinang No data"]);
    fireEvent.keyDown(field, { key: "Escape" });
    expect(list()).toBeVisible();
    fireEvent.change(field, { target: { value: "zzz" } });
    expect(list()).toHaveTextContent("No place matches your search.");
  });

  it("stays closed after the region chosen from it is closed", async () => {
    await open();
    press(button("List"));
    press(within(list()).getByRole("button", { name: /Sabah/ }));
    expect(panel()).toHaveTextContent("Sabah");
    await goBack();
    noPanel();
    expect(screen.queryByRole("region", { name: "All regions" })).toBeNull();
    expect(button("List")).toHaveAttribute("aria-expanded", "false");
  });

  describe.each([
    ["the focus", (row: HTMLElement) => act(() => row.focus())],
    ["the mouse", (row: HTMLElement) => fireEvent.mouseEnter(row)],
  ])("marks the region under %s on the map", (_, rest) => {
    const marked = () => screen.getByTestId("map").getAttribute("data-highlighted");
    it.each([
      ["Escape", () => fireEvent.keyDown(document.activeElement!, { key: "Escape" })],
      ["Close", () => fireEvent.click(button("Close"))],
      ["the List button", () => fireEvent.click(button("List"))],
      ["Near me", () => fireEvent.click(button("Near me"))],
    ])("until %s closes the list", async (_, close) => {
      await open();
      press(button("List"));
      rest(within(list()).getByRole("button", { name: /Perak/ }));
      expect(marked()).toBe("perak");
      close();
      expect(screen.queryByRole("region", { name: "All regions" })).toBeNull();
      expect(marked()).toBe("none");
    });

    it("until a search leaves it out", async () => {
      await open();
      press(button("List"));
      rest(within(list()).getByRole("button", { name: /Perak/ }));
      fireEvent.change(screen.getByRole("searchbox"), { target: { value: "sabah" } });
      expect(marked()).toBe("none");
    });
  });

  it("does not show an old reading as current", async () => {
    await open("/map", testSnapshot("live", [["Klang", "selangor", 90, hoursBefore(5)]]));
    press(button("List"));
    expect(rows()).toContain("Selangor No data");
  });
});

describe("the card of a region", () => {
  const card = () => screen.queryByTestId("peek-card");
  const mapRow = (name: RegExp) => within(list()).getByRole("button", { name });

  it("shows while the pointer is on the region, and goes when it opens", async () => {
    await open();
    expect(card()).toBeNull();
    fireEvent.mouseEnter(button("Map selangor"));
    expect(card()).toHaveTextContent(/^Selangor/);
    fireEvent.mouseLeave(button("Map selangor"));
    expect(card()).toBeNull();
    fireEvent.mouseEnter(button("Map sabah"));
    expect(card()).toHaveTextContent(/^Sabah ?No reading right now/);
    press(button("Map sabah"));
    expect(panel()).toBeVisible();
    // The pointer is still there, but the panel says more.
    fireEvent.mouseEnter(button("Map sabah"));
    expect(card()).toBeNull();
  });

  it("shows for a row of the list with the focus, and Escape puts it away", async () => {
    await open();
    press(button("List"));
    act(() => mapRow(/^Selangor/).focus());
    expect(card()).toHaveTextContent(/^Selangor/);
    fireEvent.keyDown(document.activeElement!, { key: "Escape" });
    expect(card()).toBeNull();
  });

  it("goes on Escape while the pointer stays on the region", async () => {
    await open();
    fireEvent.mouseEnter(button("Map selangor"));
    fireEvent.keyDown(document.body, { key: "Escape" });
    expect(card()).toBeNull();
    expect(screen.getByTestId("map")).toHaveAttribute("data-highlighted", "none");
  });

  it("is not there with wind alone, where no level shows", async () => {
    await open();
    fireEvent.change(screen.getByRole("combobox", { name: "Map layers" }), {
      target: { value: "wind" },
    });
    fireEvent.mouseEnter(button("Map selangor"));
    expect(card()).toBeNull();
    expect(screen.getByTestId("map")).toHaveAttribute("data-highlighted", "selangor");
  });
});

describe("the colour key", () => {
  const key = () => screen.queryByRole("group", { name: "Show regions by level" });
  const level = (name: RegExp) => within(key()!).getByRole("button", { name });
  const lit = () => screen.getByTestId("map").getAttribute("data-lit");
  const escape = () => fireEvent.keyDown(document.body, { key: "Escape" });

  it("has the levels of the regions, and a press on one lights its regions up", async () => {
    await open();
    expect(
      within(key()!)
        .getAllByRole("button")
        .map((item) => item.textContent),
    ).toEqual(["Moderate 1 region", "Good 1 region", "No data 14 regions"]);
    expect(lit()).toBe("nothing");
    press(level(/^Moderate/));
    expect(lit()).toBe("moderate");
    press(level(/^Good/));
    expect(lit()).toBe("good");
    expect(level(/^Moderate/)).toHaveAttribute("aria-pressed", "false");
    press(level(/^Good/));
    expect(lit()).toBe("nothing");
  });

  it("lets go on Escape, after the list and the region", async () => {
    await open();
    press(level(/^Good/));
    press(button("Map selangor"));
    press(button("List"));
    escape();
    expect(panel()).toBeVisible();
    expect(lit()).toBe("good");
    escape();
    await waitFor(noPanel);
    expect(lit()).toBe("good");
    escape();
    expect(lit()).toBe("nothing");
    expect(level(/^Good/)).toHaveAttribute("aria-pressed", "false");
  });

  it("lets go of a level that no region has any more, also when it comes back", async () => {
    const page = await open("/map", testSnapshot("live", KL_READINGS));
    press(level(/^Moderate/));
    expect(lit()).toBe("moderate");
    await page.refresh(testSnapshot("live", [["Klang", "selangor", 33]]));
    expect(lit()).toBe("nothing");
    await page.refresh(testSnapshot("live", KL_READINGS));
    expect(level(/^Moderate/)).toHaveAttribute("aria-pressed", "false");
    expect(lit()).toBe("nothing");
  });

  it("is not there with wind alone or without a map", async () => {
    await open();
    press(level(/^Good/));
    fireEvent.change(screen.getByRole("combobox", { name: "Map layers" }), {
      target: { value: "wind" },
    });
    expect(key()).toBeNull();
    expect(lit()).toBe("nothing");
    cleanup();
    localStorage.clear();
    map.fails = true;
    await open();
    expect(key()).toBeNull();
  });
});

describe("when the map cannot start", () => {
  beforeEach(() => {
    map.fails = true;
  });

  it("announces it in a place that was there before", async () => {
    map.fails = false;
    const page = await open();
    const status = screen.getByTestId("map-status");
    expect(status).toHaveAttribute("role", "status");
    expect(status).toBeEmptyDOMElement();
    map.fails = true;
    await page.refresh(testSnapshot("demo", KL_READINGS));
    expect(screen.getByTestId("map-status")).toBe(status);
    expect(status).toHaveTextContent("The map isn't available");
  });

  it("asks for no wind, and asks once the map is back", async () => {
    localStorage.setItem(
      "jerebu-wind",
      JSON.stringify({
        mode: "combined",
        source: "demo",
        pattern: "varied",
        paused: false,
        opacity: 0.8,
        shading: false,
        quality: "balanced",
      }),
    );
    const page = await open();
    expect(screen.getByText(/map isn't available/)).toBeVisible();
    await page.leave();
    expect(windRequests()).toEqual([]);
    map.fails = false;
    await open();
    expect(await screen.findByText("SYNTHETIC DEMO WIND")).toBeVisible();
    expect(windRequests()).toHaveLength(1);
  });

  it("says so and reaches every region through the list", async () => {
    await open();
    expect(screen.getByText(/map isn't available/)).toBeVisible();
    expect(screen.queryByRole("button", { name: "List" })).toBeNull();
    expect(rows()).toHaveLength(16);
    for (const region of REGIONS) {
      pressKey(within(list()).getByRole("button", { name: new RegExp(`^${region.name}\\b`) }));
      expect(address()).toBe(`/map#region=${region.slug}`);
      expect(within(panel()).getByRole("heading", { name: region.name })).toHaveFocus();
      expect(rows()).toHaveLength(16);
    }
  });

  it("returns the focus to the row", async () => {
    await open();
    const row = within(list()).getByRole("button", { name: /Sabah/ });
    pressKey(row);
    pressKey(button("Close"));
    await waitFor(() => expect(row).toHaveFocus());
  });

  it("offers no control that needs a map", async () => {
    await open();
    expect(screen.queryByRole("combobox", { name: "Map layers" })).toBeNull();
    expect(button("Near me")).toBeVisible();
  });
});

describe("near me", () => {
  let found: PositionCallback;
  beforeEach(() => {
    Object.defineProperty(navigator, "geolocation", {
      configurable: true,
      value: { getCurrentPosition: vi.fn((success: PositionCallback) => (found = success)) },
    });
  });
  const here = {
    coords: { latitude: 3.139, longitude: 101.6869, accuracy: 25 },
  } as GeolocationPosition;
  const result = () => screen.queryByRole("region", { name: "Near me result" });

  it("shows the nearest station and stores nothing about the place", async () => {
    await open();
    press(button("Near me"));
    await act(async () => found(here));
    expect(result()).toHaveTextContent("Batu Muda");
    expect(localStorage.getItem("jerebu-place")).toBeNull();
    expect(JSON.stringify({ ...localStorage, ...sessionStorage })).not.toContain("101.68");
    expect(address()).toBe("/map");
    press(button("Map selangor"));
    press(button("List"));
    expect(localStorage.getItem("jerebu-place")).toBeNull();
  });

  it("keeps the focus while it looks, and a second press stops it", async () => {
    await open();
    pressKey(button("Near me"));
    const looking = button("Locating… Cancel");
    expect(looking).toHaveFocus();
    expect(looking).toBeEnabled();
    expect(button("List")).toBeEnabled();
    pressKey(looking);
    expect(button("Near me")).toHaveFocus();
    expect(result()).toBeNull();
    await act(async () => found(here));
    expect(result()).toBeNull();
  });

  it("gives way to a region selected while it is looking", async () => {
    await open();
    press(button("Near me"));
    press(button("Map labuan"));
    await act(async () => found(here));
    expect(panel()).toHaveTextContent("Labuan");
    expect(result()).toBeNull();
  });

  it("ignores a boundary check that ends after a region was selected", async () => {
    let release!: (response: Response) => void;
    boundary = () => new Promise((resolve) => (release = resolve));
    await open();
    press(button("Near me"));
    let pending: void;
    act(() => {
      pending = found(here);
    });
    press(button("Map labuan"));
    await act(async () => {
      release(Response.json(nothingThere));
      await pending;
    });
    expect(result()).toBeNull();
    expect(panel()).toHaveTextContent("Labuan");
  });

  it("goes once its reading is no longer current", async () => {
    vi.useFakeTimers({ now: Date.parse(NOON), shouldAdvanceTime: true });
    await open("/map", testSnapshot("live", [["Cheras", "kuala-lumpur", 81, hoursBefore(1.9)]]));
    press(button("Near me"));
    await act(async () => found(here));
    expect(result()).toHaveTextContent("Cheras");
    await act(async () => vi.advanceTimersByTimeAsync(2 * 60_000));
    expect(result()).toHaveTextContent("Cheras");
    await act(async () => vi.advanceTimersByTimeAsync(10 * 60_000));
    expect(result()).toBeNull();
  });
});

describe("below the map", () => {
  it.each([
    ["en", "1 station", "0 stations", "No data"],
    ["bm", "1 stesen", "0 stesen", "Tiada data"],
  ])("counts the stations at each level in %s", async (lang, one, none, missing) => {
    await open("/map", testSnapshot("demo", [["Cheras", "kuala-lumpur", 81]]), lang);
    const legend = screen.getByTestId("map-legend");
    expect(legend).toHaveTextContent(one);
    expect(legend).toHaveTextContent(none);
    expect(legend).toHaveTextContent(missing);
  });

  it("has the provider's levels, source and refresh in live mode, and no demo or IPU", async () => {
    await open("/map", testSnapshot("live", [["Klang", "selangor", 125]]));
    expect(screen.getByTestId("map-legend")).toHaveTextContent("Unhealthy for sensitive groups");
    expect(screen.getByText(/Retrieved .* Unvalidated readings from WAQI/)).toBeVisible();
    expect(screen.getByRole("link", { name: "World Air Quality Index project" })).toBeVisible();
    expect(screen.getByText(/Current observations only\./)).toBeVisible();
    expect(screen.queryByRole("slider")).toBeNull();
    expect(screen.getByRole("main")).not.toHaveTextContent(/IPU|demo/i);
    expect(requests).toEqual([]);
    await act(async () => press(button("Get the latest readings")));
    expect(router.refresh).toHaveBeenCalledOnce();
  });

  it("replays in demo mode, and the time chosen holds on other pages without playing on", async () => {
    const page = await open();
    fireEvent.change(screen.getByRole("slider", { name: "Observation time" }), {
      target: { value: String(Date.parse(EARLIER)) },
    });
    await waitFor(() => expect(requests.some((url) => url.includes("at="))).toBe(true));
    await waitFor(() => expect(screen.getByTestId("map-time")).toHaveTextContent("08:00"));
    press(button("Play hourly observations"));
    await page.leave();
    expect(screen.getByTestId("elsewhere")).toHaveTextContent(`${EARLIER} false`);
  });

  it("keeps the page's explanation when live readings are not available", async () => {
    await open(
      "/map#region=selangor",
      testSnapshot("live", [], { status: "unavailable", stations: [], observations: [] }),
    );
    expect(screen.getByRole("main")).toHaveTextContent("Live readings aren't available right now");
    expect(screen.queryByTestId("map")).toBeNull();
    expect(address()).toBe("/map#region=selangor");
  });
});

describe("the ring of a station", () => {
  const ring = () => screen.getByTestId("map").getAttribute("data-ring");
  const reading = (value: number, at: string): TestReading => ["Klang", "selangor", value, at];

  it("belongs to the opening of the map, which knows the stations with a current reading", async () => {
    await open(
      "/map",
      testSnapshot("live", [reading(80, hoursBefore(2)), ["Ipoh", "perak", 40, hoursBefore(9)]]),
    );
    expect(ring()).toBe("none");
    expect(screen.getByTestId("map")).toHaveAttribute("data-fresh", "klang");
  });

  it("plays again around the stations with new readings, and not for a refresh without any", async () => {
    const first = testSnapshot("live", [reading(80, hoursBefore(2)), ["Ipoh", "perak", 40]]);
    const { refresh } = await open("/map", first);
    await refresh({ ...first });
    expect(ring()).toBe("none");
    await refresh(testSnapshot("live", [reading(85, hoursBefore(1)), ["Ipoh", "perak", 40]]));
    expect(ring()).toMatch(/^2026.*: klang$/);
  });

  it("does not play for another hour of the demo", async () => {
    const { refresh } = await open("/map", testSnapshot("demo", [reading(80, hoursBefore(2))]));
    await refresh(testSnapshot("demo", [reading(85, hoursBefore(1))]));
    expect(ring()).toBe("none");
  });
});

it("tells the map which place Home shows first", async () => {
  await open();
  expect(screen.getByTestId("map")).toHaveAttribute("data-home", "malaysia ");
  cleanup();
  localStorage.setItem("jerebu-place", JSON.stringify({ kind: "region", regionId: "perak" }));
  await open();
  expect(screen.getByTestId("map")).toHaveAttribute("data-home", "perak chosen");
});

describe("wind", () => {
  const layers = () => screen.getByRole("combobox", { name: "Map layers" });

  it("asks for nothing until a wind mode is chosen, then once", async () => {
    await open();
    expect(windRequests()).toEqual([]);
    fireEvent.change(layers(), { target: { value: "combined" } });
    expect(await screen.findByText("SYNTHETIC DEMO WIND")).toBeVisible();
    press(button("Map selangor"));
    press(button("Close"));
    await waitFor(noPanel);
    expect(windRequests()).toHaveLength(1);
  });

  it("starts over the levels by itself where the site says so, and asks once", async () => {
    windStart = true;
    await open();
    expect(layers()).toHaveValue("combined");
    expect(await screen.findByText("SYNTHETIC DEMO WIND")).toBeVisible();
    expect(windRequests()).toHaveLength(1);
    expect(localStorage.getItem("jerebu-wind")).toBeNull();
  });

  it("stays off for a visitor who chose the air alone", async () => {
    windStart = true;
    localStorage.setItem(
      "jerebu-wind",
      JSON.stringify({
        mode: "air",
        source: "demo",
        pattern: "varied",
        opacity: 0.8,
        shading: false,
        quality: "balanced",
      }),
    );
    await open();
    expect(layers()).toHaveValue("air");
    expect(windRequests()).toEqual([]);
  });

  it("says over the map that the wind is missing only to a visitor who asked for it", async () => {
    windStart = true;
    vi.mocked(fetch).mockImplementation(async () =>
      Response.json({ error: "Provider offline" }, { status: 503 }),
    );
    await open();
    expect(await screen.findByText("Provider offline")).toBeVisible();
    expect(screen.queryByText("Wind isn't available right now")).toBeNull();
    fireEvent.change(layers(), { target: { value: "wind" } });
    expect(await screen.findByText("Wind isn't available right now")).toBeVisible();
  });

  it("has one ink over the levels: no speed colours, and no settings for them", async () => {
    await open();
    fireEvent.change(layers(), { target: { value: "wind" } });
    await screen.findByText("SYNTHETIC DEMO WIND");
    const settings = screen.getByText("Wind settings").closest("details")!;
    settings.open = true;
    fireEvent.click(screen.getByRole("checkbox", { name: "Wind-speed shading" }));
    fireEvent.change(layers(), { target: { value: "combined" } });
    const note = "The lines show where the wind blows. Choose Wind to see its speed.";
    expect(screen.getByText(note)).toBeVisible();
    expect(screen.queryByLabelText(/Wind speed/)).toBeNull();
    expect(screen.queryByRole("slider", { name: "Trail opacity" })).toBeNull();
    expect(screen.queryByRole("checkbox", { name: "Wind-speed shading" })).toBeNull();
    expect(screen.getByRole("combobox", { name: "Rendering density" })).toBeVisible();
    // The choice made for wind alone is still there.
    fireEvent.change(layers(), { target: { value: "wind" } });
    expect(screen.queryByText(note)).toBeNull();
    expect(screen.getByRole("checkbox", { name: "Wind-speed shading" })).toBeChecked();
  });

  it("does not ask again as live readings age", async () => {
    vi.useFakeTimers({ now: Date.parse(NOON), shouldAdvanceTime: true });
    await open("/map", testSnapshot("live", KL_READINGS));
    fireEvent.change(layers(), { target: { value: "wind" } });
    await act(async () => vi.advanceTimersByTimeAsync(5 * 60_000));
    expect(windRequests()).toHaveLength(1);
    expect(windRequests()[0]).toContain("source=open-meteo");
  });

  it("offers no simulated wind beside live readings, and keeps the visitor's other settings", async () => {
    const chosen = {
      mode: "wind",
      source: "demo",
      pattern: "calm",
      paused: true,
      opacity: 0.4,
      shading: true,
      quality: "low",
    };
    localStorage.setItem("jerebu-wind", JSON.stringify(chosen));
    await open("/map", testSnapshot("live", KL_READINGS));
    expect(windRequests()).toHaveLength(1);
    expect(windRequests()[0]).toContain("source=open-meteo");
    const settings = screen.getByText("Wind settings").closest("details")!;
    settings.open = true;
    expect(screen.queryByText("Synthetic demo wind")).toBeNull();
    expect(screen.queryByRole("combobox", { name: "Demo field" })).toBeNull();
    expect(button("Start movement")).toBeVisible();
    expect(screen.getByRole("slider", { name: "Trail opacity" })).toHaveValue("0.4");
    expect(screen.getByRole("combobox", { name: "Rendering density" })).toHaveValue("low");
    expect(screen.getByRole("checkbox", { name: "Wind-speed shading" })).toBeChecked();
    press(button("Start movement"));
    expect(button("Pause movement")).toBeVisible();
    expect(localStorage.getItem("jerebu-motion")).toBe("moving");
    fireEvent.change(screen.getByRole("combobox", { name: "Rendering density" }), {
      target: { value: "high" },
    });
    expect(JSON.parse(localStorage.getItem("jerebu-wind")!)).toEqual({
      ...chosen,
      source: "open-meteo",
      quality: "high",
    });
    expect(button("Pause movement")).toBeVisible();
  });

  it("offers both winds in demo mode", async () => {
    await open();
    fireEvent.change(layers(), { target: { value: "wind" } });
    const source = screen.getByRole("combobox", { name: "Wind source", hidden: true });
    expect(within(source).getAllByRole("option", { hidden: true })).toHaveLength(2);
    expect(source).toHaveValue("demo");
  });

  it("describes the simulated wind in Malay", async () => {
    await open("/map", undefined, "bm");
    fireEvent.change(screen.getByRole("combobox", { name: "Lapisan peta" }), {
      target: { value: "wind" },
    });
    expect(await screen.findByText("ANGIN DEMO SINTETIK")).toBeVisible();
    expect(document.body).not.toHaveTextContent(/deterministic/i);
  });

  it("hides the level colours from the legend in wind only", async () => {
    await open();
    fireEvent.change(layers(), { target: { value: "wind" } });
    expect(screen.queryByTestId("map-legend")).toBeNull();
    expect(await screen.findByLabelText(/Wind speed/)).toBeVisible();
  });

  it("announces the wind of a point in a place that was there before", async () => {
    await open();
    fireEvent.change(layers(), { target: { value: "wind" } });
    await screen.findByText("SYNTHETIC DEMO WIND");
    const sample = screen.getByTestId("wind-sample");
    expect(sample).toHaveAttribute("role", "status");
    expect(sample).toBeEmptyDOMElement();
    fireEvent.click(screen.getByText("Inspect wind"));
    expect(screen.getByTestId("wind-sample")).toBe(sample);
    expect(sample).toHaveTextContent("Press the map to see its wind.");
    press(button("Stop inspecting wind"));
    expect(sample).toBeEmptyDOMElement();
  });

  it("closes its settings on Escape and on a press outside, and leaves the region open", async () => {
    await open("/map#region=selangor");
    fireEvent.change(layers(), { target: { value: "combined" } });
    const summary = screen.getByText("Wind settings");
    const settings = summary.closest("details")!;
    settings.open = true;
    const source = screen.getByRole("combobox", { name: "Wind source" });
    source.focus();
    fireEvent.keyDown(source, { key: "Escape" });
    expect(settings.open).toBe(false);
    expect(summary.closest("summary")).toHaveFocus();
    expect(panel()).toBeVisible();
    settings.open = true;
    fireEvent.pointerDown(source);
    expect(settings.open).toBe(true);
    fireEvent.pointerDown(document.body);
    expect(settings.open).toBe(false);
  });
});

it("gives the map the theme, and changes it without a new selection", async () => {
  localStorage.setItem("jerebu-theme", "light");
  await open("/map#region=selangor");
  expect(screen.getByTestId("map")).toHaveAttribute("data-theme", "light");
  press(button(/Theme/));
  press(screen.getByRole("menuitemradio", { name: "Dark" }));
  expect(screen.getByTestId("map")).toHaveAttribute("data-theme", "dark");
  expect(panel()).toHaveTextContent("Selangor");
});

it("speaks Malay", async () => {
  await open(
    "/map#region=selangor",
    testSnapshot("demo", [["Klang", "selangor", 33]] satisfies TestReading[]),
    "bm",
  );
  expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(/^Peta$/);
  expect(panel()).toHaveTextContent("1 stesen melaporkan: Klang, 10:00");
  expect(within(panel()).getByRole("link", { name: /Lihat butiran/ })).toBeVisible();
  expect(button("Senarai")).toBeVisible();
});

describe("the drawing from the tile on Home", () => {
  const drawing = () => screen.queryByTestId("map-drawing");
  const wait = (ms: number) => act(() => vi.advanceTimersByTime(ms));
  const covered = () => screen.getByTestId("map").dataset.covered;
  const drawn = () => fireEvent.click(button("Regions are drawn"));
  beforeEach(() => {
    vi.useFakeTimers({ toFake: ["setTimeout", "clearTimeout"] });
    Object.assign(document, { startViewTransition: vi.fn() });
  });
  afterEach(() => {
    vi.useRealTimers();
    leftHome();
    Reflect.deleteProperty(document, "startViewTransition");
  });

  it("is not there on any other visit", async () => {
    await open();
    expect(drawing()).toBeNull();
    expect(covered()).toBe("false");
  });

  it("covers the map until the regions are drawn, then fades and goes", async () => {
    leaveFromTile();
    await open();
    expect(drawing()).toHaveAttribute("aria-hidden", "true");
    expect(within(drawing()!).getByTestId("still-map")).toBeInTheDocument();
    wait(3000);
    expect(drawing()).not.toHaveAttribute("data-leaving");
    expect(covered()).toBe("true");
    drawn();
    expect(drawing()).toHaveAttribute("data-leaving");
    expect(covered()).toBe("false");
    wait(170);
    expect(drawing()).not.toBeNull();
    wait(20);
    expect(drawing()).toBeNull();
  });

  it("has grown before it fades, also when the map is faster", async () => {
    leaveFromTile();
    await open();
    drawn();
    wait(390);
    expect(drawing()).not.toHaveAttribute("data-leaving");
    wait(20);
    expect(drawing()).toHaveAttribute("data-leaving");
  });

  it("goes with a map that cannot start", async () => {
    map.fails = true;
    leaveFromTile();
    await open();
    expect(drawing()).toBeNull();
    expect(list()).toBeVisible();
  });
});
