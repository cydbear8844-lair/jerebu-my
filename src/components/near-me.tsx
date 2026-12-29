"use client";

import { useEffect, useRef } from "react";
import Link from "next/link";
import { LocateFixed, X } from "lucide-react";
import type { LngLat } from "maplibre-gl";
import { formatMYT, indexDefinition } from "@/lib/domain";
import { dictionary, fill } from "@/lib/i18n";
import { levelFor, levelWord } from "@/lib/levels";
import { hiddenBelow, panelRoom } from "@/lib/map-panel";
import type { useNearMe } from "@/lib/use-near-me";
import { MapMarker, MarkerContent, useMap } from "./ui/map";
import { usePreferences } from "./preferences";
import "./near-me.css";

const BM_COPY: Record<string, string> = {
  "Near me result": "Hasil berdekatan saya",
  "Dismiss location result": "Tutup hasil lokasi",
  "Finding your location…": "Mencari lokasi anda…",
  "Location found. Finding your nearest station…": "Lokasi ditemui. Mencari stesen terdekat…",
  "Moving to your nearest station…": "Bergerak ke stesen terdekat…",
  "away · straight-line distance": "dari anda · jarak garis lurus",
  "Fictional demo station and reading. ": "Stesen dan bacaan demo rekaan. ",
  "This is a station reading, not a reading at your location.":
    "Ini ialah bacaan stesen, bukan bacaan di lokasi anda.",
  "Malaysian IPU": "IPU Malaysia",
  "View station": "Lihat stesen",
  "Location accuracy": "Ketepatan lokasi",
  "Coordinates stay in this session.": "Koordinat hanya disimpan dalam sesi ini.",
  "Your location": "Lokasi anda",
  "Your approximate location": "Anggaran lokasi anda",
  "Nearest station": "Stesen terdekat",
  "Location is unavailable in this browser. Choose a region from the list.":
    "Lokasi tidak tersedia dalam pelayar ini. Pilih negeri atau wilayah daripada senarai.",
  "The browser returned an invalid location. Try again or choose a region.":
    "Pelayar mengembalikan lokasi yang tidak sah. Cuba lagi atau pilih negeri atau wilayah.",
  [dictionary.en.locationNoReading]: dictionary.bm.locationNoReading,
  "Your location is outside the mapped Malaysia boundaries. The map stays in Malaysia; choose a region to explore its stations.":
    "Lokasi anda berada di luar sempadan Malaysia pada peta. Peta kekal di Malaysia; pilih negeri atau wilayah untuk melihat stesennya.",
  "Location found, but the map boundaries could not be checked. Your nearest station is listed below; the map has not moved.":
    "Lokasi ditemui, tetapi sempadan peta tidak dapat disemak. Stesen terdekat disenaraikan di bawah; peta belum bergerak.",
  "Location permission denied. Allow location in your browser to try again, or choose a region.":
    "Kebenaran lokasi ditolak. Benarkan lokasi dalam pelayar untuk mencuba lagi, atau pilih negeri atau wilayah.",
  "Location request timed out. Try again or choose a region.":
    "Permintaan lokasi tamat masa. Cuba lagi atau pilih negeri atau wilayah.",
  "Your location could not be determined. Try again or choose a region.":
    "Lokasi anda tidak dapat ditentukan. Cuba lagi atau pilih negeri atau wilayah.",
};

function useNearMeText() {
  const { lang, t } = usePreferences();
  return {
    lang,
    t,
    text: (english: string) => (lang === "bm" ? (BM_COPY[english] ?? english) : english),
  };
}

export type NearMeController = ReturnType<typeof useNearMe>;

export function NearMeButton({
  controller,
  onBeforeLocate,
}: {
  controller: NearMeController;
  onBeforeLocate?: () => void;
}) {
  const { lang, t } = usePreferences();
  const locating = controller.state.phase === "locating";
  return (
    <button
      className="map-button near-me-button"
      data-location-phase={controller.state.phase}
      aria-busy={locating}
      onClick={() => {
        if (locating) {
          controller.cancel();
          return;
        }
        onBeforeLocate?.();
        controller.locate();
      }}
    >
      <span className="press">
        <LocateFixed aria-hidden="true" />
        {locating ? (
          <span>
            {lang === "bm" ? "Mencari lokasi…" : "Locating…"} <u>{t("cancel")}</u>
          </span>
        ) : (
          t("nearMe")
        )}
      </span>
    </button>
  );
}

