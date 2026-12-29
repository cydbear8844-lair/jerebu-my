"use client";

import { Pause, Play } from "lucide-react";
import { useMotion } from "@/lib/use-motion";
import { usePreferences } from "./preferences";

/** Stops or starts everything that moves by itself, here and on every other page. */
export function MotionButton({ className }: { className: string }) {
  const { t } = usePreferences();
  const { paused, reduced, setPaused } = useMotion();
  if (reduced) return null;
  const label = t(paused ? "startMotion" : "pauseMotion");
  const Icon = paused ? Play : Pause;
  return (
    <button
      type="button"
      className={className}
      aria-label={label}
      title={label}
      onClick={() => setPaused(!paused)}
    >
      <span className="press">
        <Icon aria-hidden="true" />
      </span>
    </button>
  );
}
