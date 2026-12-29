"use client";

import { useSearchParams } from "next/navigation";
import { startTransition, useEffect, useRef, useState, useSyncExternalStore } from "react";
import { REGIONS } from "./regions";
import type { Region } from "./types";

/** Marks a history entry that was added on the map, so that closing its region goes back. */
const ADDED = "jerebuRegionAdded";
const marked = () => Boolean(window.history.state?.[ADDED]);

const inHash = (hash: string) => new URLSearchParams(hash.slice(1)).getAll("region");
const regionInAddress = () => inHash(window.location.hash).length > 0;

/** The History API tells nobody about its own changes. */
const CHANGED = "jerebu:map-region";
function changed() {
  window.dispatchEvent(new Event(CHANGED));
}
/** Takes the region out of the address. The query stays as it is. */
function clear() {
  window.history.replaceState(null, "", window.location.pathname + window.location.search);
  changed();
}

const EVENTS = ["popstate", "hashchange", CHANGED];
function subscribe(listener: () => void) {
  for (const name of EVENTS) window.addEventListener(name, listener);
  return () => {
    for (const name of EVENTS) window.removeEventListener(name, listener);
  };
}

/**
 * The region that `#region=` names, which is the one place that says what is selected.
 *
 * It is in the hash and not in the query, because in Next.js 16.5.3 a query changed through the
 * History API and then a `router.refresh()`, such as the one for new readings, can hang Back and
 * Forward on the loading page.
 */
export function useMapRegion() {
  const added = useRef(false);
  const closing = useRef(false);
  // When Map is pressed right after a region opens, Next.js can show both changes in one step, which
  // leaves its own address as it was. This count is a transition too, so it changes in that step.
  const [opened, setOpened] = useState(0);
  // Before the address is followed below, so that a new entry never gets the mark of the last one.
  useEffect(() => {
    added.current = marked();
    const follow = (event: PopStateEvent) => {
      closing.current = false;
      added.current = marked();
      // Next.js leaves out an entry it did not make, such as one typed or made by the skip link.
      if (!event.state) window.history.replaceState(null, "", window.location.href);
    };
    window.addEventListener("popstate", follow);
    return () => window.removeEventListener("popstate", follow);
  }, []);

  // The server never sees the hash, so the first paint has no region.
  const hash = useSyncExternalStore(
    subscribe,
    () => window.location.hash,
    () => "",
  );
  // A link of Next.js, such as Map in the navigation, changes the address without an event. This is
  // then a new object, also when only the hash changed. It tells when to read the address again; the
  // query in it is not used.
  const renewed = useSearchParams();
  useEffect(() => {
    changed();
  }, [renewed, opened]);

  const asked = inHash(hash);
  const region = asked.length === 1 ? REGIONS.find(({ slug }) => slug === asked[0]) : undefined;

  const wrong = asked.length > 0 && !region;
  useEffect(() => {
    if (wrong) clear();
  }, [wrong]);

  // Next.js drops the mark when it refreshes the readings. A reload would need it again.
  useEffect(() => {
    if (!regionInAddress()) {
      added.current = false;
      closing.current = false;
    } else if (added.current && !marked())
      window.history.replaceState({ ...window.history.state, [ADDED]: true }, "");
  });

  return {
    region,
    /** Adds one history entry, or replaces the one of the region that is open. */
    open({ slug }: Region) {
      const address = `#region=${slug}`;
      if (regionInAddress()) {
        window.history.replaceState({ [ADDED]: added.current }, "", address);
      } else {
        added.current = true;
        window.history.pushState({ [ADDED]: true }, "", address);
      }
      changed();
      startTransition(() => setOpened((count) => count + 1));
    },
    /** A second press does nothing while the first is still going back. */
    close() {
      // The address no longer names the region that still shows, so there is only that to correct.
      if (!regionInAddress()) return changed();
      if (closing.current) return;
      if (added.current) {
        closing.current = true;
        window.history.back();
      } else clear();
    },
  };
}
