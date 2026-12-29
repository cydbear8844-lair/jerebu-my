"use client";

import { useId } from "react";
import { usePreferences } from "@/components/preferences";
import type { Attribution } from "@/lib/types";
import "./sky.css";

export function DataAttribution({ sources }: { sources: Attribution[] | undefined }) {
  const { t } = usePreferences();
  const id = useId();
  if (!sources?.length) return null;
  return (
    <div className="reading-credit">
      <span id={id}>{t("dataAttribution")}</span>
      {/* Safari drops the list role from a list without bullets unless it is stated. */}
      <ul role="list" aria-labelledby={id}>
        {sources.map(({ name, url }) => (
          <li key={`${url}-${name}`}>
            {url ? (
              <a href={url} target="_blank" rel="noreferrer">
                {name}
              </a>
            ) : (
              name
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
