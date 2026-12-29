"use client";

import { LocateFixed } from "lucide-react";
import Link from "next/link";
import { useRef, type RefObject } from "react";
import { usePreferences } from "@/components/preferences";
import type { TranslationKey } from "@/lib/i18n";
import { useHandOnFocus } from "@/lib/use-hand-on-focus";
import type { NearMeProblem } from "@/lib/use-near-me";
import "./sky.css";

const PROBLEMS: Record<NearMeProblem, TranslationKey> = {
  unsupported: "locationUnsupported",
  denied: "locationDenied",
  timeout: "locationTimeout",
  unavailable: "locationNotFound",
  invalid: "locationNotFound",
  "no-reading": "locationNoReading",
  outside: "locationOutside",
  unchecked: "locationUnchecked",
};

export function LocateButton({
  locating,
  byVisitor,
  problem,
  onAsk,
  onCancel,
  choose,
}: {
  locating: boolean;
  byVisitor: boolean;
  problem: NearMeProblem | null;
  onAsk(): void;
  onCancel(): void;
  /** Offers "Choose a place" beside the button at all times, not only after a failure. */
  choose: boolean;
}) {
  const { t } = usePreferences();
  const button = useRef<HTMLButtonElement>(null);
  return (
    <>
      <div className="sky-action">
        {/* Not `disabled`, which would drop the keyboard focus. */}
        <button
          ref={button}
          type="button"
          className="sky-button"
          aria-disabled={locating}
          onClick={onAsk}
        >
          <span className="press">
            <LocateFixed aria-hidden="true" />
            {t(locating ? "findingLocation" : "useExactLocation")}
          </span>
        </button>
        {locating && <Cancel onPress={onCancel} returnTo={button} />}
        {choose && (
          <Link className="sky-button" href="/places" prefetch={false}>
            <span className="press">{t("choosePlace")}</span>
          </Link>
        )}
      </div>
      <div className="sky-problem">
        <p role="status">
          {locating
            ? byVisitor && <span className="sr-only">{t("findingLocation")}</span>
            : problem && t(PROBLEMS[problem])}
        </p>
        {problem && !choose && (
          <Link className="sky-link" href="/places" prefetch={false}>
            {t("choosePlace")}
          </Link>
        )}
      </div>
    </>
  );
}

/** It goes when it is pressed, and also when the answer comes first. */
function Cancel({
  onPress,
  returnTo,
}: {
  onPress(): void;
  returnTo: RefObject<HTMLButtonElement | null>;
}) {
  const { t } = usePreferences();
  const button = useHandOnFocus<HTMLButtonElement>(returnTo);
  return (
    <button ref={button} type="button" className="sky-button" onClick={onPress}>
      <span className="press">{t("cancel")}</span>
    </button>
  );
}
