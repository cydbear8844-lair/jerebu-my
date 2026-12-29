import { useEffect, useSyncExternalStore } from "react";
import { read, subscribe } from "./browser-storage";
import { MOTION_KEY, WIND_KEY } from "./storage-keys";
import { visitStore } from "./visit-store";

const REDUCED_QUERY = "(prefers-reduced-motion: reduce)";
const motionStore = visitStore(MOTION_KEY);

function reducedQuery() {
  return typeof window.matchMedia === "function" ? window.matchMedia(REDUCED_QUERY) : null;
}
function subscribeReduced(callback: () => void) {
  const query = reducedQuery();
  query?.addEventListener("change", callback);
  return () => query?.removeEventListener("change", callback);
}
/** The device asks for reduced motion, for code outside React. */
export const isReduced = () => reducedQuery()?.matches ?? false;

/** Before this pause the wind had its own, which counts until the visitor chooses again. */
function isPaused() {
  const choice = motionStore.read("");
  if (choice) return choice === "paused";
  try {
    return JSON.parse(read(WIND_KEY, ""))?.paused === true;
  } catch {
    return false;
  }
}

/** Whether nothing may start to move by itself, for code outside React. */
export const motionStill = () => isPaused() || isReduced();

/**
 * The one pause of the whole site. `still` is what movement has to follow: the visitor paused it,
 * or the device asks for reduced motion. CSS follows `data-motion` on the page and the device.
 */
export function useMotion(): {
  paused: boolean;
  reduced: boolean;
  still: boolean;
  setPaused(paused: boolean): void;
} {
  const paused = useSyncExternalStore(subscribe, isPaused, () => false);
  const reduced = useSyncExternalStore(subscribeReduced, isReduced, () => false);
  useEffect(() => {
    // Read again, because the first render has the server's answer.
    if (isPaused()) document.documentElement.dataset.motion = "still";
    else delete document.documentElement.dataset.motion;
  }, [paused]);
  return {
    paused,
    reduced,
    still: paused || reduced,
    setPaused: (next) => motionStore.write(next ? "paused" : "moving"),
  };
}
