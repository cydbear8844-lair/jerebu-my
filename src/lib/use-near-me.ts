import type { FeatureCollection, Geometry } from "geojson";
import { useCallback, useEffect, useRef, useState } from "react";
import {
  nearestEligibleStation,
  pointInMalaysia,
  validPosition,
  type NearestStation,
  type UserPosition,
} from "./nearest-station";
import { dictionary } from "./i18n";
import type { Snapshot } from "./types";

/** Why there is no result, for a page that has its own words for it. */
export type NearMeProblem =
  | "unsupported"
  | "denied"
  | "timeout"
  | "unavailable"
  | "invalid"
  | "no-reading"
  | "outside"
  | "unchecked";
type Phase = "idle" | "locating" | "ping" | "flight" | "settled" | "error";
type LocationState = {
  phase: Phase;
  intent: number;
  position?: UserPosition;
  nearest?: NearestStation;
  message?: string;
  reason?: NearMeProblem;
  demo?: boolean;
};

export function useNearMe(snapshot: Snapshot) {
  const [state, setState] = useState<LocationState>({ phase: "idle", intent: 0 });
  const intent = useRef(0);
  const pending = useRef(false);
  const stopMotion = useRef<(() => void) | null>(null);
  const request = useRef<AbortController | null>(null);
  const cancel = useCallback(() => {
    intent.current += 1;
    pending.current = false;
    request.current?.abort();
    stopMotion.current?.();
    setState({ phase: "idle", intent: intent.current });
  }, []);
  useEffect(() => {
    const hide = () => {
      if (document.hidden) cancel();
    };
    document.addEventListener("visibilitychange", hide);
    return () => document.removeEventListener("visibilitychange", hide);
  }, [cancel]);
  useEffect(
    () => () => {
      intent.current += 1;
      pending.current = false;
      request.current?.abort();
      stopMotion.current?.();
    },
    [],
  );
  const transition = useCallback((id: number, phase: Phase) => {
    if (id !== intent.current) return;
    setState((previous) => ({ ...previous, phase }));
    window.dispatchEvent(
      new CustomEvent("jerebu:location-phase", { detail: { phase, intent: id } }),
    );
  }, []);
  useEffect(() => {
    if (state.phase !== "ping") return;
    const timer = setTimeout(() => {
      if (!stopMotion.current) transition(state.intent, "settled");
    }, 1500);
    return () => clearTimeout(timer);
  }, [state.phase, state.intent, transition]);
  const locate = useCallback(() => {
    if (pending.current) return;
    cancel();
    const id = intent.current;
    const fail = (reason: NearMeProblem, message: string) => {
      if (id !== intent.current) return;
      pending.current = false;
      setState({ phase: "error", intent: id, message, reason });
    };
    if (!navigator.geolocation) {
      fail(
        "unsupported",
        "Location is unavailable in this browser. Choose a region from the list.",
      );
      return;
    }
    pending.current = true;
    setState({ phase: "locating", intent: id });
    navigator.geolocation.getCurrentPosition(
      async ({ coords }) => {
        if (id !== intent.current) return;
        const position = {
          longitude: coords.longitude,
          latitude: coords.latitude,
          accuracy: coords.accuracy,
        };
        if (!validPosition(position)) {
          fail(
            "invalid",
            "The browser returned an invalid location. Try again or choose a region.",
          );
          return;
        }
        const coordinates: [number, number] = [position.longitude, position.latitude];
        const nearest = nearestEligibleStation(snapshot, coordinates);
        const base = { intent: id, position, demo: snapshot.mode === "demo" };
        if (!nearest) {
          pending.current = false;
          setState({
            ...base,
            phase: "error",
            reason: "no-reading",
            message: dictionary.en.locationNoReading,
          });
          return;
        }
        request.current = new AbortController();
        try {
          const response = await fetch("/data/malaysia-regions.geojson", {
            signal: request.current.signal,
          });
          if (!response.ok) throw new Error("Boundary unavailable");
          const geography = (await response.json()) as FeatureCollection<Geometry>;
          if (id !== intent.current) return;
          pending.current = false;
          if (!pointInMalaysia(coordinates, geography)) {
            setState({
              ...base,
              phase: "error",
              reason: "outside",
              message:
                "Your location is outside the mapped Malaysia boundaries. The map stays in Malaysia; choose a region to explore its stations.",
            });
            return;
          }
          setState({ ...base, nearest, phase: "ping" });
        } catch {
          if (id !== intent.current) return;
          pending.current = false;
          setState({
            ...base,
            nearest,
            phase: "error",
            reason: "unchecked",
            message:
              "Location found, but the map boundaries could not be checked. Your nearest station is listed below; the map has not moved.",
          });
        }
      },
      (error) => {
        fail(
          error.code === 1 ? "denied" : error.code === 3 ? "timeout" : "unavailable",
          error.code === 1
            ? "Location permission denied. Allow location in your browser to try again, or choose a region."
            : error.code === 3
              ? "Location request timed out. Try again or choose a region."
              : "Your location could not be determined. Try again or choose a region.",
        );
      },
      { enableHighAccuracy: false, timeout: 10_000, maximumAge: 60_000 },
    );
  }, [cancel, snapshot]);
  return { state, locate, cancel, dismiss: cancel, transition, stopMotion };
}
