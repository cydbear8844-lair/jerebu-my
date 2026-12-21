"use client";

import { useEffect, useMemo, useRef } from "react";
import type { FeatureCollection, Geometry } from "geojson";
import { categoryFor, indexDefinition } from "@/lib/domain";
import { landRows } from "@/lib/land-rows";
import { geometryBounds } from "@/lib/nearest-station";
import { REGIONS } from "@/lib/regions";
import type { RegionSummary } from "@/lib/types";
import { usePreferences } from "./preferences";
import { useMap } from "./ui/map";

type Box = { x: number; y: number; width: number; height: number };
const intersects = (a: Box, b: Box) =>
  a.x < b.x + b.width + 8 &&
  a.x + a.width + 8 > b.x &&
  a.y < b.y + b.height + 6 &&
  a.y + a.height + 6 > b.y;

// Matches .map-preview in ui-refinement.css.
const PREVIEW = { left: 22, right: 76, width: 270 };

// Below this many pixels per degree the peninsula is too small to carry its own names. They line
// up at sea instead, north to south, so that the leaders fan out without crossing.
const COMPACT_SCALE = 42;
const MARGIN = 10;
const WEST_COLUMN = ["perlis", "kedah", "pulau-pinang", "perak", "selangor"];
const EAST_COLUMN = ["kelantan", "terengganu", "pahang", "negeri-sembilan", "melaka", "johor"];

type Point = { x: number; y: number };
const side = (a: Point, b: Point, c: Point) =>
  (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x) > 0;
const linesCross = (a: Point, b: Point, c: Point, d: Point) =>
  side(a, b, c) !== side(a, b, d) && side(c, d, a) !== side(c, d, b);
const leaderEnd = (point: Point, box: Box): Point =>
  point.x >= box.x && point.x <= box.x + box.width
    ? { x: point.x, y: box.y > point.y ? box.y : box.y + box.height }
    : { x: box.x > point.x ? box.x : box.x + box.width, y: box.y + box.height / 2 };
const onLine = (box: Box, from: Point, to: Point) => {
  const right = box.x + box.width;
  const bottom = box.y + box.height;
  return (
    [from, to].some((p) => p.x > box.x && p.x < right && p.y > box.y && p.y < bottom) ||
    linesCross(from, to, { x: box.x, y: box.y }, { x: right, y: bottom }) ||
    linesCross(from, to, { x: right, y: box.y }, { x: box.x, y: bottom })
  );
};

/** Kuala Lumpur and Putrajaya are enclaves, so a leader or callout may cross Selangor. */
const enclosing = (id: string) => (id === "kuala-lumpur" || id === "putrajaya" ? "selangor" : id);

