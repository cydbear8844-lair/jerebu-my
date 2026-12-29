import "server-only";
import type { Snapshot } from "../lib/types";

/**
 * Whether the map shows the wind to a visitor who has not chosen a layer. With live readings each
 * visit then costs requests to Open-Meteo, so it needs an exact "on".
 */
export function windStartsOn(mode: Snapshot["mode"], setting = process.env.WIND_START): boolean {
  return mode === "demo" || (mode === "live" && setting === "on");
}
