import type { PaddingOptions } from "maplibre-gl";

export type MapPanelKind = "list" | "region" | "near-me";

/** Which sides of the map an open panel takes: beside a wide map, or over the bottom of a narrow one. */
export function panelRoom(container: HTMLElement, panel: HTMLElement | null) {
  // Its size and not its place on screen, because it may still be sliding in.
  const { offsetWidth: width = 0, offsetHeight: height = 0 } = panel ?? {};
  return width < container.clientWidth * 0.7
    ? { right: width, bottom: 0 }
    : { right: 0, bottom: height };
}

export const openPanel = () => document.querySelector<HTMLElement>("[data-map-panel]");

/** How much of the bottom of the map lies under the edge of the screen or under the bottom bar. */
export function hiddenBelow(container: HTMLElement) {
  // It has no size on a wide screen, which has its links at the top.
  const bar = document.querySelector(".shell-bottom-bar")?.getBoundingClientRect();
  const bottom = bar?.height ? bar.top : window.innerHeight;
  return Math.max(0, container.getBoundingClientRect().bottom - bottom);
}

/** What the button for Peninsular Malaysia brings into view: the south-west and north-east corners. */
export const PENINSULA: [[number, number], [number, number]] = [
  [99.55, 1.18],
  [104.7, 6.8],
];

/** The room to leave around the whole country, or a part of it. */
export function nationalPadding(container: HTMLElement): PaddingOptions {
  // Clears the view buttons above, the tools below and the zoom buttons at the bottom right.
  // The wider left margin is sea room for the west-coast labels, the deep top one on phones for
  // the east-coast column and Labuan.
  const { right } = panelRoom(container, openPanel());
  return container.clientWidth < 768
    ? { top: 106, bottom: 140, left: 90, right: 14 }
    : {
        top: 72,
        bottom: 88,
        left: Math.round(Math.max(90, Math.min(150, container.clientWidth * 0.12))),
        right: right + 84,
      };
}
