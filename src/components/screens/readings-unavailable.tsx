"use client";

import Link from "next/link";
import { usePreferences } from "@/components/preferences";
import { MessageScreen } from "@/components/sky/message-screen";
import { TryAgain } from "@/components/sky/try-again";
import { useSnapshotView } from "@/components/snapshot-gate";
import { unavailableReason } from "@/lib/server-messages";

/** In place of a page whose readings did not come, or came without the station asked for. */
export function ReadingsUnavailable({
  title,
  place,
  choose = false,
}: {
  title?: string;
  /** The name of the place whose page this is. */
  place?: string;
  /** Also offers "Choose a place". */
  choose?: boolean;
}) {
  const { t } = usePreferences();
  const { snapshot, refresh, refreshing, refreshFailed } = useSnapshotView();
  return (
    <MessageScreen
      place={place}
      title={title ?? t("liveUnavailable")}
      text={t(
        snapshot.status === "available" ? "reasonPartial" : unavailableReason(snapshot.message),
      )}
      action={
        <TryAgain onPress={refresh} busy={refreshing} failed={refreshFailed}>
          {choose && (
            <Link className="sky-button" href="/places" prefetch={false}>
              <span className="press">{t("choosePlace")}</span>
            </Link>
          )}
        </TryAgain>
      }
    />
  );
}
