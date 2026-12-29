"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { useEffect, type MouseEvent } from "react";
import { usePreferences } from "@/components/preferences";
import { usePageTitle } from "@/lib/page-title";
import { NavLinks } from "./nav-links";
import { ThemeButton } from "./theme-button";
import "./shell.css";

const LANGUAGES = [
  { lang: "en", label: "EN" },
  { lang: "bm", label: "BM" },
] as const;

/**
 * Does what the skip link does without scripts, but leaves the address alone: its hash can name the
 * region that is open on the map.
 */
function skipToMain(event: MouseEvent) {
  // The browser has its own use for these, such as a new tab.
  if (event.ctrlKey || event.metaKey || event.shiftKey || event.altKey) return;
  const main = document.getElementById("main");
  if (!main) return;
  event.preventDefault();
  main.tabIndex = -1;
  // Otherwise every later press on the page would give it the focus.
  main.addEventListener("blur", () => main.removeAttribute("tabindex"), { once: true });
  main.focus({ preventScroll: true });
  main.scrollIntoView();
}

export function TopBar() {
  const { lang, t, setLanguage } = usePreferences();
  useEffect(() => {
    document.documentElement.lang = lang === "bm" ? "ms" : "en";
  }, [lang]);
  usePageTitle(usePathname(), lang);
  return (
    <>
      <a href="#main" className="shell-skip" onClick={skipToMain}>
        {t("skip")}
      </a>
      <header className="shell-top-bar">
        <Link href="/" prefetch={false} className="shell-name" aria-label={t("homeLink")}>
          JEREBU / MY
        </Link>
        <NavLinks className="shell-top-nav" />
        <div className="shell-tools">
          <div className="shell-language" role="group" aria-label="Language / Bahasa">
            {LANGUAGES.map((option) => (
              <button
                key={option.lang}
                type="button"
                aria-pressed={lang === option.lang}
                onClick={() => setLanguage(option.lang)}
              >
                {option.label}
              </button>
            ))}
          </div>
          <ThemeButton />
        </div>
      </header>
    </>
  );
}
