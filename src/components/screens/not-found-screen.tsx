"use client";

import Link from "next/link";
import { usePreferences } from "@/components/preferences";
import { MessageScreen } from "@/components/sky/message-screen";

export function NotFoundScreen() {
  const { t } = usePreferences();
  return (
    <MessageScreen
      title={t("pageNotFound")}
      text={t("pageNotFoundText")}
      action={
        <Link className="sky-button" href="/" prefetch={false}>
          <span className="press">{t("goHome")}</span>
        </Link>
      }
    />
  );
}
