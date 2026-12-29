// @vitest-environment jsdom
import { act, cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, describe, expect, it, vi } from "vitest";
import { Landscape } from "./landscape";

const scene = () => screen.getByTestId("landscape");
const pictures = () => [...scene().querySelectorAll<HTMLElement>(".sky-picture")];
const levels = () => pictures().map(({ dataset }) => dataset.level);

/** Lets the test say when each picture has faded in. The page of these tests has no animations. */
function holdFades() {
  const fades: { end(): void; stop(): void }[] = [];
  Element.prototype.getAnimations = () => {
    const finished = new Promise<void>((end, stop) => fades.push({ end, stop }));
    return [{ finished } as unknown as Animation];
  };
  return fades;
}

afterEach(() => {
  Reflect.deleteProperty(Element.prototype, "getAnimations");
  cleanup();
  vi.unstubAllGlobals();
});

describe("Landscape", () => {
  it("moves only where it is asked to", () => {
    const { rerender } = render(<Landscape level="moderate" />);
    expect(scene()).not.toHaveAttribute("data-alive");
    rerender(<Landscape level="moderate" alive />);
    expect(scene()).toHaveAttribute("data-alive");
  });

  it("fades a new level in over the one before it, which goes when it cannot be seen any more", async () => {
    const fades = holdFades();
    const { rerender } = render(<Landscape level="good" alive />);
    expect(levels()).toEqual(["none", "good"]);
    const [, good] = pictures();
    expect(good).toHaveAttribute("data-arriving");
    await act(async () => fades[0].end());
    expect(levels()).toEqual(["good"]);
    // The same element, so that what moves in it goes on where it was.
    expect(pictures()[0]).toBe(good);
    expect(good).not.toHaveAttribute("data-arriving");

    rerender(<Landscape level="unhealthy" alive />);
    expect(levels()).toEqual(["good", "unhealthy"]);
    expect(pictures()[0]).toBe(good);
    expect(good).not.toHaveAttribute("data-arriving");
  });

  it("keeps a level that is half shown below the next one", async () => {
    const fades = holdFades();
    const { rerender } = render(<Landscape level="good" />);
    rerender(<Landscape level="moderate" />);
    expect(levels()).toEqual(["none", "good", "moderate"]);
    await act(async () => fades[0].end());
    expect(levels()).toEqual(["good", "moderate"]);
    await act(async () => fades[1].end());
    expect(levels()).toEqual(["moderate"]);
  });

  it("shows a level at once where nothing fades, and also when a fade is called off", async () => {
    const { rerender } = render(<Landscape level="good" />);
    expect(levels()).toEqual(["good"]);
    const fades = holdFades();
    rerender(<Landscape level="moderate" />);
    expect(levels()).toEqual(["good", "moderate"]);
    await act(async () => fades[0].stop());
    expect(levels()).toEqual(["moderate"]);
  });

  it("rests while it is out of view, and says so once each time", () => {
    const onAway = vi.fn();
    let report: IntersectionObserverCallback = () => undefined;
    vi.stubGlobal(
      "IntersectionObserver",
      class {
        constructor(callback: IntersectionObserverCallback) {
          report = callback;
        }
        observe() {}
        disconnect() {}
      },
    );
    render(<Landscape level="moderate" alive onAway={onAway} />);
    const see = (...looks: boolean[]) =>
      act(() =>
        report(
          looks.map((isIntersecting) => ({ isIntersecting }) as IntersectionObserverEntry),
          null as unknown as IntersectionObserver,
        ),
      );
    see(true);
    expect(scene()).not.toHaveAttribute("data-away");
    expect(onAway).not.toHaveBeenCalled();
    see(true, false);
    expect(scene()).toHaveAttribute("data-away");
    expect(onAway).toHaveBeenCalledTimes(1);
    see(true);
    expect(scene()).not.toHaveAttribute("data-away");
    expect(onAway).toHaveBeenCalledTimes(1);
  });
});
