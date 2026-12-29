// @vitest-environment jsdom
import { act, cleanup, renderHook } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { REGIONS } from "./regions";
import { useMapRegion } from "./use-map-region";

/** As in Next.js: a new object after each change of the address, whatever part of it changed. */
const next = vi.hoisted(() => ({ params: null as object | null }));
vi.mock("next/navigation", () => ({ useSearchParams: () => next.params }));
// The query of the hook's own page never names the region, so nothing may read this.
const newParams = () => new URLSearchParams("region=johor");

const regionOf = (slug: string) => REGIONS.find((region) => region.slug === slug)!;
const address = () => window.location.pathname + window.location.search + window.location.hash;
function start(at = "/map") {
  window.history.replaceState({ __NA: true }, "", at);
  next.params = newParams();
  const { result, rerender, unmount } = renderHook(() => useMapRegion());
  return {
    unmount,
    open: (slug: string) => act(() => result.current.open(regionOf(slug))),
    close: () => act(() => result.current.close()),
    shown: () => result.current.region?.slug,
    /** `router.refresh()`: Next.js writes the entry anew, without what others kept in it. */
    refresh() {
      window.history.replaceState({ __NA: true }, "", address());
      rerender();
    },
    /** A link of Next.js: it adds the entry itself, which no event tells. */
    follow(link: string) {
      window.history.pushState({ __NA: true }, "", link);
      next.params = newParams();
      rerender();
    },
  };
}
const landed = () =>
  act(
    () =>
      new Promise<void>((resolve) =>
        window.addEventListener("popstate", () => resolve(), { once: true }),
      ),
  );
/** Time for a second step back, which must not come. */
const pause = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 50)));

