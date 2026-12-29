import { Fragment } from "react";
import { regionReadings } from "@/lib/region-readings";
import type { Snapshot } from "@/lib/types";
import shapes from "./still-map-shapes.json";
import "./still-map.css";

type Marker = { x: number; y: number; fromX: number; fromY: number };
const paths: Record<string, string> = shapes.regions;
const markers: Record<string, Marker | undefined> = shapes.markers;

/**
 * Decoration: the text beside it must say which region is at which level. With a current region it
 * shows where that one is, so the others have no level.
 */
export function StillMap({ snapshot, currentId }: { snapshot: Snapshot; currentId?: string }) {
  // The current region is drawn after its neighbours, which would cover its outline. The small ones
  // still come last: Selangor's shape has no holes for Kuala Lumpur and Putrajaya.
  const layer = (id: string) => (markers[id] ? 2 : 0) + (id === currentId ? 1 : 0);
  const regions = regionReadings(snapshot).sort((a, b) => layer(a.region.id) - layer(b.region.id));
  const attributes = ({ region, level }: (typeof regions)[number]) => ({
    "data-region": region.id,
    "data-level": !currentId || region.id === currentId ? level : undefined,
    "data-current": region.id === currentId || undefined,
  });
  return (
    <svg
      className="still-map"
      data-testid="still-map"
      viewBox={`0 0 ${shapes.width} ${shapes.height}`}
      aria-hidden="true"
    >
      <path className="still-gap" d={`M${shapes.gapX} 0V${shapes.height}`} />
      {regions.map((reading) => (
        <Fragment key={reading.region.id}>
          {reading.region.id === currentId && (
            <path className="still-outline" d={paths[currentId]} />
          )}
          <path className="still-region" d={paths[reading.region.id]} {...attributes(reading)} />
        </Fragment>
      ))}
      {regions.map((reading) => {
        const marker = markers[reading.region.id];
        if (!marker) return null;
        const { x, y, fromX, fromY } = marker;
        return (
          <g key={reading.region.id} className="still-marker" {...attributes(reading)}>
            <path d={`M${fromX} ${fromY}L${x} ${y}`} />
            {reading.region.id === currentId && (
              <circle className="still-outline" cx={x} cy={y} r="30" />
            )}
            <circle className="still-dot" cx={x} cy={y} r="30" />
          </g>
        );
      })}
    </svg>
  );
}
