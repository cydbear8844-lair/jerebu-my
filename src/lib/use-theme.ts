import { useEffect, useSyncExternalStore } from "react";
import { subscribe } from "@/components/preferences";
import type { Theme } from "./levels";
import { THEME_KEY } from "./storage-keys";
import { visitStore } from "./visit-store";

export type ThemeChoice = "auto" | "light" | "dark";

const DARK_QUERY = "(prefers-color-scheme: dark)";
const themeStore = visitStore(THEME_KEY);
const noSubscription = () => () => {};

function parseChoice(raw: string): ThemeChoice {
  return raw === "light" || raw === "dark" ? raw : "auto";
}

function deviceQuery() {
  return typeof window.matchMedia === "function" ? window.matchMedia(DARK_QUERY) : null;
}

function subscribeDevice(callback: () => void) {
  const query = deviceQuery();
  query?.addEventListener("change", callback);
  return () => query?.removeEventListener("change", callback);
}

/**
 * The visitor's theme choice and the theme it gives. The server and the first client
 * render give Auto on a light device, so hydration matches; the script that runs before
 * paint has already set the right data-theme, which stays until the real choice is known.
 */
export function useTheme(): {
  choice: ThemeChoice;
  theme: Theme;
  setChoice(choice: ThemeChoice): void;
} {
  const ready = useSyncExternalStore(
    noSubscription,
    () => true,
    () => false,
  );
  const choice = parseChoice(
    useSyncExternalStore(
      subscribe,
      () => themeStore.read(""),
      () => "",
    ),
  );
  const deviceDark = useSyncExternalStore(
    subscribeDevice,
    () => deviceQuery()?.matches ?? false,
    () => false,
  );
  const theme: Theme = choice === "auto" ? (deviceDark ? "dark" : "light") : choice;

  useEffect(() => {
    if (!ready) return;
    const root = document.documentElement;
    if (root.dataset.theme !== theme) root.dataset.theme = theme;
    root.style.colorScheme = theme;
  }, [ready, theme]);

  return { choice, theme, setChoice: (next) => themeStore.write(next) };
}
