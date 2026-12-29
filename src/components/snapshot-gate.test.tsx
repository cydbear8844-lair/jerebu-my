// @vitest-environment jsdom
import { Component, startTransition, Suspense, useState, type ReactNode } from "react";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { summarizeRegion } from "@/lib/domain";
import { siteReachable } from "@/lib/reachable";
import type { Observation, Snapshot, Station } from "@/lib/types";
import { RefreshReadings } from "./refresh-readings";
import { SnapshotGate, useSnapshotView } from "./snapshot-gate";

const { router, navigation } = vi.hoisted(() => {
  const router = { refresh: vi.fn() };
  return { router, navigation: { router } };
});
vi.mock("next/navigation", () => ({ useRouter: () => navigation.router }));
vi.mock("@/lib/reachable", () => ({ siteReachable: vi.fn() }));

const MINUTE = 60_000;
const start = Date.parse("2026-12-21T04:00:00.000Z");
const iso = (minutes: number) => new Date(start + minutes * MINUTE).toISOString();
const station: Station = {
  id: "waqi-1",
  regionId: "selangor",
  name: "Shah Alam",
  coordinates: [101.5, 3.1],
};
const selection = { sourceId: "waqi", indexScale: "WAQI_AQI", observationKind: "observed" };

/** A live snapshot retrieved `minutes` after the start, with a reading taken 30 minutes before. */
function liveSnapshot(minutes: number, value: number): Snapshot {
  const asOf = iso(minutes);
  const observations: Observation[] = [
    {
      stationId: station.id,
      ...selection,
      observedAt: iso(minutes - 30),
      fetchedAt: asOf,
      value,
      qualityFlags: ["unvalidated"],
    },
  ];
  return {
    mode: "live",
    status: "available",
    message: "WAQI latest observations.",
    asOf,
    sourceId: "waqi",
    indexScale: "WAQI_AQI",
    stations: [station],
    observations,
    summaries: [summarizeRegion("selangor", [station], observations, asOf, selection)],
  };
}
const demo: Snapshot = {
  mode: "demo",
  status: "available",
  message: "Demo",
  asOf: "2026-09-21T04:00:00.000Z",
  sourceId: "demo-mys-ipu",
  indexScale: "MY_IPU",
  stations: [],
  observations: [],
  summaries: [],
};

type View = ReturnType<typeof useSnapshotView>;
let views: View[];
let deliver: (next: Promise<Snapshot>) => void;
let rerenderGate: () => void;
let goTo: (page: string) => void;
const view = () => views.at(-1)!;
const region = () => view().snapshot.summaries[0];

function Probe() {
  const current = useSnapshotView();
  views.push(current);
  return <p>Readings</p>;
}
// One element for every render, so the probe renders again only when the view changes.
const probe = <Probe />;
/** Stands in for the shell's boundary, which shows the error screen. */
class Boundary extends Component<{ children: ReactNode }, { failed: boolean }> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  render() {
    return this.state.failed ? <p>Error screen</p> : this.props.children;
  }
}
function Harness({ first, children = probe }: { first: Promise<Snapshot>; children?: ReactNode }) {
  // One state for page and readings, as in the Next.js router, so that React ties their changes.
  const [{ promise, page }, setRoute] = useState({ promise: first, page: "Home" });
  const [, setCount] = useState(0);
  // eslint-disable-next-line react-hooks/globals -- stands in for the server sending a new promise
  deliver = (next) => setRoute((route) => ({ ...route, promise: next }));
  // eslint-disable-next-line react-hooks/globals
  rerenderGate = () => setCount((count) => count + 1);
  // eslint-disable-next-line react-hooks/globals -- a link, which Next.js follows in a transition
  goTo = (next) => startTransition(() => setRoute((route) => ({ ...route, page: next })));
  return (
    <Boundary>
      <h1>{page}</h1>
      <Suspense fallback={<p>Loading</p>}>
        <SnapshotGate promise={promise}>{children}</SnapshotGate>
      </Suspense>
    </Boundary>
  );
}
async function open(snapshot: Snapshot, children?: ReactNode) {
  const first = Promise.resolve(snapshot);
  let result!: ReturnType<typeof render>;
  await act(async () => {
    result = render(<Harness first={first}>{children}</Harness>);
  });
  return result;
}
/** Time passes with timers running, as in a tab left open. */
const pass = (minutes: number) =>
  act(async () => {
    await vi.advanceTimersByTimeAsync(minutes * MINUTE);
  });