beforeEach(() => {
  window.history.pushState({ page: "before" }, "", "/places");
  window.history.pushState({ __NA: true }, "", "/map");
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

it("goes back on closing, also after the readings were refreshed", async () => {
  const map = start();
  map.open("sabah");
  map.refresh();
  const back = vi.spyOn(window.history, "back");
  map.close();
  expect(back).toHaveBeenCalledOnce();
  await landed();
  expect(address()).toBe("/map");
});

it("still knows its entry after a refresh and then a reload", async () => {
  const map = start();
  map.open("sabah");
  map.refresh();
  map.unmount();
  const { result } = renderHook(() => useMapRegion());
  const back = vi.spyOn(window.history, "back");
  act(() => result.current.close());
  expect(back).toHaveBeenCalledOnce();
  await landed();
});

it("does not take a direct visit for its own entry after Back and Forward", async () => {
  // A link to a region, then another one opened from the map.
  const map = start("/map#region=perak");
  map.close();
  map.open("sabah");
  act(() => window.history.back());
  await landed();
  act(() => window.history.forward());
  await landed();
  const back = vi.spyOn(window.history, "back");
  map.close();
  expect(back).toHaveBeenCalledOnce();
  await landed();
  expect(address()).toBe("/map");
  window.history.replaceState({ __NA: true }, "", "/map#region=perak");
  map.close();
  expect(back).toHaveBeenCalledOnce();
  expect(address()).toBe("/map");
});

it("adds one entry for a double press, before the page has shown the region", () => {
  const map = start();
  const before = window.history.length;
  map.open("sabah");
  map.open("sabah");
  map.open("perak");
  expect(window.history.length).toBe(before + 1);
  expect(address()).toBe("/map#region=perak");
});

it("goes back once for two quick closes, and once more has nothing to close", async () => {
  const map = start();
  map.open("sabah");
  const back = vi.spyOn(window.history, "back");
  map.close();
  map.close();
  await landed();
  map.close();
  await pause();
  expect(back).toHaveBeenCalledOnce();
  expect(address()).toBe("/map");
});

it("shows the region of the address, and follows Back and Forward", async () => {
  const map = start("/map#region=perak");
  expect(map.shown()).toBe("perak");
  map.close();
  expect(map.shown()).toBeUndefined();
  map.open("sabah");
  map.open("labuan");
  expect(map.shown()).toBe("labuan");
  act(() => window.history.back());
  await landed();
  expect(map.shown()).toBeUndefined();
  act(() => window.history.forward());
  await landed();
  expect(map.shown()).toBe("labuan");
});

describe("a link of Next.js to the page itself", () => {
  it("closes the region, and Back and Forward go through both entries", async () => {
    const map = start();
    map.open("sabah");
    map.follow("/map");
    expect(map.shown()).toBeUndefined();
    act(() => window.history.back());
    await landed();
    expect(map.shown()).toBe("sabah");
    act(() => window.history.forward());
    await landed();
    expect(map.shown()).toBeUndefined();
  });

  it("opens the region it names, which is not an entry of the map", () => {
    const map = start();
    map.follow("/map#region=perak");
    expect(map.shown()).toBe("perak");
    const back = vi.spyOn(window.history, "back");
    map.close();
    expect(back).not.toHaveBeenCalled();
    expect(address()).toBe("/map");
  });

  it("leaves the mark with the entry it belongs to", async () => {
    const map = start();
    map.open("sabah");
    map.follow("/map");
    expect(window.history.state).toEqual({ __NA: true });
    map.open("perak");
    const back = vi.spyOn(window.history, "back");
    map.close();
    await landed();
    expect(address()).toBe("/map");
    act(() => window.history.back());
    await landed();
    expect(map.shown()).toBe("sabah");
    map.close();
    await landed();
    expect(back).toHaveBeenCalledTimes(3);
    expect(address()).toBe("/map");
    act(() => window.history.back());
    await landed();
    expect(address()).toBe("/places");
  });

  it("lets a region close again when the link came before the step back", () => {
    const map = start();
    map.open("sabah");
    const back = vi.spyOn(window.history, "back").mockImplementation(() => {});
    map.close();
    map.follow("/map");
    map.open("perak");
    map.close();
    expect(back).toHaveBeenCalledTimes(2);
  });
});

it("closes a region that the address no longer names, whatever took it out", () => {
  const map = start();
  map.open("sabah");
  window.history.pushState({ __NA: true }, "", "/map");
  expect(map.shown()).toBe("sabah");
  const back = vi.spyOn(window.history, "back");
  map.close();
  expect(map.shown()).toBeUndefined();
  expect(back).not.toHaveBeenCalled();
  expect(address()).toBe("/map");
});

describe("an address changed by hand while the map is open", () => {
  const type = async (hash: string) => {
    act(() => {
      window.location.hash = hash;
    });
    await landed();
  };

  it("opens the region, which is not an entry of the map", async () => {
    const map = start();
    await type("region=perak");
    expect(map.shown()).toBe("perak");
    const back = vi.spyOn(window.history, "back");
    map.close();
    expect(back).not.toHaveBeenCalled();
    expect(map.shown()).toBeUndefined();
    expect(address()).toBe("/map");
  });

  it("does not take over the mark of the region that was open", async () => {
    const map = start();
    map.open("sabah");
    await type("region=perak");
    expect(map.shown()).toBe("perak");
    const back = vi.spyOn(window.history, "back");
    map.close();
    expect(back).not.toHaveBeenCalled();
    expect(address()).toBe("/map");
    act(() => window.history.back());
    await landed();
    expect(map.shown()).toBe("sabah");
  });

  it("removes a wrong region, twice too", async () => {
    const map = start();
    map.open("sabah");
    for (const wrong of ["region=atlantis", "region="]) {
      await type(wrong);
      expect(map.shown()).toBeUndefined();
      expect(address()).toBe("/map");
    }
  });

  it("leaves another hash alone", async () => {
    const map = start();
    await type("main");
    expect(map.shown()).toBeUndefined();
    expect(address()).toBe("/map#main");
  });
});

// A changed query and a refresh of the readings can hang Back and Forward.
it("never changes the query", async () => {
  const queries: string[] = [];
  for (const name of ["pushState", "replaceState"] as const) {
    const original = History.prototype[name];
    vi.spyOn(window.history, name).mockImplementation((state, title, url) => {
      queries.push(new URL(url ?? "", window.location.href).search);
      original.call(window.history, state, title, url);
    });
  }
  for (const [query, first] of [
    ["", "#region=perak"],
    ["?from=home", "#region=perak"],
    ["?from=home", "#region=atlantis"],
  ]) {
    queries.length = 0;
    const map = start(`/map${query}${first}`);
    map.close();
    expect(address()).toBe(`/map${query}`);
    map.open("sabah");
    map.open("labuan");
    expect(address()).toBe(`/map${query}#region=labuan`);
    map.refresh();
    map.close();
    await landed();
    expect(address()).toBe(`/map${query}`);
    expect(new Set(queries)).toEqual(new Set([query]));
    map.unmount();
  }
});