export function NearMeCard({ controller }: { controller: NearMeController }) {
  const { lang, t, text } = useNearMeText();
  const { state } = controller;
  if (state.phase === "idle") return null;
  const result = state.nearest;
  const revealed = state.phase === "settled" || state.phase === "error";
  const scale = result?.observation.indexScale ?? "MY_IPU";
  const level = levelFor(result?.observation.value ?? null, scale);
  return (
    <section
      className="map-panel near-me-card"
      data-map-panel
      aria-label={text("Near me result")}
      data-location-phase={state.phase}
    >
      <button
        className="map-close near-me-dismiss"
        aria-label={text("Dismiss location result")}
        onClick={(event) => {
          controller.dismiss();
          // A keyboard press has detail 0 and scrolls to the focused button; a tap stays at the map.
          document
            .querySelector<HTMLElement>(".near-me-button")
            ?.focus({ preventScroll: event.detail > 0 });
        }}
      >
        <span className="press">
          <X aria-hidden="true" />
        </span>
      </button>
      <div role="status" aria-live="polite">
        {state.phase === "locating" ? <p>{text("Finding your location…")}</p> : null}
        {state.phase === "ping" ? (
          <p>{text("Location found. Finding your nearest station…")}</p>
        ) : null}
        {state.phase === "flight" ? <p>{text("Moving to your nearest station…")}</p> : null}
        {state.message ? <p>{text(state.message)}</p> : null}
        {result ? (
          <div className="near-me-details" data-revealed={revealed} aria-hidden={!revealed}>
            <p className="near-me-eyebrow">{text("Nearest station")}</p>
            <h2>{result.station.name}</h2>
            {result.station.recordType === "provider_location" && (
              <p>
                {lang === "en"
                  ? "Provider location; physical station identity unverified."
                  : "Lokasi pembekal; identiti stesen fizikal belum disahkan."}
              </p>
            )}
            <p>
              {result.distanceKm < 1
                ? `${Math.round(result.distanceKm * 1000)} m`
                : `${result.distanceKm.toFixed(1)} km`}{" "}
              {text("away · straight-line distance")}
            </p>
            <p className="near-me-reading" data-level={level}>
              <span className="place-swatch" aria-hidden="true" />{" "}
              <strong>{result.observation.value}</strong> {levelWord(level, scale, lang)} ·{" "}
              {text(indexDefinition(scale).label)}
            </p>
            <p className="near-me-meta">
              {fill(t("measuredAt"), {
                time: `${formatMYT(result.observation.observedAt, lang)} MYT`,
              })}
            </p>
            <p>
              {state.demo ? text("Fictional demo station and reading. ") : ""}
              {text("This is a station reading, not a reading at your location.")}
            </p>
            <Link
              prefetch={false}
              className="near-me-link"
              tabIndex={revealed ? undefined : -1}
              href={`/station/${result.station.id}`}
            >
              {text("View station")}
            </Link>
          </div>
        ) : null}
        {state.position && revealed ? (
          <p className="near-me-accuracy">
            {text("Location accuracy")}: ±{Math.round(state.position.accuracy)} m.{" "}
            {text("Coordinates stay in this session.")}
          </p>
        ) : null}
      </div>
    </section>
  );
}

