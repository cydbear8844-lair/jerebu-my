"use client";

import { usePreferences } from "@/components/preferences";
import { LocateButton } from "@/components/sky/locate-button";
import { PlaceSwiper } from "@/components/sky/place-swiper";
import { ReadingBlock } from "@/components/sky/reading-block";
import { SlimBar, useScrolledPast } from "@/components/sky/slim-bar";
import { useSnapshotView } from "@/components/snapshot-gate";
import { AdviceTile } from "@/components/tiles/advice-tile";
import { AroundTile } from "@/components/tiles/around-tile";
import { ClearestTile } from "@/components/tiles/clearest-tile";
import { LevelsTile } from "@/components/tiles/levels-tile";
import { MalaysiaTile } from "@/components/tiles/malaysia-tile";
import { SourceTile } from "@/components/tiles/source-tile";
import { WindTile } from "@/components/tiles/wind-tile";
import { readingFor, useStoredPlace } from "@/lib/place";
import type { Snapshot } from "@/lib/types";
import { useExactLocation } from "@/lib/use-exact-location";
import { useHomePlace } from "@/lib/use-home-place";
import { useViewedPlace } from "@/lib/use-viewed-place";
import { useExample } from "@/lib/use-example";
import { PlaceLayout } from "./place-layout";
import { ReadingsUnavailable } from "./readings-unavailable";

export function HomeScreen() {
  const { snapshot } = useSnapshotView();
  return snapshot.status === "available" ? <Home snapshot={snapshot} /> : <ReadingsUnavailable />;
}

function Home({ snapshot }: { snapshot: Snapshot }) {
  const { retrievedAt } = useSnapshotView();
  const { t, saved } = usePreferences();
  const { stored, position } = useStoredPlace();
  const current = useHomePlace(snapshot);
  const { places, index, show } = useViewedPlace(current, saved, snapshot, { stored, position });
  const location = useExactLocation(snapshot);
  const { past, watch: watchReading } = useScrolledPast();

  const place = places[index];
  const reading = readingFor(place, snapshot);
  const example = useExample({ place, reading, retrievedAt });
  const malaysia = place.kind === "malaysia";
  const listed = (id: string) => snapshot.stations.some((station) => station.id === id);
  // The first place falls back to its region. One being looked at stays, without a reading.
  const note =
    index === 0 && stored?.kind === "station" && !listed(stored.stationId)
      ? t("stationMissing")
      : place.kind === "station" && !listed(place.stationId)
        ? t("stationGone")
        : undefined;
  const around = <AroundTile key="around" place={place} reading={reading} />;
  return (
    <>
      <PlaceLayout
        level={reading.level}
        example={example}
        tiles={
          <>
            {reading.value === null && around}
            <AdviceTile place={place} reading={reading} />
            {reading.value !== null && around}
            {malaysia && <LevelsTile />}
            <WindTile place={place} />
            <ClearestTile />
            <MalaysiaTile />
            <SourceTile place={place} reading={reading} />
          </>
        }
      >
        <PlaceSwiper
          places={places}
          index={index}
          onChange={(next) => {
            location.cancel();
            show(next);
          }}
        >
          <ReadingBlock
            ref={watchReading}
            place={place}
            reading={reading}
            snapshot={snapshot}
            heading="h1"
            sources="names"
            seeLink
            note={note}
            example={example}
          />
          <LocateButton
            locating={location.locating}
            byVisitor={location.byVisitor}
            problem={location.problem}
            onAsk={location.ask}
            onCancel={location.cancel}
            choose={malaysia}
          />
        </PlaceSwiper>
      </PlaceLayout>
      <SlimBar place={place} reading={reading} snapshot={snapshot} shown={past} />
    </>
  );
}
