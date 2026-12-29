"use client";

import { useRouter } from "next/navigation";
import { Component, useState, useTransition, type ReactNode } from "react";
import { usePreferences } from "@/components/preferences";
import { MessageScreen } from "@/components/sky/message-screen";
import { TryAgain } from "@/components/sky/try-again";
import { siteReachable } from "@/lib/reachable";

/**
 * Catches a failed readings load. The gate sits in the root layout, above the reach of
 * src/app/error.tsx, so without this the navigation and footer would go too.
 */
export class ReadingsBoundary extends Component<
  { needed: boolean; children: ReactNode },
  { failed: boolean }
> {
  state = { failed: false };
  static getDerivedStateFromError() {
    return { failed: true };
  }
  reset = () => this.setState({ failed: false });
  render() {
    if (!this.state.failed) return this.props.children;
    return this.props.needed ? <ReadingsError reset={this.reset} /> : null;
  }
}

function ReadingsError({ reset }: { reset(): void }) {
  const { t } = usePreferences();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const [check, setCheck] = useState<"running" | "failed" | null>(null);
  async function retry() {
    if (pending || check === "running") return;
    setCheck("running");
    // As in the gate: a refresh without a connection would replace the page with a browser error.
    if (!(await siteReachable())) {
      setCheck("failed");
      return;
    }
    setCheck(null);
    startTransition(() => {
      router.refresh();
      reset();
    });
  }
  return (
    <MessageScreen
      title={t("pageError")}
      text={t("pageErrorText")}
      action={
        <TryAgain
          onPress={() => void retry()}
          busy={pending || check === "running"}
          failed={check === "failed"}
        />
      }
    />
  );
}
