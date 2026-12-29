"use client";

import {
  createContext,
  use,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  useTransition,
  type ReactNode,
} from "react";
import { useRouter } from "next/navigation";
import { elapsedTime, evaluateSnapshot } from "@/lib/freshness";
import { useSnapshotPlayback, type SnapshotPlayback } from "@/lib/playback";
import { siteReachable } from "@/lib/reachable";
import type { Snapshot } from "@/lib/types";

const RECHECK_MS = 60_000;
const RELOAD_AFTER_MS = 3_600_000;

type SnapshotView = {
  snapshot: Snapshot;
  /** When the server retrieved the readings. Unlike `snapshot.asOf`, it does not move. */
  retrievedAt: string;
  /** Controls for demo replay. Read `snapshot` above: `playback.snapshot` is current only in demo mode. */
  playback: SnapshotPlayback;
  /** During a refresh it asks for nothing more, but makes an automatic one the visitor's own. */
  refresh(): void;
  /** True from the press until the refresh ends, including the connection check before it. */
  refreshing: boolean;
  /** The visitor's last refresh could not reach the site, so the readings shown were kept. */
  refreshFailed: boolean;
};
type Arrival = {
  loaded: Snapshot;
  /** The present time as last worked out, and the device clock when that was done. */
  asOf: string;
  at: number;
  /** Someone returned after the hour, so the one automatic reload is due once the site answers. */
  owed: boolean;
};
const SnapshotContext = createContext<SnapshotView | null>(null);

export function useSnapshotView(): SnapshotView {
  const view = useContext(SnapshotContext);
  if (!view) throw new Error("useSnapshotView needs a SnapshotGate above it.");
  return view;
}

/** The playback hook returns a new object on every render; keep the last one until a field changes. */
function useStablePlayback(initial: Snapshot): SnapshotPlayback {
  const playback = useSnapshotPlayback(initial);
  const [stable, setStable] = useState(playback);
  const keys = Object.keys(playback) as (keyof SnapshotPlayback)[];
  if (keys.every((key) => Object.is(playback[key], stable[key]))) return stable;
  setStable(playback);
  return playback;
}

/**
 * Asks for new readings only once the site answers. Next.js turns a failed refresh into a full page
 * load, which without a working connection would replace the page with the browser's error.
 */
function useRefresh(loaded: Snapshot, loading: boolean) {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [check, setCheck] = useState<{ loaded: Snapshot; state: "running" | "failed" } | null>(
    null,
  );
  const active = useRef<{ checking: boolean; byVisitor: boolean } | null>(null);
  const reloaded = useRef<Snapshot | null>(null);

  const start = useCallback(
    async (byVisitor: boolean) => {
      if (active.current) {
        // A press during an automatic reload makes it the visitor's own, with its messages.
        active.current.byVisitor ||= byVisitor;
        return;
      }
      const attempt = { checking: true, byVisitor };
      active.current = attempt;
      setCheck({ loaded, state: "running" });
      const reachable = await siteReachable();
      if (active.current !== attempt) return;
      if (!reachable) {
        active.current = null;
        setCheck(attempt.byVisitor ? { loaded, state: "failed" } : null);
        return;
      }
      attempt.checking = false;
      setCheck(null);
      startTransition(() => router.refresh());
    },
    [loaded, router],
  );
  const refresh = useCallback(() => void start(true), [start]);
  const reloadOnce = useCallback(() => {
    if (reloaded.current !== loaded) void start(false);
  }, [loaded, start]);
  const isAutomatic = useCallback(() => active.current?.byVisitor === false, []);

  useEffect(() => {
    // Used up only once new readings are on their way, as a refresh can end without asking for them.
    if (loading) reloaded.current = loaded;
    else if (!pending && !active.current?.checking) active.current = null;
  }, [pending, loading, loaded]);
  // A new snapshot, or leaving, drops a check that is still running.
  useEffect(
    () => () => {
      if (active.current?.checking) active.current = null;
    },
    [loaded],
  );

  const state = check?.loaded === loaded ? check.state : null;
  return {
    refresh,
    reloadOnce,
    isAutomatic,
    refreshing: pending || loading || state === "running",
    refreshFailed: state === "failed",
  };
}

const hasCurrentReading = ({ summaries }: Snapshot) =>
  summaries.some(({ value }) => value !== null);

