"use client";

import { useState, type RefObject } from "react";
import { usePreferences } from "@/components/preferences";
import { useSnapshotView } from "@/components/snapshot-gate";
import { useHandOnFocus } from "@/lib/use-hand-on-focus";

/** A button, and a line that says how it is going. Only the button that was pressed speaks. */
export function RefreshReadings({
  className,
  returnTo,
}: {
  className: string;
  /** Gets the focus if new readings take the button away. */
  returnTo?: RefObject<HTMLElement | null>;
}) {
  const { t } = usePreferences();
  const { refresh, refreshing, refreshFailed } = useSnapshotView();
  const button = useHandOnFocus<HTMLButtonElement>(returnTo);
  const [pressed, setPressed] = useState(false);
  return (
    <>
      {/* Not `disabled`, which would drop the keyboard focus. */}
      <button
        ref={button}
        type="button"
        className={className}
        aria-disabled={refreshing}
        onClick={() => {
          setPressed(true);
          refresh();
        }}
      >
        <span className="press">{t("getLatest")}</span>
      </button>
      <p role="status">
        {pressed && (refreshing ? t("gettingReadings") : refreshFailed && t("readingsKept"))}
      </p>
    </>
  );
}
