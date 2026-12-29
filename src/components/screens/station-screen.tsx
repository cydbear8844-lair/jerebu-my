"use client";

import { NotFoundScreen } from "./not-found-screen";
import { CurrentObservationsNote, History } from "@/components/history";
import { LocationActions } from "@/components/location-actions";
import { usePreferences } from "@/components/preferences";
import { ReadingBlock } from "@/components/sky/reading-block";
import { SlimBar, useScrolledPast } from "@/components/sky/slim-bar";
import { useSnapshotView } from "@/components/snapshot-gate";
import { AdviceTile } from "@/components/tiles/advice-tile";
import { AroundTile } from "@/components/tiles/around-tile";
import { LocationTile } from "@/components/tiles/location-tile";
import { SourceTile } from "@/components/tiles/source-tile";
import { WindTile } from "@/components/tiles/wind-tile";
import { stationListIncomplete } from "@/lib/domain";
import { readingFor, type HomePlace } from "@/lib/place";
import type { Snapshot, Station } from "@/lib/types";
import { useExample } from "@/lib/use-example";
import { PlaceLayout } from "./place-layout";
import { ReadingsUnavailable } from "./readings-unavailable";
import "./detail-screen.css";

export function StationScreen({ stationId }: { stationId: string }) {
  const { t } = usePreferences();
  const { snapshot } = useSnapshotView();
  const station = snapshot.stations.find((item) => item.id === stationId);
  if (station && snapshot.status === "available")
    return <StationPage station={station} snapshot={snapshot} />;
  // Only a complete list shows that there is no such station.
  if (stationListIncomplete(snapshot))
    return <ReadingsUnavailable title={t("stationUnavailable")} choose />;
  return <NotFoundScreen />;
}

function StationPage({ station, snapshot }: { station: Station; snapshot: Snapshot }) {
  const { retrievedAt } = useSnapshotView();
  const { past, watch } = useScrolledPast();
  const place: HomePlace = {
    kind: "station",
    regionId: station.regionId,
    stationId: station.id,
    how: "browsing",
  };
  const reading = readingFor(place, snapshot);
  const example = useExample({ place, reading, retrievedAt });
  const demo = snapshot.mode === "demo";
  return (
    <>
      <PlaceLayout
        level={reading.level}
        example={example}
        tiles={
          <>
            {reading.value === null && <AroundTile place={place} reading={reading} />}
            <AdviceTile place={place} reading={reading} />
            <WindTile place={place} />
            <LocationTile station={station} />
            <SourceTile place={place} reading={reading}>
              {!demo && <CurrentObservationsNote />}
            </SourceTile>
          </>
        }
        below={
          demo && (
            <History stations={[station]} initialStationId={station.id} asOf={snapshot.asOf} />
          )
        }
      >
        <div className="place-still sky-copy">
          <ReadingBlock
            ref={watch}
            place={place}
            reading={reading}
            snapshot={snapshot}
            heading="h1"
            sources="names"
            example={example}
            regionLink
          />
          <div className="sky-action">
            <LocationActions id={station.id} />
          </div>
        </div>
      </PlaceLayout>
      <SlimBar place={place} reading={reading} snapshot={snapshot} shown={past} />
    </>
  );
}
