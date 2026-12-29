// @vitest-environment jsdom
import { act, cleanup, fireEvent, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { useEffect, type ReactNode } from "react";
import { hydrateRoot, type Root } from "react-dom/client";
import { renderToString } from "react-dom/server";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { HomeScreen } from "@/components/screens/home-screen";
import { useSnapshotView } from "@/components/snapshot-gate";
import { KL_READINGS, testSnapshot } from "@/components/test-snapshots";
import { siteReachable } from "@/lib/reachable";
import type { Snapshot } from "@/lib/types";
import { AppShell, useGuess } from "./app-shell";

const { route } = vi.hoisted(() => ({ route: { path: "/", router: { refresh: vi.fn() } } }));
vi.mock("next/navigation", () => ({
  usePathname: () => route.path,
  useRouter: () => route.router,
}));
vi.mock("@/lib/reachable", () => ({ siteReachable: vi.fn() }));

const live = testSnapshot("live", KL_READINGS);
const demo = testSnapshot("demo", KL_READINGS);
const never = new Promise<Snapshot>(() => {});
const root = document.documentElement;
const store = (value: string) => localStorage.setItem("jerebu-place", value);

function shell(
  children: ReactNode,
  promise: Promise<Snapshot> = never,
  guess: string | null = "kuala-lumpur",
  mode: Snapshot["mode"] = "live",
) {
  return (
    <AppShell promise={promise} guess={guess} mode={mode}>
      {children}
    </AppShell>
  );
}
async function open(...args: Parameters<typeof shell>) {
  let view!: ReturnType<typeof render>;
  await act(async () => {
    view = render(shell(...args));
  });
  return view;
}
const navigations = () => screen.getAllByRole("navigation", { name: /Main|utama/ });

beforeEach(() => {
  localStorage.clear();
  root.removeAttribute("data-place");
  root.removeAttribute("data-language");
  root.removeAttribute("data-moved");
  route.path = "/";
  route.router.refresh.mockReset();
  vi.mocked(siteReachable).mockReset().mockResolvedValue(true);
  vi.stubGlobal(
    "fetch",
    vi.fn(async (url: string) => {
      const at = new URL(url, "http://localhost").searchParams.get("at");
      return {
        ok: Boolean(at),
        json: async () => ({ ...demo, observations: [], asOf: at }),
      } as Response;
    }),
  );
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

describe("while the readings are on their way", () => {
  it("shows navigation, main and footer, naming the guess and no numbers", async () => {
    await open(<HomeScreen />);
    expect(navigations().length).toBeGreaterThan(0);
    expect(screen.getByRole("contentinfo")).toBeVisible();
    const main = screen.getByRole("main");
    expect(main).toHaveTextContent("Getting the latest readings");
    expect(main).toHaveTextContent("Probably near you: Kuala Lumpur");
    expect(main.textContent).not.toMatch(/\d/);
    expect(within(main).getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(screen.getByTestId("landscape")).toHaveAttribute("data-level", "none");
  });

  it.each([
    ['{"kind":"region","regionId":"selangor"}', "Selangor"],
    ['{"kind":"near-me","regionId":"johor"}', "Last place: Johor"],
    ['{"kind":"station","regionId":"perak","stationId":"ipoh"}', "Perak"],
  ])("names the stored place %s, never the guess", async (value, name) => {
    store(value);
    await open(<HomeScreen />);
    expect(screen.getByTestId("loading-place")).toHaveTextContent(new RegExp(`^${name}$`));
    expect(screen.getByRole("main")).not.toHaveTextContent("Kuala Lumpur");
  });

  it("names no place without a stored one or a guess, or on another page", async () => {
    await open(<HomeScreen />, never, null);
    expect(screen.getByTestId("loading-place")).toBeEmptyDOMElement();
    cleanup();
    route.path = "/station/cheras";
    await open(<p>Station</p>);
    expect(screen.getByTestId("loading-place")).toBeEmptyDOMElement();
    expect(screen.queryByText("Station")).toBeNull();
  });

  it.each(["/map", "/places", "/region/selangor"])("waits on %s", async (path) => {
    route.path = path;
    await open(<p>Content</p>);
    expect(screen.getByRole("main")).toHaveTextContent("Getting the latest readings");
    expect(screen.queryByText("Content")).toBeNull();
  });

  it("waits in Malay too", async () => {
    localStorage.setItem("jerebu-language", "bm");
    await open(<HomeScreen />);
    expect(screen.getByRole("main")).toHaveTextContent("Mendapatkan bacaan terkini");
    expect(screen.getByRole("main")).toHaveTextContent("Mungkin berdekatan anda: Kuala Lumpur");
  });

  it("shows Malay as soon as it is read, and holds the readings until they are in Malay", async () => {
    localStorage.setItem("jerebu-language", "bm");
    root.dataset.language = "unread";
    let arrive!: (snapshot: Snapshot) => void;
    await open(
      <HomeScreen />,
      new Promise<Snapshot>((resolve) => {
        arrive = resolve;
      }),
    );
    expect(root.dataset.language).toBe("read");
    await act(async () => arrive(live));
    expect(root.hasAttribute("data-language")).toBe(false);
    expect(screen.getByRole("main")).toHaveTextContent("Mungkin berdekatan anda: Kuala Lumpur");
  });

  it.each(["/about", "/privacy", "/support", "/region/atlantis", "/nowhere", "/region/%E0%A4%A"])(
    "shows the content of %s at once",
    async (path) => {
      route.path = path;
      await open(<main>Words</main>);
      expect(screen.getByRole("main")).toHaveTextContent(/^Words$/);
      expect(screen.queryByText("Getting the latest readings")).toBeNull();
    },
  );
});

describe("once the readings arrive", () => {
  it("replaces the waiting sky with the page", async () => {
    let arrive!: (snapshot: Snapshot) => void;
    await open(
      <HomeScreen />,
      new Promise<Snapshot>((resolve) => {
        arrive = resolve;
      }),
    );
    await act(async () => arrive(live));
    expect(screen.queryByText("Getting the latest readings")).toBeNull();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(screen.getByTestId("reading-value")).toHaveTextContent("81 AQI");
  });

  it("keeps the readings out of the text that a search result may quote", async () => {
    await open(<HomeScreen />, Promise.resolve(live));
    expect(screen.getByTestId("reading-value").closest("[data-nosnippet]")).not.toBeNull();
  });

  it("keeps one gate, with its demo time, from Home to About and back", async () => {
    vi.useFakeTimers();
    const earlier = "2026-12-21T02:00:00.000Z";
    const mounted = vi.fn();
    function Clock() {
      const { snapshot, playback } = useSnapshotView();
      useEffect(() => {
        mounted();
      }, []);
      return <button onClick={() => playback.seek(earlier)}>{snapshot.asOf}</button>;
    }
    const promise = Promise.resolve(demo);
    const view = await open(<Clock />, promise, null, "demo");
    fireEvent.click(screen.getByRole("button", { name: demo.asOf }));
    await act(async () => {
      await vi.advanceTimersByTimeAsync(100);
    });
    expect(screen.getByRole("button", { name: earlier })).toBeVisible();

    route.path = "/about";
    await act(async () => view.rerender(shell(<main>About</main>, promise, null, "demo")));
    expect(screen.getByRole("main")).toHaveTextContent("About");
    expect(screen.queryByRole("button", { name: earlier })).toBeNull();

    route.path = "/";
    await act(async () => view.rerender(shell(<Clock />, promise, null, "demo")));
    expect(screen.getByRole("button", { name: earlier })).toBeVisible();
    expect(mounted).toHaveBeenCalledTimes(2);
  });

  it("gives screens the guess", async () => {
    function Guess() {
      return <p>Guess: {useGuess() ?? "none"}</p>;
    }
    await open(<Guess />, Promise.resolve(live), "johor");
    expect(screen.getByText("Guess: johor")).toBeVisible();
  });
});

describe("a returning visitor", () => {
  it.each([
    ["a stored place", '{"kind":"region","regionId":"selangor"}'],
    ["junk that only looks like one", '{"kind":"region","regionId":"atlantis"}'],
  ])("is released from the hold once %s has been read", async (_, value) => {
    store(value);
    root.setAttribute("data-place", "stored");
    await open(<HomeScreen />, Promise.resolve(live));
    expect(root).not.toHaveAttribute("data-place");
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      value.includes("selangor") ? /^Selangor$/ : /Kuala Lumpur/,
    );
  });

  it("stays held while the readings are pending, because the page to come holds the guess", async () => {
    store('{"kind":"region","regionId":"selangor"}');
    root.setAttribute("data-place", "stored");
    await open(<HomeScreen />);
    expect(root).toHaveAttribute("data-place", "stored");
  });

  it("is released on a page without readings too", async () => {
    route.path = "/about";
    root.setAttribute("data-place", "stored");
    await open(<main>About</main>, Promise.resolve(live));
    expect(root).not.toHaveAttribute("data-place");
  });

  it("hydrates the server's guess without an error, then shows the stored place", async () => {
    // A settled promise that React can read at once, as when the readings are in the first HTML.
    const settled = Object.assign(Promise.resolve(live), { status: "fulfilled", value: live });
    const container = document.createElement("div");
    document.body.append(container);
    container.innerHTML = renderToString(shell(<HomeScreen />, settled));
    expect(container).toHaveTextContent("Probably near you: Kuala Lumpur");
    expect(
      container.querySelector('[data-testid="loading-place"]')!.hasAttribute("data-unread"),
    ).toBe(true);
    store('{"kind":"region","regionId":"selangor"}');
    root.setAttribute("data-place", "stored");
    const onRecoverableError = vi.fn();
    const consoleError = vi.spyOn(console, "error").mockImplementation(() => {});
    let hydrated!: Root;
    await act(async () => {
      hydrated = hydrateRoot(container, shell(<HomeScreen />, settled), { onRecoverableError });
    });
    expect(onRecoverableError).not.toHaveBeenCalled();
    expect(consoleError).not.toHaveBeenCalled();
    expect(container.querySelector("h1")).toHaveTextContent(/^Selangor$/);
    expect(container.querySelectorAll("main")).toHaveLength(1);
    expect(root).not.toHaveAttribute("data-place");
    await act(async () => hydrated.unmount());
    container.remove();
  });
});

describe("the short fade of a new page", () => {
  const fading = () => root.hasAttribute("data-moved");
  const go = async (view: ReturnType<typeof render>, path: string, promise: Promise<Snapshot>) => {
    route.path = path;
    await act(async () => view.rerender(shell(<main>{path}</main>, promise)));
  };

  it("starts with every move inside the site, and is over soon after", async () => {
    vi.useFakeTimers();
    const promise = Promise.resolve(live);
    route.path = "/about";
    const view = await open(<main>/about</main>, promise);
    expect(fading()).toBe(false);
    for (const path of ["/places", "/region/selangor", "/privacy", "/"]) {
      await go(view, path, promise);
      expect(fading()).toBe(true);
      await act(async () => vi.advanceTimersByTimeAsync(500));
      expect(fading()).toBe(false);
    }
    await go(view, "/map", promise);
    view.unmount();
    expect(fading()).toBe(false);
  });

  it("stays away on the first load, a refresh and a change of language", async () => {
    const watched = vi.spyOn(root, "setAttribute");
    const view = await open(<main>/</main>, Promise.resolve(live));
    await go(view, "/", Promise.resolve(testSnapshot("live", KL_READINGS)));
    fireEvent.click(screen.getAllByRole("button", { name: "BM" })[0]);
    await act(async () => {});
    expect(watched.mock.calls.filter(([name]) => name === "data-moved")).toEqual([]);
    expect(fading()).toBe(false);
  });

  it("does not repeat the wait for the first readings", async () => {
    const view = await open(<main>/</main>, never);
    await go(view, "/places", never);
    expect(fading()).toBe(false);
  });
});

describe("navigation", () => {
  it.each([
    ["/", "Home"],
    ["/map", "Map"],
    ["/places", "Places"],
    ["/about", null],
  ])("has Home, Map and Places, marking the current one at %s", async (path, current) => {
    route.path = path;
    await open(<main>Page</main>);
    for (const navigation of navigations()) {
      const links = within(navigation).getAllByRole("link");
      expect(links.map((link) => [link.textContent, link.getAttribute("href")])).toEqual([
        ["Home", "/"],
        ["Map", "/map"],
        ["Places", "/places"],
      ]);
      expect(
        links.filter((link) => link.hasAttribute("aria-current")).map((link) => link.textContent),
      ).toEqual(current ? [current] : []);
      for (const link of links) expect(link.getAttribute("aria-current") ?? "page").toBe("page");
    }
  });

  it("starts with a skip link to the main content and names the site in words", async () => {
    await open(<HomeScreen />);
    expect(screen.getAllByRole("link")[0]).toHaveAttribute("href", "#main");
    expect(screen.getAllByRole("link")[0]).toHaveTextContent("Skip to content");
    expect(screen.getByRole("main")).toHaveAttribute("id", "main");
    const name = screen.getByRole("link", { name: "JEREBU / MY home" });
    expect(name).toHaveAttribute("href", "/");
    expect(name).toHaveTextContent("JEREBU / MY");
  });

  it("moves the focus to the main content without changing the address", async () => {
    await open(<HomeScreen />);
    const scroll = (Element.prototype.scrollIntoView = vi.fn());
    const [before, entries] = [window.location.href, window.history.length];
    const main = screen.getByRole("main");
    // False when the browser is told not to follow the link.
    expect(fireEvent.click(screen.getAllByRole("link")[0])).toBe(false);
    expect(main).toHaveFocus();
    expect(scroll.mock.contexts).toEqual([main]);
    expect(window.location.href).toBe(before);
    expect(window.history.length).toBe(entries);
    // Later a press on the page must not give it the focus.
    act(() => main.blur());
    expect(main).not.toHaveAttribute("tabindex");
  });

  it.each([{ ctrlKey: true }, { metaKey: true }, { shiftKey: true }, { altKey: true }])(
    "leaves a press on the skip link with %o to the browser",
    async (key) => {
      await open(<HomeScreen />);
      const link = screen.getAllByRole("link")[0];
      // The browser itself would follow the link here, which jsdom cannot do in a new tab.
      let kept = false;
      window.addEventListener(
        "click",
        (event) => {
          kept = !event.defaultPrevented;
          event.preventDefault();
        },
        { once: true },
      );
      fireEvent.click(link, key);
      expect(kept).toBe(true);
      expect(screen.getByRole("main")).not.toHaveFocus();
    },
  );

  it("switches the page language, and offers the theme button", async () => {
    await open(<HomeScreen />);
    expect(root).toHaveAttribute("lang", "en");
    const languages = screen.getByRole("group", { name: "Language / Bahasa" });
    fireEvent.click(within(languages).getByRole("button", { name: "BM" }));
    expect(root).toHaveAttribute("lang", "ms");
    expect(within(languages).getByRole("button", { name: "BM" })).toHaveAttribute(
      "aria-pressed",
      "true",
    );
    for (const navigation of navigations()) expect(navigation).toHaveTextContent("UtamaPetaTempat");
    expect(screen.getByRole("button", { name: /^Tema/ })).toBeVisible();
    fireEvent.click(within(languages).getByRole("button", { name: "EN" }));
    expect(root).toHaveAttribute("lang", "en");
  });

  it("ends with a footer that shows support only when it is available", async () => {
    await open(<HomeScreen />);
    const footer = screen.getByRole("contentinfo");
    for (const [name, href] of [
      ["About", "/about"],
      ["Data & Credits", "/about#credits"],
      ["Privacy", "/privacy"],
      ["Support this project", "/support"],
      ["OpenStreetMap contributors", "https://www.openstreetmap.org/copyright"],
      ["ODbL 1.0", "https://opendatacommons.org/licenses/odbl/1-0/"],
    ])
      expect(within(footer).getByRole("link", { name })).toHaveAttribute("href", href);
    expect(footer).toHaveTextContent("geoBoundaries");
    cleanup();
    await open(<HomeScreen />, never, null, "unconfigured");
    expect(screen.queryByRole("link", { name: "Support this project" })).toBeNull();
  });
});

describe("when the readings fail to load", () => {
  const failing = () => {
    const promise = Promise.reject<Snapshot>(new Error("stream lost"));
    promise.catch(() => {});
    return promise;
  };
  beforeEach(() => vi.spyOn(console, "error").mockImplementation(() => {}));

  it("keeps the shell and recovers with Try again", async () => {
    const view = await open(<HomeScreen />, failing());
    expect(screen.getByRole("heading", { level: 1, name: "This page didn't load" })).toBeVisible();
    expect(screen.getAllByRole("main")).toHaveLength(1);
    expect(navigations().length).toBeGreaterThan(0);
    expect(screen.getByRole("contentinfo")).toBeVisible();
    const next = Promise.resolve(live);
    route.router.refresh.mockImplementation(() => view.rerender(shell(<HomeScreen />, next)));
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(route.router.refresh).toHaveBeenCalledTimes(1);
    expect(screen.getByTestId("reading-value")).toHaveTextContent("81 AQI");
  });

  it("gives the focus to the page's heading after Try again, also through the wait", async () => {
    const view = await open(<HomeScreen />, failing());
    let arrive!: (snapshot: Snapshot) => void;
    const next = new Promise<Snapshot>((resolve) => {
      arrive = resolve;
    });
    route.router.refresh.mockImplementation(() => view.rerender(shell(<HomeScreen />, next)));
    const button = screen.getByRole("button", { name: "Try again" });
    button.focus();
    await act(async () => fireEvent.click(button));
    expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent(
      "Getting the latest readings",
    );
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
    await act(async () => arrive(live));
    expect(screen.getByTestId("reading-value")).toHaveTextContent("81 AQI");
    expect(screen.getByRole("heading", { level: 1 })).toHaveFocus();
  });

  it("does not reload when the site cannot be reached, and says so", async () => {
    vi.mocked(siteReachable).mockResolvedValue(false);
    await open(<HomeScreen />, failing());
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Try again" }));
    });
    expect(route.router.refresh).not.toHaveBeenCalled();
    expect(
      screen.getByText("We couldn't reach the site. Check your connection and try again."),
    ).toBeVisible();
  });

  it("leaves pages that need no readings alone", async () => {
    route.path = "/about";
    await open(<main>About</main>, failing());
    expect(screen.getByRole("main")).toHaveTextContent(/^About$/);
    expect(screen.queryByRole("heading", { name: "This page didn't load" })).toBeNull();
  });
});