/** Time passes with no timer running, as on a sleeping device. */
const sleep = (minutes: number) => vi.setSystemTime(Date.now() + minutes * MINUTE);
async function setVisibility(state: "visible" | "hidden") {
  vi.spyOn(document, "visibilityState", "get").mockReturnValue(state);
  vi.spyOn(document, "hidden", "get").mockReturnValue(state === "hidden");
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
  });
}
const setOnline = (online: boolean) => vi.spyOn(navigator, "onLine", "get").mockReturnValue(online);
/** The network comes back, as the browser reports it. */
async function reconnect() {
  setOnline(true);
  await act(async () => {
    window.dispatchEvent(new Event("online"));
  });
}
/** Leaves the next connection check running until the test answers it. */
function holdCheck() {
  let answer!: (reachable: boolean) => void;
  vi.mocked(siteReachable).mockReturnValueOnce(
    new Promise((resolve) => {
      answer = resolve;
    }),
  );
  return (reachable: boolean) => act(async () => answer(reachable));
}
/** The site answers a refresh with a new load, which the test ends. */
function holdLoad() {
  let finish!: (snapshot: Snapshot) => void;
  let fail!: (error: Error) => void;
  const load = new Promise<Snapshot>((resolve, reject) => {
    finish = resolve;
    fail = reject;
  });
  router.refresh.mockImplementationOnce(() => deliver(load));
  return {
    finish: (snapshot: Snapshot) => act(async () => finish(snapshot)),
    fail: () => act(async () => fail(new Error("Connection closed."))),
  };
}
async function showPage(persisted: boolean) {
  await act(async () => {
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted }));
  });
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.setSystemTime(start);
  views = [];
  // By default a refresh asks for new readings that stay on their way.
  router.refresh.mockReset().mockImplementation(() => deliver(new Promise(() => {})));
  navigation.router = router;
  vi.mocked(siteReachable).mockReset().mockResolvedValue(true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const at = new URL(url, "http://localhost").searchParams.get("at");
      const body = at
        ? { ...demo, asOf: at }
        : { start: "2026-08-22T04:00:00.000Z", end: demo.asOf, frames: [] };
      return { ok: true, json: async () => body } as Response;
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it("waits for the readings, then first shows exactly what the server sent", async () => {
  vi.setSystemTime(start + 10 * 365 * 24 * 60 * MINUTE);
  let resolve!: (snapshot: Snapshot) => void;
  const first = new Promise<Snapshot>((done) => {
    resolve = done;
  });
  await act(async () => {
    render(<Harness first={first} />);
  });
  expect(screen.getByText("Loading")).toBeInTheDocument();
  const sent = liveSnapshot(0, 81);
  await act(async () => resolve(sent));
  expect(screen.getByText("Readings")).toBeInTheDocument();
  expect(views[0].snapshot).toBe(sent);
  expect(views[0].retrievedAt).toBe(iso(0));
  expect(region().value).toBe(81);
});

it("drops a live reading once it passes the limit in an open tab", async () => {
  await open(liveSnapshot(0, 81));
  await pass(90);
  expect(view().snapshot.asOf).toBe(iso(90));
  expect(region().value).toBe(81);
  await pass(1);
  expect(region()).toMatchObject({ value: null, status: "stale" });
  expect(view().retrievedAt).toBe(iso(0));
  expect(router.refresh).not.toHaveBeenCalled();
});

it("never reloads from the minute timer, however old the readings are", async () => {
  await open(liveSnapshot(0, 81));
  await pass(300);
  expect(router.refresh).not.toHaveBeenCalled();
});

it("reloads once when someone returns after an hour, and again only for a new snapshot", async () => {
  await open(liveSnapshot(0, 81));
  sleep(59);
  await setVisibility("visible");
  expect(view().snapshot.asOf).toBe(iso(59));
  expect(router.refresh).not.toHaveBeenCalled();
  sleep(2);
  await setVisibility("hidden");
  expect(router.refresh).not.toHaveBeenCalled();
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(1);
  sleep(120);
  await setVisibility("visible");
  await showPage(true);
  expect(router.refresh).toHaveBeenCalledTimes(1);

  await act(async () => deliver(Promise.resolve(liveSnapshot(181, 42))));
  sleep(59);
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(1);
  sleep(2);
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(2);
});

it("rechecks at once when the page comes back from the Back cache", async () => {
  await open(liveSnapshot(0, 81));
  sleep(121);
  await showPage(false);
  expect(region().value).toBe(81);
  expect(router.refresh).not.toHaveBeenCalled();
  await showPage(true);
  expect(region()).toMatchObject({ value: null, status: "stale" });
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("rechecks but does not reload on an offline return, then reloads on the next online one", async () => {
  await open(liveSnapshot(0, 81));
  sleep(121);
  setOnline(false);
  await setVisibility("visible");
  expect(region()).toMatchObject({ value: null, status: "stale" });
  await showPage(true);
  expect(router.refresh).not.toHaveBeenCalled();
  await setVisibility("hidden");
  setOnline(true);
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("reloads once when the network comes back after an offline return", async () => {
  await open(liveSnapshot(0, 81));
  sleep(61);
  setOnline(false);
  await setVisibility("visible");
  expect(router.refresh).not.toHaveBeenCalled();
  await reconnect();
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await reconnect();
  await setVisibility("visible");
  await showPage(true);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("waits for the next return when the network comes back while the tab is hidden", async () => {
  await open(liveSnapshot(0, 81));
  sleep(61);
  setOnline(false);
  await setVisibility("visible");
  await setVisibility("hidden");
  await reconnect();
  expect(router.refresh).not.toHaveBeenCalled();
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("does not reload when the network comes back before the hour has passed", async () => {
  await open(liveSnapshot(0, 81));
  sleep(59);
  setOnline(false);
  await setVisibility("visible");
  await reconnect();
  expect(router.refresh).not.toHaveBeenCalled();
});

it("does not reload an open tab whose network drops and returns with no visit to make up for", async () => {
  await open(liveSnapshot(0, 81));
  await pass(90);
  await reconnect();
  expect(router.refresh).not.toHaveBeenCalled();
});

it("keeps an expired reading expired when the device clock is set back", async () => {
  await open(liveSnapshot(0, 81));
  await pass(91);
  expect(region().value).toBeNull();
  sleep(-60);
  await setVisibility("visible");
  expect(view().snapshot.asOf).toBe(iso(91));
  expect(region().value).toBeNull();
  await pass(5);
  expect(view().snapshot.asOf).toBe(iso(96));
  // The readings are 91 minutes old, whatever the clock says, so the return reloads them.
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("still expires a current reading after the device clock is set back", async () => {
  await open(liveSnapshot(0, 81));
  await pass(60);
  sleep(-24 * 60);
  await pass(32);
  expect(region()).toMatchObject({ value: null, status: "stale" });
});

it("starts afresh for a new snapshot after the device clock is set back", async () => {
  await open(liveSnapshot(0, 81));
  await pass(91);
  sleep(-60);
  const next = liveSnapshot(80, 42);
  await act(async () => deliver(Promise.resolve(next)));
  expect(view().snapshot).toBe(next);
  await pass(5);
  expect(view().snapshot.asOf).toBe(iso(85));
  expect(region().value).toBe(42);
});

it("keeps the automatic reload for later when the site does not answer", async () => {
  await open(liveSnapshot(0, 81));
  sleep(61);
  vi.mocked(siteReachable).mockResolvedValue(false);
  await setVisibility("visible");
  expect(siteReachable).toHaveBeenCalledTimes(1);
  expect(view()).toMatchObject({ refreshing: false, refreshFailed: false });
  await pass(10);
  expect(siteReachable).toHaveBeenCalledTimes(1);
  await reconnect();
  expect(siteReachable).toHaveBeenCalledTimes(2);
  expect(router.refresh).not.toHaveBeenCalled();
  vi.mocked(siteReachable).mockResolvedValue(true);
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await setVisibility("visible");
  await reconnect();
  expect(siteReachable).toHaveBeenCalledTimes(3);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("does not check the connection when the browser already knows it is offline", async () => {
  await open(liveSnapshot(0, 81));
  sleep(61);
  setOnline(false);
  await setVisibility("visible");
  expect(siteReachable).not.toHaveBeenCalled();
});

it("runs one check and one reload when return events arrive together", async () => {
  await open(liveSnapshot(0, 81));
  sleep(61);
  const answer = holdCheck();
  await act(async () => {
    document.dispatchEvent(new Event("visibilitychange"));
    window.dispatchEvent(Object.assign(new Event("pageshow"), { persisted: true }));
    window.dispatchEvent(new Event("online"));
  });
  expect(view().refreshing).toBe(true);
  await showPage(true);
  expect(siteReachable).toHaveBeenCalledTimes(1);
  expect(router.refresh).not.toHaveBeenCalled();
  await answer(true);
  expect(siteReachable).toHaveBeenCalledTimes(1);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it.each([
  ["live", liveSnapshot(0, 81)],
  ["demo", demo],
])("says when the visitor's %s refresh fails, then lets it succeed", async (_, snapshot) => {
  await open(snapshot);
  expect(view()).toMatchObject({ refreshing: false, refreshFailed: false });
  let answer = holdCheck();
  await act(async () => view().refresh());
  expect(view()).toMatchObject({ refreshing: true, refreshFailed: false });
  await answer(false);
  expect(view()).toMatchObject({ refreshing: false, refreshFailed: true });
  expect(view().snapshot).toBe(snapshot);
  expect(router.refresh).not.toHaveBeenCalled();

  answer = holdCheck();
  router.refresh.mockImplementationOnce(() => deliver(Promise.resolve({ ...snapshot })));
  await act(async () => view().refresh());
  expect(view()).toMatchObject({ refreshing: true, refreshFailed: false });
  await answer(true);
  expect(view()).toMatchObject({ refreshing: false, refreshFailed: false });
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await act(async () => view().refresh());
  expect(router.refresh).toHaveBeenCalledTimes(2);
});

it("clears a failed refresh when a new snapshot arrives", async () => {
  await open(liveSnapshot(0, 81));
  vi.mocked(siteReachable).mockResolvedValueOnce(false);
  await act(async () => view().refresh());
  expect(view().refreshFailed).toBe(true);
  await act(async () => deliver(Promise.resolve(liveSnapshot(1, 42))));
  expect(view().refreshFailed).toBe(false);
});

it("ignores repeated presses until the refresh has ended, then accepts the next", async () => {
  await open(liveSnapshot(0, 81));
  const load = holdLoad();
  const answer = holdCheck();
  await act(async () => {
    view().refresh();
    view().refresh();
  });
  await act(async () => view().refresh());
  await answer(true);
  expect(view().refreshing).toBe(true);
  await act(async () => view().refresh());
  expect(siteReachable).toHaveBeenCalledTimes(1);
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await load.finish(liveSnapshot(1, 42));
  expect(view().refreshing).toBe(false);
  await act(async () => view().refresh());
  expect(router.refresh).toHaveBeenCalledTimes(2);
});

it("counts the visitor's refresh as the automatic reload once it goes through", async () => {
  await open(liveSnapshot(0, 81));
  await act(async () => view().refresh());
  expect(router.refresh).toHaveBeenCalledTimes(1);
  sleep(61);
  await setVisibility("visible");
  expect(siteReachable).toHaveBeenCalledTimes(1);
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("still owes the automatic reload when the visitor's refresh fails during a return", async () => {
  await open(liveSnapshot(0, 81));
  sleep(61);
  const answer = holdCheck();
  await act(async () => view().refresh());
  await setVisibility("visible");
  await answer(false);
  expect(view().refreshFailed).toBe(true);
  await reconnect();
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it.each([true, false])("ignores a check answered %s after a new snapshot", async (reachable) => {
  await open(liveSnapshot(0, 81));
  const answer = holdCheck();
  await act(async () => view().refresh());
  const next = liveSnapshot(1, 42);
  await act(async () => deliver(Promise.resolve(next)));
  expect(view()).toMatchObject({ refreshing: false, refreshFailed: false });
  const renders = views.length;
  await answer(reachable);
  expect(router.refresh).not.toHaveBeenCalled();
  expect(views).toHaveLength(renders);
  await act(async () => view().refresh());
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("ignores a check answered after the gate has gone", async () => {
  const { unmount } = await open(liveSnapshot(0, 81));
  const answer = holdCheck();
  await act(async () => view().refresh());
  unmount();
  await answer(true);
  expect(router.refresh).not.toHaveBeenCalled();
});

it("replaces the old live snapshot after a refresh and measures age from the new load", async () => {
  await open(liveSnapshot(0, 81));
  await pass(100);
  expect(region().value).toBeNull();
  const load = holdLoad();
  await act(async () => view().refresh());
  expect(router.refresh).toHaveBeenCalledTimes(1);
  expect(view().refreshing).toBe(true);
  expect(screen.getByText("Readings")).toBeVisible();

  const next = liveSnapshot(100, 42);
  await load.finish(next);
  expect(view().refreshing).toBe(false);
  expect(view().snapshot).toBe(next);
  expect(view().retrievedAt).toBe(iso(100));
  await pass(10);
  expect(view().snapshot.asOf).toBe(iso(110));
  expect(region().value).toBe(42);
});

it("follows a link at once while a refresh is loading, and takes the readings when they arrive", async () => {
  await open(liveSnapshot(0, 81));
  const load = holdLoad();
  await act(async () => view().refresh());
  expect(view().refreshing).toBe(true);
  await act(async () => goTo("About"));
  expect(screen.getByRole("heading")).toHaveTextContent("About");
  expect(screen.getByText("Readings")).toBeVisible();
  expect(view().refreshing).toBe(true);
  expect(region().value).toBe(81);
  const next = liveSnapshot(1, 42);
  await load.finish(next);
  expect(view()).toMatchObject({ snapshot: next, refreshing: false });
  expect(screen.getByRole("heading")).toHaveTextContent("About");
});

it("ignores an older load that ends after a newer one, and refreshes until the newest ends", async () => {
  await open(liveSnapshot(0, 81));
  const older = holdLoad();
  await act(async () => view().refresh());
  const newer = holdLoad();
  await act(async () => router.refresh());
  await older.finish(liveSnapshot(1, 42));
  expect(view().refreshing).toBe(true);
  expect(region().value).toBe(81);
  await newer.finish(liveSnapshot(2, 63));
  expect(view().refreshing).toBe(false);
  expect(region().value).toBe(63);
});

it("does not take an older load over a newer one that has ended", async () => {
  await open(liveSnapshot(0, 81));
  const older = holdLoad();
  await act(async () => view().refresh());
  const newer = holdLoad();
  await act(async () => router.refresh());
  await newer.finish(liveSnapshot(2, 63));
  await older.finish(liveSnapshot(1, 42));
  expect(region().value).toBe(63);
  await older.fail();
  expect(region().value).toBe(63);
});

it("shows the error screen when the load of the visitor's refresh breaks off", async () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  await open(liveSnapshot(0, 81));
  const load = holdLoad();
  await act(async () => view().refresh());
  await load.fail();
  expect(screen.getByText("Error screen")).toBeVisible();
});

/** The one automatic reload, on a return 61 minutes after a load whose reading was 0 minutes old. */
async function returnAfterAnHour() {
  const first = liveSnapshot(0, 81);
  first.observations[0].observedAt = iso(0);
  await open(first);
  sleep(61);
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(1);
}
const unavailable = (minutes: number): Snapshot => ({
  ...liveSnapshot(minutes, 81),
  status: "unavailable",
  stations: [],
  observations: [],
  summaries: [summarizeRegion("selangor", [], [], iso(minutes))],
});
/** Available, but its only reading is three hours old. */
const allOld = (minutes: number): Snapshot => ({
  ...liveSnapshot(minutes - 180, 55),
  asOf: iso(minutes),
  summaries: [
    summarizeRegion(
      "selangor",
      [station],
      liveSnapshot(minutes - 180, 55).observations,
      iso(minutes),
      selection,
    ),
  ],
});

it.each([
  ["is unavailable", unavailable(61)],
  ["has no current reading", allOld(61)],
  ["breaks off", null],
])("keeps readings that are still current when an automatic reload %s", async (_, answer) => {
  const load = holdLoad();
  await returnAfterAnHour();
  if (answer) await load.finish(answer);
  else await load.fail();
  expect(view()).toMatchObject({ refreshing: false, refreshFailed: false, retrievedAt: iso(0) });
  expect(view().snapshot).toMatchObject({ status: "available", asOf: iso(61) });
  expect(region()).toMatchObject({ value: 81, contributorObservedAt: iso(0) });
  // One automatic reload for each snapshot, also when it brought nothing.
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(1);
  // They grow old as always.
  await pass(60);
  expect(region()).toMatchObject({ value: null, status: "stale" });
  await act(async () => view().refresh());
  expect(router.refresh).toHaveBeenCalledTimes(2);
});

it("takes the answer of an automatic reload when no reading is current any more", async () => {
  const load = holdLoad();
  await returnAfterAnHour();
  // Two hours pass on a sleeping device, with no timer to age the readings, before the answer.
  sleep(60);
  await load.finish(unavailable(121));
  expect(view().snapshot.status).toBe("unavailable");
});

it("shows the unavailable answer when the visitor pressed during the automatic reload", async () => {
  const load = holdLoad();
  await returnAfterAnHour();
  await act(async () => view().refresh());
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await load.finish(unavailable(61));
  expect(view().snapshot.status).toBe("unavailable");
});

it("tells the visitor who pressed during an automatic check that it failed", async () => {
  await open(liveSnapshot(0, 81));
  sleep(61);
  const answer = holdCheck();
  await setVisibility("visible");
  await act(async () => view().refresh());
  await answer(false);
  expect(siteReachable).toHaveBeenCalledTimes(1);
  expect(view()).toMatchObject({ refreshing: false, refreshFailed: true });
  expect(router.refresh).not.toHaveBeenCalled();
});

it("gives the message under the button that was pressed during an automatic check", async () => {
  await open(liveSnapshot(0, 81), <RefreshReadings className="tile-button" />);
  sleep(61);
  const answer = holdCheck();
  await setVisibility("visible");
  expect(screen.getByRole("status")).toBeEmptyDOMElement();
  fireEvent.click(screen.getByRole("button", { name: "Get the latest readings" }));
  expect(screen.getByRole("status")).toHaveTextContent("Getting the latest readings");
  await answer(false);
  expect(screen.getByRole("status")).toHaveTextContent("We couldn't reach the site");
});

it("keeps the automatic reload for the next return when a refresh ends without a load", async () => {
  await open(liveSnapshot(0, 81));
  sleep(61);
  router.refresh.mockImplementationOnce(() => {});
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(1);
  expect(view().refreshing).toBe(false);
  await pass(5);
  expect(router.refresh).toHaveBeenCalledTimes(1);
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(2);
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(2);
});

it("shows an unavailable snapshot after a failed refresh, with its reason", async () => {
  await open(liveSnapshot(0, 81));
  const summary = { ...summarizeRegion("selangor", [], [], iso(5)), status: "source-error" };
  await act(async () =>
    deliver(
      Promise.resolve({
        ...liveSnapshot(5, 81),
        status: "unavailable",
        stations: [],
        observations: [],
        summaries: [summary],
      }),
    ),
  );
  await pass(5);
  expect(view().snapshot).toMatchObject({ status: "unavailable", observations: [] });
  expect(region()).toEqual(summary);
});

it("leaves demo time to the playback and never ages or reloads it", async () => {
  await open(demo);
  await pass(180);
  setOnline(false);
  await setVisibility("visible");
  await reconnect();
  await showPage(true);
  expect(view().snapshot).toBe(demo);
  expect(router.refresh).not.toHaveBeenCalled();
});

it("keeps the visitor's demo time through a refresh", async () => {
  const earlier = "2026-09-21T02:00:00.000Z";
  await open(demo);
  await act(async () => view().playback.seek(earlier));
  await act(async () => {
    await vi.advanceTimersByTimeAsync(100);
  });
  expect(view().snapshot.asOf).toBe(earlier);
  router.refresh.mockImplementation(() => deliver(Promise.resolve({ ...demo })));
  await act(async () => view().refresh());
  expect(router.refresh).toHaveBeenCalledTimes(1);
  expect(view().snapshot.asOf).toBe(earlier);
  expect(view().retrievedAt).toBe(demo.asOf);
});

it.each([
  ["live", liveSnapshot(0, 81)],
  ["demo", demo],
])("gives the same %s view when nothing changed", async (_, snapshot) => {
  await open(snapshot);
  await pass(1);
  const before = view();
  const renders = views.length;
  await act(async () => rerenderGate());
  await setVisibility("visible");
  expect(view()).toBe(before);
  expect(views).toHaveLength(renders);
});

it("keeps the age and the single reload when its effect has to run again", async () => {
  await open(liveSnapshot(0, 81));
  sleep(61);
  await setVisibility("visible");
  expect(router.refresh).toHaveBeenCalledTimes(1);
  navigation.router = { ...router };
  await act(async () => rerenderGate());
  await pass(1);
  await setVisibility("visible");
  expect(view().snapshot.asOf).toBe(iso(62));
  expect(router.refresh).toHaveBeenCalledTimes(1);
});

it("removes its timer and listeners on unmount", async () => {
  const { unmount } = await open(liveSnapshot(0, 81));
  expect(vi.getTimerCount()).toBe(1);
  sleep(120);
  setOnline(false);
  await setVisibility("visible");
  unmount();
  expect(vi.getTimerCount()).toBe(0);
  await reconnect();
  await setVisibility("visible");
  await showPage(true);
  expect(router.refresh).not.toHaveBeenCalled();
});

it("refuses to be read outside the gate", () => {
  vi.spyOn(console, "error").mockImplementation(() => {});
  expect(() => render(<Probe />)).toThrow("SnapshotGate");
});
