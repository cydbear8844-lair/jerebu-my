"use client";

import { CurrentObservationsNote, History } from "@/components/history";
import { LocationActions } from "@/components/location-actions";
import { usePreferences } from "@/components/preferences";
import { regionName } from "@/components/sky/place-label";
import { ReadingBlock } from "@/components/sky/reading-block";
import { SlimBar, useScrolledPast } from "@/components/sky/slim-bar";
import { useSnapshotView } from "@/components/snapshot-gate";
import { AdviceTile } from "@/components/tiles/advice-tile";
import { AroundTile } from "@/components/tiles/around-tile";
import { PlaceTile } from "@/components/tiles/place-tile";
import { RangeTile } from "@/components/tiles/range-tile";
import { SourceTile } from "@/components/tiles/source-tile";
import { StationsTile } from "@/components/tiles/stations-tile";
import { WindTile } from "@/components/tiles/wind-tile";
import { readingFor, type HomePlace } from "@/lib/place";
import type { Region, Snapshot } from "@/lib/types";
import { useExample } from "@/lib/use-example";
import { PlaceLayout } from "./place-layout";
import { ReadingsUnavailable } from "./readings-unavailable";
import "./detail-screen.css";

export function RegionScreen({ region }: { region: Region }) {
  const { lang } = usePreferences();
  const { snapshot } = useSnapshotView();
  return snapshot.status === "available" ? (
    <RegionPage region={region} snapshot={snapshot} />
  ) : (
    <ReadingsUnavailable place={regionName(region.id, lang)} />
  );
}

function RegionPage({ region, snapshot }: { region: Region; snapshot: Snapshot }) {
  const { retrievedAt } = useSnapshotView();
  const { past, watch } = useScrolledPast();
  const place: HomePlace = { kind: "region", regionId: region.id, how: "browsing" };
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
            <PlaceTile region={region} reading={reading} />
            <StationsTile regionId={region.id} />
            <RangeTile regionId={region.id} />
            <WindTile place={place} />
            <SourceTile place={place} reading={reading}>
              {!demo && <CurrentObservationsNote />}
            </SourceTile>
          </>
        }
        below={
          demo && (
            <History
              stations={snapshot.stations.filter((station) => station.regionId === region.id)}
              initialStationId={(reading.station ?? reading.last?.station)?.id}
              asOf={snapshot.asOf}
            />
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
          />
          <div className="sky-action">
            <LocationActions id={region.id} />
          </div>
        </div>
      </PlaceLayout>
      <SlimBar place={place} reading={reading} snapshot={snapshot} shown={past} />
    </>
  );
}
