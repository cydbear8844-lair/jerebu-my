"use client";

import { Bike, ChevronDown, HeartPulse, ThermometerSun, type LucideIcon } from "lucide-react";
import { useId } from "react";
import { usePreferences } from "@/components/preferences";
import { regionName } from "@/components/sky/place-label";
import { useSnapshotView } from "@/components/snapshot-gate";
import {
  adviceFor,
  ADVICE_SOURCE,
  HEAT_CAUTION,
  MORE_ADVICE,
  sensitiveGroups,
  type Advice,
} from "@/lib/advice";
import { fill } from "@/lib/i18n";
import type { HomePlace, PlaceReading } from "@/lib/place";
import { Tile } from "./tile";

export function AdviceTile({ place, reading }: { place: HomePlace; reading: PlaceReading }) {
  const { t, lang } = usePreferences();
  const { snapshot } = useSnapshotView();
  const advice = adviceFor(reading.level, snapshot.indexScale, lang);
  const highest =
    place.kind === "malaysia" ? regionName(reading.station?.regionId, lang) : undefined;
  return (
    <Tile
      kind="advice"
      title={highest ? fill(t("whatToDoIn"), { place: highest }) : t("whatToDo")}
      still
    >
      {advice ? (
        <div data-level={reading.level}>
          <Groups advice={advice} />
          {advice.heatCaution && (
            <p className="tile-advice-heat">
              <ThermometerSun aria-hidden="true" />
              {HEAT_CAUTION[lang]}
            </p>
          )}
          <SensitiveGroups />
          <AdviceCredit />
        </div>
      ) : (
        <p>{t(snapshot.mode === "demo" ? "adviceDemo" : "adviceNeedsReading")}</p>
      )}
    </Tile>
  );
}

function Groups({ advice: { most, sensitive } }: { advice: Advice }) {
  const { t } = usePreferences();
  return (
    <div className="tile-advice-groups">
      {most === sensitive ? (
        <Group icons={[Bike, HeartPulse]} who={t("everyGroup")} what={most} />
      ) : (
        <>
          <Group icons={[Bike]} who={t("mostPeople")} what={most} />
          <Group icons={[HeartPulse]} who={t("sensitiveGroups")} what={sensitive} />
        </>
      )}
    </div>
  );
}

function Group({ icons, who, what }: { icons: LucideIcon[]; who: string; what: string }) {
  return (
    <div className="tile-advice-group">
      <span className="tile-advice-icon" aria-hidden="true">
        {icons.map((Icon, i) => (
          <Icon key={i} />
        ))}
      </span>
      <div>
        <h3 className="tile-advice-who">{who}</h3>
        <p className="tile-advice-what">{what}</p>
      </div>
    </div>
  );
}

function SensitiveGroups() {
  const { t, lang } = usePreferences();
  const id = useId();
  return (
    <details className="tile-details">
      <summary>
        <span id={id}>{t("whoIsSensitive")}</span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <ul aria-labelledby={id}>
        {sensitiveGroups(lang).map((group) => (
          <li key={group}>{group}</li>
        ))}
      </ul>
    </details>
  );
}

function AdviceCredit() {
  const { t, lang } = usePreferences();
  return (
    <div className="tile-note">
      <p>
        {t("adviceNote")}
        {lang === "bm" && ` ${t("adviceTranslated")}`}
      </p>
      <a className="tile-link" href={ADVICE_SOURCE.url} target="_blank" rel="noreferrer">
        <span className="press">
          {t("source")}: {ADVICE_SOURCE.name}
        </span>
      </a>
      <a className="tile-link" href={MORE_ADVICE.url} target="_blank" rel="noreferrer">
        <span className="press">
          {t("readMore")}: {MORE_ADVICE.name} ({MORE_ADVICE.host[lang]})
        </span>
      </a>
    </div>
  );
}
