"use client";

import { MapPin } from "lucide-react";
import dynamic from "next/dynamic";
import { MapBoundary } from "@/components/map-boundary";
import { usePreferences } from "@/components/preferences";
import { DataAttribution } from "@/components/sky/data-attribution";
import { useSnapshotView } from "@/components/snapshot-gate";
import { fill } from "@/lib/i18n";
import type { Station } from "@/lib/types";
import { useTheme } from "@/lib/use-theme";
import { Tile } from "./tile";
import { useSeen } from "./use-seen";

const MalaysiaMap = dynamic(
  () => import("@/components/malaysia-map").then((module) => module.MalaysiaMap),
  { ssr: false },
);

/** The map code is large, so it waits until the map is less than about half a screen away. */
const NEAR_VIEW: IntersectionObserverInit = { rootMargin: "400px 0px" };

const SOURCES = [
  { name: "OpenStreetMap contributors", url: "https://www.openstreetmap.org/copyright" },
  { name: "ODbL 1.0", url: "https://opendatacommons.org/licenses/odbl/1-0/" },
  { name: "geoBoundaries", url: "https://www.geoboundaries.org/" },
  { name: "MapLibre", url: "https://maplibre.org/" },
];

/** Where a station is, in numbers and on a small map. */
export function LocationTile({ station }: { station: Station }) {
  const { t } = usePreferences();
  const { snapshot } = useSnapshotView();
  const { theme } = useTheme();
  const { seen: near, watch } = useSeen(NEAR_VIEW);
  const [east, north] = station.coordinates.map((degrees) => degrees.toFixed(4));
  const failed = (
    <p role="status" className="tile-location-failed">
      {t("stationMapFailure")}
    </p>
  );
  return (
    <Tile kind="location" title={t("stationLocation")} icon={MapPin}>
      <dl className="tile-source-facts">
        <div>
          <dt>{t("coordinates")}</dt>
          <dd>{fill(t("position"), { north, east })}</dd>
        </div>
      </dl>
      <p>{t(snapshot.mode === "demo" ? "stationFictional" : "stationUnverified")}</p>
      <div ref={watch} className="tile-location-map">
        <MapBoundary fallback={failed}>
          {near && (
            <MalaysiaMap
              theme={theme}
              indexScale={snapshot.indexScale}
              summaries={snapshot.summaries}
              regionId={station.regionId}
              station={station}
              fallback={failed}
            />
          )}
        </MapBoundary>
      </div>
      <div className="tile-note">
        <DataAttribution sources={SOURCES} />
      </div>
    </Tile>
  );
}
