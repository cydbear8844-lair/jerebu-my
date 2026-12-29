"use client";

import type { ReactNode } from "react";
import { usePreferences } from "./preferences";

/** A link that opens a new tab, and says so to a screen reader. */
export function OutLink({ href, children }: { href: string; children: ReactNode }) {
  const { t } = usePreferences();
  return (
    <a href={href} target="_blank" rel="noreferrer">
      {children}
      <span className="sr-only"> {t("newTab")}</span>
    </a>
  );
}
