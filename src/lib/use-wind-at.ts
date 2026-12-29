import { useEffect, useSyncExternalStore } from "react";
import { useSnapshotView } from "@/components/snapshot-gate";
import { describeWind, matchesWindTime, sampleWind, windHour, type WindField } from "./wind";

export type WindAt = {
  state: "idle" | "loading" | "ready" | "unavailable";
  speedKmh?: number;
  compass?: string | null;
  directionFromDegrees?: number | null;
  validAt?: string;
};

// The server gives up on its provider after 15 seconds.
const LIMIT_MS = 20_000;

/**
 * One answer per source and hour, kept for the whole visit and shared by every place, so that
 * looking around sends no more requests to the free wind service.
 */
const fields = new Map<string, WindField>();
/** For each request under way, the times it was asked for. */
const waiting = new Map<string, Set<string>>();
/** Failures belong to the exact time asked for: the same one is not tried again, a refresh is. */
const failed = new Set<string>();
const listeners = new Set<() => void>();

function subscribe(listener: () => void) {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
}

async function fetchField(source: string, hour: string): Promise<WindField | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), LIMIT_MS);
  try {
    const response = await fetch(`/api/wind?${new URLSearchParams({ source, at: hour })}`, {
      cache: "no-store",
      signal: controller.signal,
    });
    if (!response.ok) return null;
    const field: WindField = await response.json();
    return field.source === source && matchesWindTime(field, hour) ? field : null;
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}

async function request(source: string, hour: string, at: string) {
  const key = `${source}/${hour}`;
  if (fields.has(key) || failed.has(`${source}/${at}`)) return;
  const joined = waiting.get(key);
  if (joined) {
    joined.add(at);
    return;
  }
  const times = new Set([at]);
  waiting.set(key, times);
  const field = await fetchField(source, hour);
  waiting.delete(key);
  if (field) fields.set(key, field);
  else for (const time of times) failed.add(`${source}/${time}`);
  for (const listener of listeners) listener();
}

/** The model's wind at a place, for the hour of `at`. Nothing is requested until `enabled`. */
export function useWindAt(coordinates: [number, number], at: string, enabled: boolean): WindAt {
  const source = useSnapshotView().snapshot.mode === "demo" ? "demo" : "open-meteo";
  const hour = windHour(at);
  const answer = useSyncExternalStore(
    subscribe,
    () => fields.get(`${source}/${hour}`) ?? (failed.has(`${source}/${at}`) ? "failed" : null),
    () => null,
  );
  useEffect(() => {
    if (enabled && hour) void request(source, hour, at);
  }, [enabled, source, hour, at]);

  if (!enabled) return { state: "idle" };
  if (!hour || answer === "failed") return { state: "unavailable" };
  if (!answer) return { state: "loading" };
  const vector = sampleWind(answer, ...coordinates);
  if (!vector) return { state: "unavailable" };
  return { state: "ready", validAt: answer.validAt, ...describeWind(vector) };
}