/** The loaded snapshot, judged at the present time in live mode. Demo mode has its own clock. */
function useAgedSnapshot(loaded: Snapshot, reloadOnce: () => void) {
  const [checked, setChecked] = useState({ loaded, asOf: loaded.asOf });
  // Kept per snapshot, so running the effect again does not reset its age.
  const arrival = useRef<Arrival | null>(null);

  useEffect(() => {
    if (loaded.mode !== "live") return;
    if (arrival.current?.loaded !== loaded)
      arrival.current = { loaded, asOf: loaded.asOf, at: Date.now(), owed: false };
    const current = arrival.current;
    // Adds the time since the last check, so a device clock set back never makes a reading younger.
    const recheck = () => {
      const now = Date.now();
      current.asOf = elapsedTime(current.asOf, current.at, now);
      current.at = now;
      setChecked({ loaded, asOf: current.asOf });
    };
    const onReturn = () => {
      recheck();
      const age = Date.parse(current.asOf) - Date.parse(loaded.asOf);
      if (age <= RELOAD_AFTER_MS) return;
      current.owed = true;
      if (navigator.onLine) reloadOnce();
    };
    const onOnline = () => {
      if (current.owed && document.visibilityState === "visible") onReturn();
    };
    const onVisibility = () => {
      if (document.visibilityState === "visible") onReturn();
    };
    const onPageShow = (event: PageTransitionEvent) => {
      if (event.persisted) onReturn();
    };
    const timer = setInterval(recheck, RECHECK_MS);
    document.addEventListener("visibilitychange", onVisibility);
    window.addEventListener("pageshow", onPageShow);
    window.addEventListener("online", onOnline);
    return () => {
      clearInterval(timer);
      document.removeEventListener("visibilitychange", onVisibility);
      window.removeEventListener("pageshow", onPageShow);
      window.removeEventListener("online", onOnline);
    };
  }, [loaded, reloadOnce]);

  /** Whether a reading is current at this moment, which can be up to a minute after `aged`. */
  const stillCurrent = useCallback(() => {
    const now = arrival.current;
    if (now?.loaded !== loaded) return false;
    return hasCurrentReading(evaluateSnapshot(loaded, elapsedTime(now.asOf, now.at, Date.now())));
  }, [loaded]);

  const asOf = checked.loaded === loaded ? checked.asOf : loaded.asOf;
  const aged = useMemo(
    () => (asOf === loaded.asOf ? loaded : evaluateSnapshot(loaded, asOf)),
    [loaded, asOf],
  );
  return { aged, stillCurrent };
}

/**
 * Receives the streamed readings once and shares them, with their present age, with every screen.
 * Only the first load suspends. React would hold every page change until a later one had ended, so
 * a refresh is followed from an effect instead.
 */
export function SnapshotGate({
  promise,
  children,
}: {
  promise: Promise<Snapshot>;
  children: ReactNode;
}) {
  const [first] = useState(promise);
  const initial = use(first);
  /** The readings shown, or why there are none, and the newest load that has ended. */
  const [settled, setSettled] = useState<{
    promise: Promise<Snapshot>;
    loaded: Snapshot;
    failure?: { error: unknown };
  }>({ promise: first, loaded: initial });
  const { loaded, failure } = settled;
  const loading = settled.promise !== promise;
  const { refresh, reloadOnce, isAutomatic, refreshing, refreshFailed } = useRefresh(
    loaded,
    loading,
  );
  const playback = useStablePlayback(loaded);
  const { aged, stillCurrent } = useAgedSnapshot(loaded, reloadOnce);

  useEffect(() => {
    if (!loading) return;
    let newest = true;
    const settle = (answer: { loaded: Snapshot } | { failure: { error: unknown } }) => {
      if (!newest) return;
      // Nobody asked for an automatic reload, so it does not take true readings away.
      const useless = "failure" in answer || !hasCurrentReading(answer.loaded);
      const keep = useless && isAutomatic() && stillCurrent();
      setSettled({ loaded, promise, ...(keep ? null : answer) });
    };
    promise.then(
      (next) => settle({ loaded: next }),
      (error: unknown) => settle({ failure: { error } }),
    );
    return () => {
      newest = false;
    };
  }, [promise, loading, loaded, isAutomatic, stillCurrent]);
  // For the shell's boundary, as when the first load fails.
  if (failure) throw failure.error;

  // The playback hook keeps its first snapshot, so only demo mode, which replays, shows it.
  const snapshot = loaded.mode === "demo" ? playback.snapshot : aged;
  const retrievedAt = loaded.asOf;
  const view = useMemo(
    () => ({ snapshot, retrievedAt, playback, refresh, refreshing, refreshFailed }),
    [snapshot, retrievedAt, playback, refresh, refreshing, refreshFailed],
  );
  return <SnapshotContext value={view}>{children}</SnapshotContext>;
}