export function MapRegionLabels({
  activeId,
  regionId,
  summaries,
  geography,
  indexScale = "MY_IPU",
  onHover,
  onSelect,
  showValues = true,
}: {
  activeId: string;
  regionId?: string;
  summaries: RegionSummary[];
  geography: FeatureCollection<Geometry, { regionId: string }>;
  indexScale?: string;
  onHover?: (id: string | null) => void;
  onSelect?: (id: string) => void;
  showValues?: boolean;
}) {
  const { map, isLoaded } = useMap();
  const { lang, t } = usePreferences();
  const root = useRef<HTMLDivElement>(null);
  const land = useMemo(
    () => ({
      bounds: new Map(
        geography.features.map((f) => [f.properties.regionId, geometryBounds(f.geometry)]),
      ),
      at: landRows(geography),
    }),
    [geography],
  );
  useEffect(() => {
    if (!map || !isLoaded || !root.current) return;
    let frame = 0;
    function regionAt(x: number, y: number) {
      const { lng, lat } = map!.unproject([x, y]);
      return land.at(lng, lat, map!.getZoom());
    }
    /** True when the box touches only sea or the regions it is allowed to cover. */
    function onlyOver(box: Box, allowed: string[]) {
      // Close enough together that the tip of a state cannot slip between two points.
      const columns = Math.ceil(box.width / 12);
      const rows = Math.ceil(box.height / 12);
      for (let row = 0; row <= rows; row++)
        for (let column = 0; column <= columns; column++) {
          const region = regionAt(
            box.x + (box.width * column) / columns,
            box.y + (box.height * row) / rows,
          );
          if (region && !allowed.includes(region)) return false;
        }
      return true;
    }
    /** How many other regions a leader crosses. One that runs under a label is of no use at all. */
    function regionsCrossed(id: string, point: Point, box: Box, labels: Box[]) {
      const end = leaderEnd(point, box);
      if (labels.some((label) => onLine(label, point, end))) return Infinity;
      const crossed = new Set<string>();
      for (let step = 1; step <= 12; step++) {
        const under = regionAt(
          point.x + ((end.x - point.x) * step) / 12,
          point.y + ((end.y - point.y) * step) / 12,
        );
        const region = under && enclosing(under);
        if (region && region !== enclosing(id)) crossed.add(region);
      }
      return crossed.size;
    }
    function place() {
      if (!map || !root.current) return;
      const container = map.getContainer();
      const width = container.clientWidth;
      const height = container.clientHeight;
      root.current.dataset.detail = String(map.getZoom() >= 6.3);
      const compact =
        !regionId && map.project([101, 4]).x - map.project([100, 4]).x < COMPACT_SCALE;
      root.current.dataset.compact = String(compact);
      const containerRect = container.getBoundingClientRect();
      const boxOf = (element: HTMLElement): Box => {
        const rect = element.getBoundingClientRect();
        return {
          x: rect.left - containerRect.left,
          y: rect.top - containerRect.top,
          width: rect.width,
          height: rect.height,
        };
      };
      const boxesOf = (scope: string, selector: string) =>
        [...(container.closest(scope)?.querySelectorAll<HTMLElement>(selector) ?? [])]
          .filter((element) => getComputedStyle(element).display !== "none")
          .map(boxOf);
      const controls = boxesOf(".map-stage", ".map-controls,.map-views");
      const markers = boxesOf(".map-stage", ".station-marker,.near-me-station");
      type Spot = { point: Point; box: Box; leader: boolean };
      const labels = REGIONS.flatMap((region) => {
        const el = root.current!.querySelector<HTMLElement>(`[data-label-id="${region.id}"]`);
        if (!el) return [];
        const bounds = land.bounds.get(region.id);
        const southWest = bounds && map.project([bounds[0], bounds[1]]);
        const northEast = bounds && map.project([bounds[2], bounds[3]]);
        const point = map.project(region.center);
        return [
          {
            region,
            el,
            point,
            inView:
              point.x >= 0 &&
              point.x <= width &&
              point.y >= 0 &&
              point.y <= height &&
              !controls.some((control) =>
                intersects({ x: point.x, y: point.y, width: 0, height: 0 }, control),
              ),
            w: el.offsetWidth,
            h: el.offsetHeight,
            federal: region.kind === "federal_territory",
            value: summaries.find((s) => s.regionId === region.id)?.value ?? -1,
            span: southWest && northEast ? northEast.x - southWest.x : 0,
            rise: southWest && northEast ? southWest.y - northEast.y : 0,
          },
        ];
      });
      // The region's colour has to stay visible around its name.
      const fitsInside = (label: (typeof labels)[number]) =>
        !label.federal &&
        (Boolean(regionId) || (label.span >= label.w * 0.75 && label.rise >= label.h * 1.8));
      const columns = new Map<string, Box>();
      if (compact) {
        const sized = (ids: string[]) =>
          ids.flatMap((id) => labels.find((l) => l.region.id === id) ?? []);
        const west = map.project([land.bounds.get("kedah")![0], 4]).x - 10;
        const east = map.project([land.bounds.get("johor")![2], 4]).x + 12;
        const north = map.project([101, land.bounds.get("perlis")![3]]).y;
        const south = map.project([101, land.bounds.get("johor")![1]]).y;
        const stack = (
          column: typeof labels,
          top: number,
          left: (l: (typeof labels)[number]) => number,
        ) => {
          let y = top;
          for (const label of column) {
            const x = Math.max(MARGIN, left(label));
            columns.set(label.region.id, { x, y, width: label.w, height: label.h });
            y += label.h + 7;
          }
          return y;
        };
        const tall = (column: typeof labels) => column.reduce((sum, l) => sum + l.h + 7, -7);
        const westward = sized(WEST_COLUMN);
        const eastward = sized(EAST_COLUMN);
        const westEnd = stack(westward, (north + south - tall(westward)) / 2, (l) => west - l.w);
        // Ends level with the south of Johor, which leaves the sea below for the two callouts.
        let eastTop = south + 8 - tall(eastward);
        // On the narrowest phones this column fills the sea beside Labuan, so Labuan goes above it.
        const labuan = sized(["labuan"])[0];
        const [views] = boxesOf(".map-stage", ".map-views");
        const widest = Math.max(...eastward.map((l) => l.w));
        if (labuan && views && labuan.point.x - east - widest < 30) {
          const top = views.y + views.height + 7;
          eastTop = Math.max(eastTop, top + labuan.h + 7);
          stack([labuan], top, (l) => l.point.x + 5 - l.w);
        }
        const eastEnd = stack(eastward, eastTop, () => east);
        // Their anchors sit one above the other, so the leaders part to either side.
        const below = Math.max(south + 15, westEnd, eastEnd);
        stack(sized(["putrajaya"]), below, (l) => l.point.x - 10 - l.w);
        // The left edge of the map can push Putrajaya to the right, so Kuala Lumpur starts after it.
        const putrajaya = columns.get("putrajaya");
        const after = putrajaya ? putrajaya.x + putrajaya.width + 10 : 0;
        stack(sized(["kuala-lumpur"]), below, (l) => Math.max(l.point.x + 14, after));
        // A phone zoomed to the peninsula has no room beside it, but there the states can carry their
        // own names. The two smallest share the strait below them.
        if (east + widest > width - MARGIN) {
          columns.clear();
          for (const melaka of sized(["melaka"])) {
            const floor = Math.min(
              height - 28,
              ...controls.filter(({ y }) => y > melaka.point.y).map(({ y }) => y - 7),
            );
            const strait = Math.min(melaka.point.y + 26, floor - melaka.h);
            stack([melaka], strait, (l) => l.point.x - l.w / 2);
            stack(
              sized(["negeri-sembilan"]),
              strait,
              (l) => melaka.point.x - melaka.w / 2 - 8 - l.w,
            );
          }
        }
      }
      function arrange(first: string[] = []) {
        const spots = new Map<string, Spot>();
        const occupied = [...controls];
        const free = (box: Box) =>
          box.x >= MARGIN &&
          box.x + box.width <= width - MARGIN &&
          box.y >= 8 &&
          box.y + box.height <= height - 28 &&
          !occupied.some((other) => intersects(box, other)) &&
          !markers.some((marker) => intersects(box, marker)) &&
          ![...spots.values()].some(
            (other) => other.leader && onLine(box, other.point, leaderEnd(other.point, other.box)),
          );
        // Territories first, worst reading leading, then labels that fit inside their region,
        // then the smallest regions, which have the fewest places to go.
        const order = [...labels].sort(
          (a, b) =>
            Number(first.includes(b.region.id)) - Number(first.includes(a.region.id)) ||
            Number(columns.has(b.region.id) && b.federal) -
              Number(columns.has(a.region.id) && a.federal) ||
            Number(columns.has(b.region.id)) - Number(columns.has(a.region.id)) ||
            Number(b.federal) - Number(a.federal) ||
            (a.federal ? b.value - a.value : 0) ||
            Number(fitsInside(b)) - Number(fitsInside(a)) ||
            a.span - b.span,
        );
        for (const label of order) {
          const { region, point, w, h, federal, inView } = label;
          const at = (dx: number, dy: number): Box => ({
            x: point.x + dx,
            y: point.y + dy,
            width: w,
            height: h,
          });
          const crosses = (box: Box) =>
            [...spots.values()].some(
              (other) =>
                other.leader &&
                linesCross(
                  point,
                  leaderEnd(point, box),
                  other.point,
                  leaderEnd(other.point, other.box),
                ),
            );
          let mayCross = false;
          const crossings = (box: Box) =>
            free(box) && (mayCross || !crosses(box))
              ? regionsCrossed(region.id, point, box, occupied)
              : Infinity;
          /** The shortest leader that stays off other regions, or else one that crosses a single one. */
          const nearest = (candidates: Box[], allowed: string[], reach: number) => {
            const ordered = candidates
              .map((candidate) => {
                const end = leaderEnd(point, candidate);
                return { candidate, length: Math.hypot(end.x - point.x, end.y - point.y) };
              })
              .filter(({ length }) => length >= 12 && length <= reach)
              .sort((a, b) => a.length - b.length);
            let second: Box | undefined;
            for (const { candidate } of ordered) {
              const crossed = crossings(candidate);
              if (crossed > (second ? 0 : 1) || !onlyOver(candidate, allowed)) continue;
              if (crossed === 0) return candidate;
              second = candidate;
            }
            return second;
          };
          const search = (allowed: string[]) => {
            const steps = federal ? 8 : 4;
            const shifts = Array.from({ length: steps * 2 + 1 }, (_, i) => ((i - steps) * h) / 2);
            const candidates: Box[] = [];
            for (let distance = 18; distance <= (federal ? 210 : 90); distance += 12)
              for (const shift of shifts)
                candidates.push(at(-w - distance, shift - h / 2), at(distance, shift - h / 2));
            // On the narrowest phones a wide label fits only hard against the left edge.
            if (point.x - w - 18 < MARGIN)
              for (const shift of shifts) candidates.push(at(MARGIN - point.x, shift - h / 2));
            // Putrajaya lies south of Kuala Lumpur and leaves the coast beside it to the other two.
            const south = candidates.filter((box) => box.y > point.y);
            return (
              (region.id === "putrajaya" && nearest(south, allowed, Infinity)) ||
              nearest(candidates, allowed, Infinity)
            );
          };
          // Small maps leave little sea beside the land, so try every spot around.
          const searchWide = () => {
            const candidates: Box[] = [];
            for (let dx = -w - 110; dx <= 110; dx += 12)
              for (let row = -9; row <= 9; row++) candidates.push(at(dx, (row * h) / 2 - h / 2));
            return nearest(candidates, [], 110);
          };
          let box: Box | undefined;
          let leader = true;
          const column = columns.get(region.id);
          if (column) {
            box = inView && crossings(column) <= 2 && onlyOver(column, []) ? column : undefined;
          } else if (federal) {
            const offsets =
              region.id === "putrajaya"
                ? [
                    [50, 0],
                    [50, -45],
                    [50, 45],
                  ]
                : [
                    [-w - 35, region.id === "labuan" ? -55 : -65],
                    [-w - 35, -95],
                  ];
            box = offsets
              .map(([dx, dy]) => at(dx, dy))
              .find((candidate) => crossings(candidate) <= 1 && onlyOver(candidate, [region.id]));
          } else if (fitsInside(label)) {
            // On a region page the name moves up or down rather than cover a station.
            box = (regionId ? [0, -48, 48, -80, 80] : [0])
              .map((shift) => at(-w / 2, shift - h / 2))
              .find(free);
            // Off centre is fine as long as the name stays on its own region.
            if (!box && !regionId)
              box = [0, -1, 1, -2, 2]
                .flatMap((row) =>
                  [0, 0.15, -0.15, 0.4, -0.4].map((shift) =>
                    at((shift - 0.5) * w, (row - 0.5) * h),
                  ),
                )
                .find(
                  (spot) =>
                    regionAt(spot.x + w / 2, spot.y + h / 2) === region.id &&
                    free(spot) &&
                    onlyOver(spot, [region.id]),
                );
            leader = !box;
          }
          // A label with no room on its own region goes out to sea with a leader line.
          // Over a neighbouring region it would name the wrong place.
          if (inView && !box) box = search([]);
          // Zoomed in, the sea can be out of reach: an enclave may then use its own surroundings.
          if (inView && !box && federal) box = search([region.id, enclosing(region.id)]);
          if (inView && !box && !regionId) box = searchWide();
          // The two enclaves nearly touch: crossed leaders are better than a missing reading.
          if (inView && !box && federal) {
            mayCross = true;
            box = search([region.id, enclosing(region.id)]);
          }
          if (!box) continue;
          occupied.push(box);
          spots.set(region.id, { point, box, leader });
        }
        return { spots, occupied };
      }
      // Hovering must not shuffle the other labels, so the active one leads only if it was left out.
      let result = arrange();
      let lead: string[] = [];
      if (!regionId) {
        // Every name in view should show, so one that was left out gets first pick.
        const missing = ({ spots }: typeof result) =>
          labels.flatMap(({ region, inView }) =>
            !inView || spots.has(region.id) ? [] : region.id,
          );
        let first: string[] = [];
        let left = missing(result);
        for (let attempt = 0; attempt < 3 && missing(result).length; attempt++) {
          const added = left.filter((id) => !first.includes(id));
          if (!added.length) break;
          first = [...first, ...added];
          const next = arrange(first);
          left = missing(next);
          if (left.length < missing(result).length) {
            result = next;
            lead = first;
          }
        }
      }
      const hovered = labels.find(({ region }) => region.id === activeId);
      if (hovered?.inView && !result.spots.has(hovered.region.id))
        result = arrange([hovered.region.id, ...lead]);
      const { spots, occupied } = result;
      for (const { id } of REGIONS) {
        const el = root.current.querySelector<HTMLElement>(`[data-label-id="${id}"]`);
        const line = root.current.querySelector<SVGLineElement>(`[data-leader-id="${id}"]`);
        const spot = spots.get(id);
        if (el) {
          el.style.visibility = spot ? "visible" : "hidden";
          if (spot) el.style.transform = `translate(${spot.box.x}px, ${spot.box.y}px)`;
        }
        if (!line) continue;
        line.style.visibility = spot?.leader ? "visible" : "hidden";
        if (!spot) continue;
        const end = leaderEnd(spot.point, spot.box);
        line.setAttribute("x1", String(spot.point.x));
        line.setAttribute("y1", String(spot.point.y));
        line.setAttribute("x2", String(end.x));
        line.setAttribute("y2", String(end.y));
      }
      // The preview opens on whichever side covers less of the region it describes.
      const stage = container.closest<HTMLElement>(".map-stage");
      const active = land.bounds.get(activeId);
      if (stage && active) {
        const west = map.project([active[0], active[1]]).x;
        const east = map.project([active[2], active[1]]).x;
        const covered = (from: number) =>
          Math.max(0, Math.min(east, from + PREVIEW.width) - Math.max(west, from));
        const left = covered(PREVIEW.left);
        const right = covered(width - PREVIEW.right - PREVIEW.width);
        const westOfCentre = (west + east) / 2 < width / 2;
        stage.dataset.previewSide =
          right < left || (right === left && westOfCentre) ? "right" : "left";
      }
      const taken = [...occupied, ...boxesOf(".map-shell", ".map-attribution")];
      container.querySelectorAll<HTMLElement>(".sea-label,.geographic-label").forEach((label) => {
        const box = boxOf(label);
        label.style.visibility = taken.some((other) => intersects(box, other))
          ? "hidden"
          : "visible";
      });
    }
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(place);
    };
    place();
    // Station markers mount after this effect, so place once more when they are there.
    schedule();
    map.on("move", schedule);
    map.on("resize", schedule);
    return () => {
      cancelAnimationFrame(frame);
      map.off("move", schedule);
      map.off("resize", schedule);
    };
  }, [map, isLoaded, activeId, regionId, summaries, showValues, land, lang]);
  const { unit } = indexDefinition(indexScale);
  return (
    <div ref={root} className="map-label-layer" role="group" aria-label={t("mapLabels")}>
      <svg className="territory-leaders" aria-hidden="true">
        <defs>
          <marker id="leader-anchor" markerWidth="5" markerHeight="5" refX="2.5" refY="2.5">
            <circle cx="2.5" cy="2.5" r="2" />
          </marker>
        </defs>
        {REGIONS.map((r) => (
          <line key={r.id} data-leader-id={r.id} markerStart="url(#leader-anchor)" />
        ))}
      </svg>
      {REGIONS.filter((r) => !regionId || r.id === regionId).map((r) => {
        const federal = r.kind === "federal_territory";
        const name = lang === "bm" ? r.nameBm : r.name;
        const value = summaries.find((s) => s.regionId === r.id)?.value ?? null;
        const category = showValues ? categoryFor(value, indexScale) : null;
        return (
          <button
            key={r.id}
            data-label-id={r.id}
            className={`${federal ? "territory-callout" : "map-region-label"} map-label-${r.id} ${r.id === activeId ? "label-selected" : ""}`}
            onMouseEnter={() => onHover?.(r.id)}
            onMouseLeave={() => onHover?.(null)}
            onFocus={() => onHover?.(r.id)}
            onBlur={() => onHover?.(null)}
            onClick={() => onSelect?.(r.id)}
            aria-label={
              category
                ? `${name}, ${value} ${unit}, ${lang === "bm" ? category.labelBm : category.label}`
                : showValues
                  ? `${name}, ${t("noData")}`
                  : name
            }
            tabIndex={-1}
          >
            {federal && (
              <span
                className="anchor-point"
                style={{ background: category?.color ?? "#A4B7B7" }}
                aria-hidden="true"
              />
            )}
            {name}
            {showValues && (
              <small
                className={value === null ? "no-data" : undefined}
                style={{ color: category?.color }}
              >
                {value ?? t("noData")}
              </small>
            )}
          </button>
        );
      })}
    </div>
  );
}
