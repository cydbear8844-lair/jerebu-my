"use client";

import { useEffect, useMemo, useRef, type CSSProperties, type ReactNode } from "react";
import type { FeatureCollection, Geometry } from "geojson";
import { indexDefinition } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import { landRows } from "@/lib/land-rows";
import { levelFor, levelWord } from "@/lib/levels";
import { nationalPadding, PENINSULA } from "@/lib/map-panel";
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

// Below this many pixels per degree the peninsula is too small to carry its own names. They line
// up at sea instead, north to south, so that the leaders fan out without crossing.
const COMPACT_SCALE = 42;
// A name can be pressed on about this height, or up to halfway to the next name.
const PRESS_HEIGHT = 33;
const MARGIN = 10;
const WEST_COLUMN = ["perlis", "kedah", "pulau-pinang", "perak", "selangor"];
const COAST_COLUMN = ["selangor", "kuala-lumpur", "putrajaya", "negeri-sembilan", "melaka"];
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

/** After this a press no longer holds the names. */
const LONGEST_PRESS_MS = 1000;

/** How far a press above or below a name still belongs to it, and not to something beside it. */
function pressReach(name: Box, names: Box[], tools: Box[], map: { y: number; height: number }) {
  // The browser widens an area to whole screen pixels, so two of them have to meet on one, or the
  // later name takes a strip from the earlier.
  const onPixel = (y: number) =>
    Math.round((y + map.y) * devicePixelRatio - 0.01) / devicePixelRatio - map.y;
  const free = (above: boolean) => {
    const distances = (other: Box) => [
      Math.max(0, other.x - name.x - name.width, name.x - other.x - other.width),
      above ? name.y - other.y - other.height : other.y - name.y - name.height,
    ];
    const ahead = (other: Box) =>
      above ? other.y < name.y : other.y + other.height > name.y + name.height;
    const nearName = Math.min(
      ...names.filter(ahead).map((other) => {
        const [across, gap] = distances(other);
        // Up to where the other name is just as near.
        return across >= gap ? across : (across ** 2 + gap ** 2) / (2 * gap);
      }),
    );
    const nearTool = Math.min(
      above ? name.y : map.height - name.y - name.height,
      ...tools.filter(ahead).flatMap((tool) => {
        const [across, gap] = distances(tool);
        return across > 0 ? [] : gap;
      }),
    );
    if (nearName >= nearTool) return Math.max(0, nearTool);
    const bottom = name.y + name.height;
    return Math.max(
      0,
      above ? name.y - onPixel(name.y - nearName) : onPixel(bottom + nearName) - bottom,
    );
  };
  const above = free(true);
  const below = free(false);
  const wanted = Math.max(0, PRESS_HEIGHT - name.height);
  // Half on each side, and what one side has no room for goes to the other.
  const down = Math.min(below, wanted - Math.min(above, wanted / 2));
  return { above: Math.min(above, wanted - down), below: down };
}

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
  hiddenIds,
  card,
  marked,
  arriving,
  delays,
}: {
  activeId: string;
  regionId?: string;
  summaries: RegionSummary[];
  geography: FeatureCollection<Geometry, { regionId: string }>;
  indexScale?: string;
  onHover?: (id: string | null) => void;
  onSelect?: (id: string, byKeyboard: boolean) => void;
  showValues?: boolean;
  /** Regions whose names do not show now. They keep their places, so that no other name moves. */
  hiddenIds?: Set<string>;
  /** Lies over the name of the active region, and takes no part in placing the names. */
  card?: ReactNode;
  /** The visitor's region, which the opening of the map has ended at. */
  marked?: { regionId: string; guess: boolean };
  /** While the map opens: the names are still to come, or come with their regions. */
  arriving?: "waiting" | "coming";
  delays?: Record<string, number>;
}) {
  const { map, isLoaded } = useMap();
  const { lang, t } = usePreferences();
  const root = useRef<HTMLDivElement>(null);
  const markedId = marked?.regionId;
  const land = useMemo(
    () => ({
      bounds: new Map(
        geography.features.map((f) => [f.properties.regionId, geometryBounds(f.geometry)]),
      ),
      at: landRows(geography),
    }),
    [geography],
  );
  // The names and the card lie over the map, which would not notice a wheel or a drag on them.
  useEffect(() => {
    const layer = root.current;
    if (!map || !layer) return;
    const pass = (event: MouseEvent) => {
      const Kind = event instanceof WheelEvent ? WheelEvent : MouseEvent;
      event.stopPropagation();
      if (!map.getCanvasContainer().dispatchEvent(new Kind(event.type, event)))
        event.preventDefault();
    };
    const kinds = ["wheel", "mousedown", "mouseup"] as const;
    for (const kind of kinds) layer.addEventListener(kind, pass, { passive: false });
    return () => {
      for (const kind of kinds) layer.removeEventListener(kind, pass);
    };
  }, [map]);
  const pressed = useRef(false);
  const placeAgain = useRef(() => {});
  // The browser gives a click only to what was pressed and let go. A name that moves away from
  // below the finger in between, on a map that moves or has just stopped, would lose it.
  useEffect(() => {
    if (!map || !isLoaded) return;
    const container = map.getContainer();
    const area = container.closest<HTMLElement>(".map-stage") ?? container;
    let timer = 0;
    const release = () => {
      window.clearTimeout(timer);
      if (!pressed.current) return;
      pressed.current = false;
      placeAgain.current();
    };
    const press = () => {
      window.clearTimeout(timer);
      pressed.current = true;
      timer = window.setTimeout(release, LONGEST_PRESS_MS);
    };
    const dragged = (event: { originalEvent?: Event }) => event.originalEvent && release();
    area.addEventListener("pointerdown", press, true);
    window.addEventListener("click", release, true);
    map.on("movestart", dragged);
    return () => {
      release();
      area.removeEventListener("pointerdown", press, true);
      window.removeEventListener("click", release, true);
      map.off("movestart", dragged);
    };
  }, [map, isLoaded]);
  useEffect(() => {
    if (!map || !isLoaded || !root.current) return;
    let frame = 0;
    type Spot = { point: Point; box: Box; leader: boolean };
    /** The names that have a place now, each with the middle of its region. */
    let shown: { el: HTMLElement; line: SVGLineElement; centre: [number, number]; spot: Spot }[] =
      [];
    /** The names that had to go first for all of them to find a place. */
    let lead: string[] = [];
    let nextSearch = 0;
    let peninsulaZoom: number | undefined;
    /** Kept until the map changes size, because the names are placed again during a move. */
    function zoomOfPeninsula(container: HTMLElement) {
      peninsulaZoom ??=
        map!.cameraForBounds(PENINSULA, {
          padding: nationalPadding(container),
          absolutePadding: true,
        })?.zoom ?? 0;
      return peninsulaZoom;
    }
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
    /**
     * The card grows from a corner of the plate and slides along the edge of the map if it has to.
     * It takes the corner where it hides the least: nothing of the tools, then little land, and of
     * its own region as little as it can.
     */
    function openCard(plate: Box | undefined, tools: Box[]) {
      const card = root.current!.querySelector<HTMLElement>(".peek-card");
      if (!card?.offsetWidth || !plate) return;
      const { clientWidth, clientHeight } = map!.getContainer();
      const { offsetWidth: width, offsetHeight: height } = card;
      // The plate has a rim, which goes under the card too.
      const [left, top] = [plate.x - 5, plate.y - 5];
      const [right, bottom] = [plate.x + plate.width + 5, plate.y + plate.height + 5];
      const within = (at: number, room: number) => Math.max(4, Math.min(at, room - 4));
      const places = [left, right - width].flatMap((x) =>
        [top, bottom - height].map((y) => {
          const box = {
            x: within(x, clientWidth - width),
            y: within(y, clientHeight - height),
            width,
            height,
          };
          let cost = tools.filter((tool) => intersects(box, tool)).length * 1000;
          for (let dx = 8; dx < width; dx += 16)
            for (let dy = 8; dy < height; dy += 16) {
              const region = regionAt(box.x + dx, box.y + dy);
              cost += region === activeId ? 3 : region ? 1 : 0;
            }
          return { box, cost };
        }),
      );
      const { box } = places.reduce((best, item) => (item.cost < best.cost ? item : best));
      // Counted from inside the border of the plate.
      card.style.left = `${box.x - plate.x - 1}px`;
      card.style.top = `${box.y - plate.y - 1}px`;
    }
    /** Puts a name and its line where the region is now. The two stay as far apart as they were. */
    function put({ el, line, spot }: (typeof shown)[number], point: Point) {
      const [dx, dy] = [point.x - spot.point.x, point.y - spot.point.y];
      const end = leaderEnd(spot.point, spot.box);
      el.style.transform = `translate(${spot.box.x + dx}px, ${spot.box.y + dy}px)`;
      line.setAttribute("x1", String(point.x));
      line.setAttribute("y1", String(point.y));
      line.setAttribute("x2", String(end.x + dx));
      line.setAttribute("y2", String(end.y + dy));
    }
    /**
     * On each frame of a move the names go along with their regions. New places take a slow phone
     * longer than a frame, so they get a sixth of the time, without the search that makes room for
     * every name. That one waits until the map stands still.
     */
    function follow() {
      if (!map || !root.current || pressed.current) return;
      if (performance.now() >= nextSearch) place(true);
      else shown.forEach((name) => put(name, map.project(name.centre)));
    }
    function place(moving = false) {
      if (!map || !root.current || pressed.current) return;
      const start = performance.now();
      const container = map.getContainer();
      const width = container.clientWidth;
      const height = container.clientHeight;
      const compact =
        !regionId && map.project([101, 4]).x - map.project([100, 4]).x < COMPACT_SCALE;
      // A phone has room for the states' values once the map is closer than the peninsula view would
      // be on it.
      const middle = map.project([102.1, 4]);
      const inPeninsula =
        !regionId && middle.x > 0 && middle.x < width && middle.y > 0 && middle.y < height;
      const names = inPeninsula && width <= 480 && map.getZoom() < zoomOfPeninsula(container) + 0.5;
      // These change the size of the names, so they come before anything is measured.
      root.current.dataset.compact = String(compact);
      root.current.dataset.names = String(names);
      root.current.dataset.part = String(!regionId && map.project([109.5, 1.5]).x > width);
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
      const controls = boxesOf(".map-stage", ".map-controls,.map-views,.map-tools,.map-panel");
      const markers = boxesOf(".map-stage", ".station-marker,.near-me-station");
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
        // A phone zoomed to the peninsula has no room beside it, but there most states can carry their
        // own names. The five that share the west coast line up along it, north to south.
        if (east + widest > width - MARGIN) {
          columns.clear();
          const coast = sized(COAST_COLUMN);
          const floor = Math.min(
            height - 28,
            ...controls.filter(({ y }) => y > south).map(({ y }) => y - 7),
          );
          const middle = map.project([101, land.bounds.get("putrajaya")![1]]).y;
          let y = Math.min(floor - tall(coast), middle - tall(coast) / 2);
          for (const label of coast) {
            let shore = label.point.x;
            for (const level of [y, y + label.h / 2, y + label.h])
              for (let x = 0; x < shore; x += 4) if (regionAt(x, level)) shore = x;
            y = stack([label], y, () => shore - 10 - label.w);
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
        const turn = (id: string) => (first.includes(id) ? first.indexOf(id) : first.length);
        // Territories first, worst reading leading, then labels that fit inside their region,
        // then the smallest regions, which have the fewest places to go.
        const order = [...labels].sort(
          (a, b) =>
            turn(a.region.id) - turn(b.region.id) ||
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
      if (!moving) lead = [];
      let result = arrange(lead);
      if (!moving && !regionId) {
        // Every name in view should show, so those left out go to the front and all are placed again.
        // One that gets its place can push out another, so a small peninsula can need many turns.
        const missing = ({ spots }: typeof result) =>
          labels.flatMap(({ region, inView }) =>
            !inView || spots.has(region.id) ? [] : region.id,
          );
        const tried = new Set<string>();
        let first = missing(result);
        for (let turns = compact ? 24 : 6; turns && missing(result).length; turns--) {
          if (tried.has(first.join())) break;
          tried.add(first.join());
          const next = arrange(first);
          const left = missing(next);
          if (left.length < missing(result).length) {
            result = next;
            lead = first;
          }
          first = [...left, ...first.filter((id) => !left.includes(id))];
        }
      }
      const hovered = labels.find(({ region }) => region.id === activeId);
      if (hovered?.inView && !result.spots.has(hovered.region.id))
        result = arrange([hovered.region.id, ...lead]);
      const { spots, occupied } = result;
      const credit = boxesOf(".map-shell", ".map-credit");
      openCard(spots.get(activeId)?.box, [...controls, ...credit]);
      const tools = [...controls, ...markers, ...credit];
      const elements = new Map(
        [...root.current.querySelectorAll<HTMLElement>("[data-label-id]")].map((element) => [
          element.dataset.labelId!,
          element,
        ]),
      );
      // Their exact sizes, because the ones above are rounded and the areas meet halfway.
      const plates = new Map(
        [...spots].map(([id, { box }]) => {
          const { width: w, height: h } = elements.get(id)!.getBoundingClientRect();
          return [id, { ...box, width: w, height: h }];
        }),
      );
      shown = [];
      for (const { id, center } of REGIONS) {
        const el = elements.get(id);
        const line = root.current.querySelector<SVGLineElement>(`[data-leader-id="${id}"]`);
        const spot = spots.get(id);
        if (el) {
          el.style.visibility = spot ? "visible" : "hidden";
          if (spot) {
            const { above, below } = pressReach(plates.get(id)!, [...plates.values()], tools, {
              y: containerRect.y,
              height,
            });
            el.style.setProperty("--above", `${above}px`);
            el.style.setProperty("--below", `${below}px`);
          }
        }
        if (!line) continue;
        line.style.visibility = spot?.leader ? "visible" : "hidden";
        if (!el || !spot) continue;
        const name = { el, line, centre: center, spot };
        shown.push(name);
        put(name, spot.point);
      }
      const taken = [...occupied, ...credit];
      container.querySelectorAll<HTMLElement>(".sea-label,.geographic-label").forEach((label) => {
        const box = boxOf(label);
        // The name of the island has no sea to spare beside a small map.
        const crowded = compact && label.classList.contains("geographic-label");
        label.style.visibility =
          crowded || taken.some((other) => intersects(box, other)) ? "hidden" : "visible";
      });
      const end = performance.now();
      nextSearch = end + (end - start) * 5;
    }
    const schedule = () => {
      cancelAnimationFrame(frame);
      frame = requestAnimationFrame(() => place());
    };
    placeAgain.current = schedule;
    place();
    // The page can have its new size before the map does, so the map says when to forget the zoom.
    const resize = () => {
      peninsulaZoom = undefined;
      schedule();
    };
    // Station markers mount after this effect, so place once more when they are there.
    schedule();
    // At once, in the frame that the map draws. One frame later the next move would put it off again,
    // until the map stands still. After that the station marks have their new places too.
    map.on("move", follow);
    map.on("moveend", schedule);
    map.on("resize", resize);
    // The size of a name is known only once its font has arrived. Safari does not always send the
    // event, but it keeps the promise.
    document.fonts?.addEventListener("loadingdone", schedule);
    let active = true;
    void document.fonts?.ready.then(() => active && schedule());
    // The tools on the map change size with the language, near me and the wind.
    const resized = new ResizeObserver(schedule);
    // A panel comes and goes beside the map, and slides in.
    const panels = new MutationObserver(schedule);
    const stage = map.getContainer().closest(".map-stage");
    if (stage) {
      panels.observe(stage, { childList: true });
      stage.addEventListener("animationend", schedule);
      stage.querySelectorAll(".map-tools").forEach((tools) => resized.observe(tools));
    }
    return () => {
      active = false;
      placeAgain.current = () => {};
      resized.disconnect();
      panels.disconnect();
      stage?.removeEventListener("animationend", schedule);
      cancelAnimationFrame(frame);
      map.off("move", follow);
      map.off("moveend", schedule);
      map.off("resize", resize);
      document.fonts?.removeEventListener("loadingdone", schedule);
    };
  }, [map, isLoaded, activeId, markedId, regionId, summaries, showValues, land, lang]);
  const { unit } = indexDefinition(indexScale);
  const delay = (id: string) =>
    arriving && ({ "--delay": `${delays?.[id] ?? 0}ms` } as CSSProperties);
  return (
    <div
      ref={root}
      className="map-label-layer"
      role="group"
      aria-label={t("mapLabels")}
      data-arriving={arriving}
    >
      <svg className="territory-leaders" aria-hidden="true">
        {REGIONS.map((r) => (
          <line
            key={r.id}
            data-testid="map-leader"
            data-leader-id={r.id}
            data-faded={hiddenIds?.has(r.id) || undefined}
            style={delay(r.id)}
          />
        ))}
      </svg>
      {REGIONS.filter((r) => !regionId || r.id === regionId).map((r) => {
        const federal = r.kind === "federal_territory";
        const name = lang === "bm" ? r.nameBm : r.name;
        const guessed = r.id === markedId && marked?.guess;
        const spoken = guessed ? fill(t("nearGuess"), { place: name }) : name;
        const value = summaries.find((s) => s.regionId === r.id)?.value ?? null;
        const level = levelFor(value, indexScale);
        const word = levelWord(level, indexScale, lang);
        return (
          <button
            key={r.id}
            data-label-id={r.id}
            data-faded={hiddenIds?.has(r.id) || undefined}
            data-marked={r.id === markedId || undefined}
            className={`${federal ? "territory-callout" : "map-region-label"} ${r.id === activeId ? "label-selected" : ""}`}
            // A name that opens nothing lets the press through to the map, which shows the wind there.
            style={{ ...delay(r.id), pointerEvents: onSelect ? undefined : "none" }}
            onMouseEnter={() => onHover?.(r.id)}
            onMouseLeave={() => onHover?.(null)}
            onFocus={() => onHover?.(r.id)}
            onBlur={() => onHover?.(null)}
            onClick={(event) => onSelect?.(r.id, event.detail === 0)}
            aria-label={
              !showValues
                ? spoken
                : value === null
                  ? `${spoken}, ${word}`
                  : `${spoken}, ${value} ${unit}, ${word}`
            }
            tabIndex={-1}
          >
            {guessed && (
              <span className="label-guess">{fill(t("nearGuess"), { place: "" }).trim()}</span>
            )}
            {federal && showValues && (
              <span className="anchor-point" data-level={level} aria-hidden="true" />
            )}
            {name}
            {showValues && (
              <small className={value === null ? "no-data" : undefined}>{value ?? word}</small>
            )}
            {r.id === activeId && card}
          </button>
        );
      })}
    </div>
  );
}
