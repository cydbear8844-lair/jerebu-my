import type { FeatureCollection, Geometry, Position } from "geojson";

type Span = { west: number; east: number; regionId: string };

const ROW = 0.05;
const MAX_ROWS = 5_000;

/**
 * Finds the region under a position. Each row of latitude is worked out once and kept, because map
 * labels ask about hundreds of positions on every camera frame.
 */
export function landRows(geography: FeatureCollection<Geometry, { regionId: string }>) {
  const polygons = geography.features.flatMap(({ geometry, properties }) => {
    const shapes: Position[][][] =
      geometry.type === "Polygon"
        ? [geometry.coordinates]
        : geometry.type === "MultiPolygon"
          ? geometry.coordinates
          : [];
    return shapes.map((rings) => {
      let south = Infinity;
      let north = -Infinity;
      for (const [, latitude] of rings[0] ?? []) {
        south = Math.min(south, latitude);
        north = Math.max(north, latitude);
      }
      return { rings, south, north, regionId: properties.regionId };
    });
  });
  const rows = new Map<string, Span[]>();

  function spansAt(latitude: number) {
    const spans: Span[] = [];
    for (const { rings, south, north, regionId } of polygons) {
      if (latitude < south || latitude > north) continue;
      // Holes count as crossings too, so an enclave is left out of the region around it.
      const crossings: number[] = [];
      for (const ring of rings)
        for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
          const [x1, y1] = ring[i];
          const [x2, y2] = ring[j];
          if (y1 > latitude !== y2 > latitude)
            crossings.push(((x2 - x1) * (latitude - y1)) / (y2 - y1) + x1);
        }
      crossings.sort((a, b) => a - b);
      for (let i = 0; i + 1 < crossings.length; i += 2)
        spans.push({ west: crossings[i], east: crossings[i + 1], regionId });
    }
    return spans;
  }

  /** The region at a position, or null at sea. Rows get finer as the map zooms in. */
  return (longitude: number, latitude: number, zoom: number): string | null => {
    const height = ROW / 2 ** Math.max(0, Math.floor(zoom) - 6);
    const row = Math.round(latitude / height);
    const key = `${height}:${row}`;
    let spans = rows.get(key);
    if (!spans) {
      spans = spansAt(row * height);
      if (rows.size >= MAX_ROWS) rows.clear();
      rows.set(key, spans);
    }
    for (const span of spans)
      if (longitude >= span.west && longitude < span.east) return span.regionId;
    return null;
  };
}
