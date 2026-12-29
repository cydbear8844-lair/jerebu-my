import { useCallback, useEffect, useRef, useState } from "react";
import { useStoredPlace } from "./place";
import type { Snapshot } from "./types";
import { useNearMe, type NearMeProblem } from "./use-near-me";

/** Whether the browser allows the position without a pop-up. Not knowing counts as no. */
async function alreadyAllowed() {
  try {
    return (await navigator.permissions.query({ name: "geolocation" })).state === "granted";
  } catch {
    return false;
  }
}

/**
 * Remembers the nearest station's region as the visitor's place, and the position for this visit.
 * It asks on a press, or once by itself for a visitor who used it before and still allows it.
 */
export function useExactLocation(snapshot: Snapshot): {
  locating: boolean;
  /** False for the request the page makes by itself, which fails without a word. */
  byVisitor: boolean;
  problem: NearMeProblem | null;
  ask(): void;
  cancel(): void;
} {
  const { stored, position, remember } = useStoredPlace();
  const { state, locate, cancel: drop } = useNearMe(snapshot);
  const [byVisitor, setByVisitor] = useState(false);
  /** The page's own request has been made, ruled out, or overtaken by the visitor. */
  const settled = useRef(false);

  const ask = useCallback(() => {
    settled.current = true;
    setByVisitor(true);
    locate();
  }, [locate]);
  const cancel = useCallback(() => {
    settled.current = true;
    drop();
  }, [drop]);

  useEffect(() => {
    if (state.phase !== "ping" || !state.position || !state.nearest) return;
    const { longitude, latitude } = state.position;
    drop();
    remember({ kind: "near-me", regionId: state.nearest.station.regionId }, [longitude, latitude]);
  }, [state, drop, remember]);

  // A place chosen meanwhile, in another tab too, is newer than the request.
  useEffect(() => drop, [stored, drop]);

  const returning = stored?.kind === "near-me" && !position;
  useEffect(() => {
    if (!returning || settled.current) return;
    let active = true;
    void alreadyAllowed().then((allowed) => {
      if (!active || settled.current) return;
      settled.current = true;
      if (allowed) locate();
    });
    return () => {
      active = false;
    };
  }, [returning, locate]);

  return {
    locating: state.phase === "locating",
    byVisitor,
    problem: (state.phase === "error" && byVisitor && state.reason) || null,
    ask,
    cancel,
  };
}
