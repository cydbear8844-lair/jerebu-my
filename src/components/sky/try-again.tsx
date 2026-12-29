"use client";

import type { ReactNode } from "react";
import { usePreferences } from "@/components/preferences";
import { pageHeading, useHandOnFocus } from "@/lib/use-hand-on-focus";

/** "Try again" with a line that says how it is going. A new page gets the focus on its heading. */
export function TryAgain({
  onPress,
  busy,
  failed,
  children,
}: {
  onPress(): void;
  busy: boolean;
  failed: boolean;
  /** Another way on, beside the button. */
  children?: ReactNode;
}) {
  const { t } = usePreferences();
  const own = useHandOnFocus<HTMLDivElement>(pageHeading);
  return (
    <div ref={own} className="sky-retry">
      <button type="button" className="sky-button" onClick={onPress}>
        <span className="press">{t("retry")}</span>
      </button>
      {children}
      <p className="sky-progress" role="status">
        {busy ? t("gettingReadings") : failed ? t("notReachable") : ""}
      </p>
    </div>
  );
}
