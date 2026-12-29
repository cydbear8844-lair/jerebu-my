import "server-only";
import type { Snapshot } from "../lib/types";

/** Anything but an exact "demo" or "live" counts as not configured, so a typo never shows demo data. */
export function dataMode(value = process.env.DATA_MODE): Snapshot["mode"] {
  return value === "demo" || value === "live" ? value : "unconfigured";
}