export function NearMeMapEffects({ controller }: { controller: NearMeController }) {
  const { text } = useNearMeText();
  const { map, isLoaded } = useMap();
  const { state, transition, stopMotion: stopMotionRef } = controller;
  const position = state.position;
  const nearest = state.nearest;
  const id = state.intent;
  const ringRef = useRef<SVGCircleElement>(null);
  const cancel = controller.cancel;
  useEffect(() => {
    if (!map || state.phase !== "locating") return;
    const container = map.getContainer();
    container.addEventListener("pointerdown", cancel);
    container.addEventListener("wheel", cancel, { passive: true });
    container.addEventListener("keydown", cancel);
    return () => {
      container.removeEventListener("pointerdown", cancel);
      container.removeEventListener("wheel", cancel);
      container.removeEventListener("keydown", cancel);
    };
  }, [map, state.phase, cancel]);
  useEffect(() => {
    if (!map || !isLoaded || !position || !nearest || state.phase !== "ping") return;
    let active = true;
    let moving = false;
    let completionGuard: ReturnType<typeof setTimeout> | undefined;
    const reduced = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const motion = getComputedStyle(document.documentElement);
    const milliseconds = (value: string, fallback: number) => {
      const numeric = parseFloat(value);
      return Number.isFinite(numeric)
        ? numeric * (value.trim().endsWith("ms") ? 1 : 1000)
        : fallback;
    };
    const lead = Math.min(
      250,
      Math.max(150, milliseconds(motion.getPropertyValue("--motion-ping-lead"), 200)),
    );
    const duration = Math.min(
      1200,
      Math.max(800, milliseconds(motion.getPropertyValue("--motion-camera"), 1000)),
    );
    const container = map.getContainer();
    /** Brings the visitor and the station into the part of the map that the card leaves free. */
    const frame = (duration: number) => {
      const mapRect = container.getBoundingClientRect();
      const card = document.querySelector<HTMLElement>(".near-me-card");
      const cardRect = card?.getBoundingClientRect();
      const detailsRect = card
        ?.querySelector<HTMLElement>(".near-me-details")
        ?.getBoundingClientRect();
      const narrow = panelRoom(container, card).bottom > 0 || container.clientWidth < 600;
      const cardOverlaps =
        cardRect &&
        cardRect.right > mapRect.left &&
        cardRect.left < mapRect.right &&
        cardRect.bottom > mapRect.top &&
        cardRect.top < mapRect.bottom;
      const occupiedWidth = cardOverlaps ? Math.max(0, mapRect.right - cardRect.left) + 24 : 45;
      const occupiedHeight = cardOverlaps
        ? Math.max(cardRect.height, (detailsRect?.height ?? 0) + 64) +
          Math.max(0, mapRect.bottom - cardRect.bottom) +
          24
        : 120; // Clears the row of zoom buttons on phones, marker included.
      const bottom = Math.max(narrow ? occupiedHeight : 80, hiddenBelow(container) + 24);
      map.fitBounds(
        [
          [
            Math.min(position.longitude, nearest.station.coordinates[0]),
            Math.min(position.latitude, nearest.station.coordinates[1]),
          ],
          [
            Math.max(position.longitude, nearest.station.coordinates[0]),
            Math.max(position.latitude, nearest.station.coordinates[1]),
          ],
        ],
        {
          bearing: 0,
          pitch: 0,
          duration,
          maxZoom: 12,
          padding: {
            top: 110,
            bottom: Math.min(bottom, container.clientHeight * 0.55 || bottom),
            ...(narrow
              ? { left: 45, right: 45 }
              : { left: 80, right: Math.min(occupiedWidth, container.clientWidth - 200) }),
          },
          absolutePadding: true,
        },
        // Tells the map that this move is for the visitor, not for the whole country.
        { forVisitor: true },
      );
    };
    /** Where the flight ended, to know whether the visitor still looks at that. */
    let end: { center: LngLat; zoom: number } | undefined;
    const arrived = () => {
      end = { center: map.getCenter(), zoom: map.getZoom() };
    };
    let width = container.clientWidth;
    const resized = () => {
      if (container.clientWidth === width) return;
      width = container.clientWidth;
      const still =
        end &&
        Math.abs(map.getZoom() - end.zoom) < 0.01 &&
        map.getCenter().distanceTo(end.center) < 1;
      if (!moving && !still) return;
      frame(0);
      arrived();
    };
    map.on("resize", resized);
    const finish = () => {
      if (!active) return;
      moving = false;
      stop();
      arrived();
      transition(id, "settled");
    };
    const stop = () => {
      active = false;
      clearTimeout(timer);
      clearTimeout(completionGuard);
      map.off("moveend", finish);
      container.removeEventListener("pointerdown", manual);
      container.removeEventListener("wheel", manual);
      container.removeEventListener("keydown", manual);
      if (moving) {
        moving = false;
        map.stop();
      }
    };
    stopMotionRef.current = stop;
    const manual = () => {
      stop();
      if (ringRef.current) ringRef.current.style.animation = "none";
      transition(id, "settled");
    };
    container.addEventListener("pointerdown", manual);
    container.addEventListener("wheel", manual, { passive: true });
    container.addEventListener("keydown", manual);
    window.dispatchEvent(
      new CustomEvent("jerebu:location-phase", { detail: { phase: "ping", intent: id } }),
    );
    const timer = setTimeout(
      () => {
        if (!active) return;
        transition(id, "flight");
        moving = true;
        // Ends a move to somewhere else, which `finish` would take for the end of this one.
        map.stop();
        map.on("moveend", finish);
        frame(reduced ? 0 : duration);
        if (!map.isMoving()) finish();
        else
          completionGuard = setTimeout(() => {
            map.stop();
            finish();
          }, duration + 500);
      },
      reduced ? 0 : lead,
    );
    return () => {
      stop();
      if (stopMotionRef.current === stop) stopMotionRef.current = null;
      container.removeEventListener("pointerdown", manual);
      container.removeEventListener("wheel", manual);
      container.removeEventListener("keydown", manual);
      map.off("resize", resized);
    };
    // One motion lifecycle per intent; phase transitions must not stop its camera.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [map, isLoaded, id, position, nearest, transition, stopMotionRef]);
  if (!position || !map || !isLoaded) return null;
  return (
    <>
      <MapMarker longitude={position.longitude} latitude={position.latitude} anchor="center">
        <MarkerContent>
          <div
            className="near-me-user"
            data-location-phase={state.phase}
            role="img"
            aria-label={text("Your approximate location")}
          >
            <svg key={id} className="near-me-ping" viewBox="0 0 80 80" aria-hidden="true">
              <circle
                ref={ringRef}
                className="near-me-ring"
                data-testid="near-me-ring"
                cx="40"
                cy="40"
                r="12"
              />
              <circle cx="40" cy="40" r="6" className="near-me-dot" />
            </svg>
            <span className="near-me-user-label">{text("Your location")}</span>
          </div>
        </MarkerContent>
      </MapMarker>
      {nearest ? (
        <MapMarker
          longitude={nearest.station.coordinates[0]}
          latitude={nearest.station.coordinates[1]}
          anchor="center"
        >
          <MarkerContent>
            <span
              className="near-me-station"
              role="img"
              aria-label={`${text("Nearest station")}: ${nearest.station.name}`}
            >
              S
            </span>
          </MarkerContent>
        </MapMarker>
      ) : null}
    </>
  );
}
