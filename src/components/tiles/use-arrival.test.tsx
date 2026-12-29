// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { PageSettled, useArrival } from "./use-arrival";

const WINDOW = 800;
let top: number;

/** Answers as a browser does for the line that `rootMargin` draws above the foot of the window. */
class Observer {
  static all: Observer[] = [];
  private targets: Element[] = [];
  private line: number;
  constructor(
    private callback: IntersectionObserverCallback,
    { rootMargin = "0px" }: IntersectionObserverInit = {},
  ) {
    const share = /(-?\d+)% 0px$/.exec(rootMargin)?.[1];
    this.line = WINDOW * (1 + Number(share ?? 0) / 100);
    Observer.all.push(this);
  }
  observe(target: Element) {
    this.targets.push(target);
  }
  disconnect() {
    this.targets = [];
  }
  look() {
    if (!this.targets.length) return;
    const isIntersecting = top < this.line;
    const entries = this.targets.map((target) => ({ target, isIntersecting }));
    this.callback(entries as unknown as IntersectionObserverEntry[], this as never);
  }
}
/** The tile is that far down in the window now. */
const scrollTo = (next: number) => {
  top = next;
  act(() => Observer.all.forEach((observer) => observer.look()));
};

function Probe({ enabled = true }: { enabled?: boolean }) {
  const { ref, arrival } = useArrival(enabled);
  return (
    <section ref={ref} data-testid="probe" data-arrival={arrival}>
      <button>Inside</button>
    </section>
  );
}
const arrival = () => screen.getByTestId("probe").getAttribute("data-arrival");

beforeEach(() => {
  localStorage.clear();
  Observer.all = [];
  vi.stubGlobal("IntersectionObserver", Observer);
  vi.stubGlobal("innerHeight", WINDOW);
  vi.spyOn(Element.prototype, "getBoundingClientRect").mockImplementation(
    () => ({ top, bottom: top + 200, height: 200 }) as DOMRect,
  );
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe("useArrival", () => {
  it("leaves alone what is on the first screen, at its very foot too", () => {
    render(<Probe />);
    scrollTo(WINDOW - 1);
    expect(arrival()).toBeNull();
    scrollTo(2000);
    scrollTo(100);
    expect(arrival()).toBeNull();
  });

  it("leaves alone what the page has already passed, as after Back", () => {
    render(<Probe />);
    scrollTo(-900);
    expect(arrival()).toBeNull();
  });

  it("lets what is below wait, and arrive once, 10% above the foot of the window", () => {
    render(<Probe />);
    expect(arrival()).toBeNull();
    scrollTo(1200);
    expect(arrival()).toBe("waiting");
    scrollTo(WINDOW * 0.9 + 1);
    expect(arrival()).toBe("waiting");
    scrollTo(WINDOW * 0.9 - 1);
    expect(arrival()).toBe("arriving");
    scrollTo(1200);
    expect(arrival()).toBe("arriving");
  });

  it("arrives when a jump leaves it above the window", () => {
    render(<Probe />);
    scrollTo(1200);
    scrollTo(-900);
    expect(arrival()).toBe("arriving");
  });

  it("arrives at once when the keyboard reaches something inside", () => {
    render(<Probe />);
    scrollTo(1200);
    act(() => screen.getByRole("button").focus());
    expect(arrival()).toBe("arriving");
  });

  it.each([
    ["the visitor paused movement", () => localStorage.setItem("jerebu-motion", "paused")],
    [
      "the device asks for reduced motion",
      () => vi.stubGlobal("matchMedia", () => ({ matches: true })),
    ],
    [
      "the browser cannot tell what is in view",
      () => vi.stubGlobal("IntersectionObserver", undefined),
    ],
  ])("does nothing when %s", (_, setUp) => {
    setUp();
    render(<Probe />);
    scrollTo(1200);
    expect(arrival()).toBeNull();
  });

  it("does nothing when it is not asked to", () => {
    render(<Probe enabled={false} />);
    scrollTo(1200);
    expect(arrival()).toBeNull();
  });

  it("does nothing for what another place brings to a page that is already there", () => {
    render(
      <PageSettled value={{ current: true }}>
        <Probe />
      </PageSettled>,
    );
    scrollTo(1200);
    expect(arrival()).toBeNull();
  });

  it("stops looking when it goes", () => {
    const { unmount } = render(<Probe />);
    scrollTo(1200);
    const [observer] = Observer.all;
    const stop = vi.spyOn(observer, "disconnect");
    unmount();
    expect(stop).toHaveBeenCalled();
  });
});
