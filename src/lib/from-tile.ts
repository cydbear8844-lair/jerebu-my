import { isReduced } from "./use-motion";

let leaving = false;

/**
 * The visitor pressed the tile with the map on Home. Its drawing grows only where it can move, also
 * when the visitor paused what moves by itself: this answers a press.
 */
export function leaveFromTile() {
  leaving = "startViewTransition" in document && !isReduced();
}

/** Whether the page that is being drawn is where that press leads. */
export const cameFromTile = () => leaving;

/** Home has given way to another page, which may not be the map after all. */
export function leftHome() {
  leaving = false;
}
