"use client";

import { X } from "lucide-react";
import Link from "next/link";
import { useId, useLayoutEffect, useRef, type ReactNode, type RefObject } from "react";
import { usePreferences } from "@/components/preferences";
import { LevelFace } from "@/components/sky/level-face";
import { ReadingOrigin } from "@/components/sky/reading-block";
import { indexDefinition } from "@/lib/domain";
import { fill } from "@/lib/i18n";
import { levelWord } from "@/lib/levels";
import { readingFor, type HomePlace } from "@/lib/place";
import type { Region, Snapshot } from "@/lib/types";
import { useHandOnFocus } from "@/lib/use-hand-on-focus";

/** What every panel on the map does with the focus. */
export type PanelFocus = {
  /** True when the next panel to open, or to change its title, takes the focus. */
  takeRef: RefObject<boolean>;
  /** What gets the focus back when a panel goes while it has it. */
  giveBack(): HTMLElement | null;
};

/** A panel over the map, which stays usable beside it or above it. */
export function MapPanel({
  kind,
  title,
  focus,
  onClose,
  children,
}: {
  kind: "region" | "list";
  title: string;
  focus: PanelFocus;
  /** Left out for a panel that is always there. */
  onClose?: () => void;
  children: ReactNode;
}) {
  const { t } = usePreferences();
  const id = useId();
  const heading = useRef<HTMLHeadingElement>(null);
  const own = useHandOnFocus<HTMLElement>(focus.giveBack);
  const { takeRef } = focus;
  useLayoutEffect(() => {
    if (!takeRef.current) return;
    takeRef.current = false;
    heading.current?.focus();
  }, [takeRef, title]);
  return (
    <section
      ref={own}
      className={`map-panel map-panel-${kind}`}
      data-testid={`${kind}-panel`}
      data-map-panel
      aria-labelledby={id}
    >
      <div className="map-panel-head">
        <h2 id={id} ref={heading} tabIndex={-1}>
          {title}
        </h2>
        {onClose && (
          <button type="button" className="map-close" aria-label={t("close")} onClick={onClose}>
            <span className="press">
              <X aria-hidden="true" />
            </span>
          </button>
        )}
      </div>
      {children}
    </section>
  );
}

export function RegionPanel({
  region,
  snapshot,
  focus,
  onClose,
}: {
  region: Region;
  snapshot: Snapshot;
  focus: PanelFocus;
  onClose(): void;
}) {
  const { t, lang } = usePreferences();
  const name = lang === "bm" ? region.nameBm : region.name;
  const place: HomePlace = { kind: "region", regionId: region.id, how: "browsing" };
  const reading = readingFor(place, snapshot);
  const { value, level } = reading;
  return (
    <MapPanel kind="region" title={name} focus={focus} onClose={onClose}>
      <div className="map-panel-reading">
        <p className="map-panel-level">
          <LevelFace level={level} />
          <span>
            {value === null ? t("noReadingNow") : levelWord(level, snapshot.indexScale, lang)}
          </span>
        </p>
        {value !== null && (
          <p className="map-panel-value" data-level={level}>
            <span className="place-swatch" aria-hidden="true" />
            <strong>{value}</strong> {indexDefinition(snapshot.indexScale).unit}
          </p>
        )}
      </div>
      <ReadingOrigin place={place} reading={reading} asOf={snapshot.asOf} />
      <Link
        className="map-details"
        href={`/region/${region.slug}`}
        prefetch={false}
        aria-label={fill(t("seeDetailsOf"), { place: name })}
      >
        {t("seeDetails")}
      </Link>
    </MapPanel>
  );
}
