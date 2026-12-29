"use client";

import { usePathname } from "next/navigation";
import {
  createContext,
  Suspense,
  useCallback,
  useContext,
  useLayoutEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import { SnapshotGate } from "@/components/snapshot-gate";
import { useStoredPlace } from "@/lib/place";
import { projectSupportAvailable } from "@/lib/project-info";
import { getRegion } from "@/lib/regions";
import type { Snapshot } from "@/lib/types";
import { BottomBar } from "./bottom-bar";
import { LoadingSky } from "./loading-sky";
import { ReadingsBoundary } from "./readings-boundary";
import { SiteFooter } from "./site-footer";
import { TopBar } from "./top-bar";
import "./shell.css";

const GuessContext = createContext<string | null>(null);

const WindStartContext = createContext(false);

/** Whether the map shows the wind to a visitor who has not chosen a layer. */
export function useWindStart(): boolean {
  return useContext(WindStartContext);
}

/** The region Cloudflare's rough location suggests, or null. */
export function useGuess(): string | null {
  return useContext(GuessContext);
}

/** Pages that read the snapshot. Any other page, not-found included, shows without waiting for it. */
function needsReadings(path: string) {
  if (["/", "/map", "/places"].includes(path) || path.startsWith("/station/")) return true;
  const slug = /^\/region\/([^/]+)\/?$/.exec(path)?.[1];
  try {
    return Boolean(slug && getRegion(decodeURIComponent(slug)));
  } catch {
    return false;
  }
}

/** Ends the hold on a returning visitor's page once their stored place and language are read. */
function Readings({ onShown, children }: { onShown(): void; children: ReactNode }) {
  const { ready } = useStoredPlace();
  useLayoutEffect(() => {
    if (!ready) return;
    document.documentElement.removeAttribute("data-place");
    document.documentElement.removeAttribute("data-language");
    onShown();
  }, [ready, onShown]);
  // A search result can stay for weeks, so it must not quote a reading.
  return (
    <div className="shell-readings" data-nosnippet="">
      {children}
    </div>
  );
}

/** While this lasts, shell.css fades in the content of the page that a move has just brought. */
const MOVED_MS = 400;

function useMoved(path: string, waiting: boolean) {
  const last = useRef(path);
  useLayoutEffect(() => {
    if (last.current === path) return;
    last.current = path;
    // The wait for the first readings looks the same on every page.
    if (waiting) return;
    const root = document.documentElement;
    root.setAttribute("data-moved", "");
    const end = () => root.removeAttribute("data-moved");
    const timer = setTimeout(end, MOVED_MS);
    return () => {
      clearTimeout(timer);
      end();
    };
    // Only a new path is a move, whatever the readings do meanwhile.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [path]);
}

export function AppShell({
  promise,
  guess,
  mode,
  windStart = false,
  children,
}: {
  promise: Promise<Snapshot>;
  guess: string | null;
  mode: Snapshot["mode"];
  windStart?: boolean;
  children: ReactNode;
}) {
  const path = usePathname();
  const needed = needsReadings(path);
  const { ready } = useStoredPlace();
  const [arrived, setArrived] = useState(false);
  const onShown = useCallback(() => setArrived(true), []);
  // The readings may still be on their way, or in English: they have their own hold.
  useLayoutEffect(() => {
    const { dataset } = document.documentElement;
    if (ready && dataset.language === "unread") dataset.language = "read";
  }, [ready]);
  useMoved(path, needed && !arrived);
  const waiting = needed && <LoadingSky named={path === "/"} guess={guess} />;
  return (
    <GuessContext value={guess}>
      <TopBar />
      {!needed && children}
      <ReadingsBoundary needed={needed}>
        {/*
          The first wait is drawn beside the Suspense, not as its fallback: React leaves a streamed
          fallback as the server sent it, in English and with the guess, until the readings arrive.
        */}
        <Suspense fallback={arrived ? waiting : null}>
          <SnapshotGate promise={promise}>
            <WindStartContext value={windStart}>
              <Readings onShown={onShown}>{needed && children}</Readings>
            </WindStartContext>
          </SnapshotGate>
        </Suspense>
        {!arrived && waiting && <div className="shell-waiting">{waiting}</div>}
      </ReadingsBoundary>
      <SiteFooter supportAvailable={projectSupportAvailable(mode)} />
      <BottomBar />
    </GuessContext>
  );
}
