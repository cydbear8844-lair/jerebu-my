"use client";

import Link from "next/link";
import { usePreferences } from "@/components/preferences";
import { MessageScreen } from "@/components/sky/message-screen";

export default function ErrorPage({ retry }: { retry: () => void }) {
  const { t } = usePreferences();
  return (
    <MessageScreen
      title={t("pageError")}
      text={t("pageErrorText")}
      action={
        <>
          <button type="button" className="sky-button" onClick={retry}>
            <span className="press">{t("retry")}</span>
          </button>
          <Link className="sky-link" href="/" prefetch={false}>
            {t("goHome")}
          </Link>
        </>
      }
    />
  );
}
