import type { LucideIcon } from "lucide-react";
import { useCallback, useId, type ReactNode } from "react";
import { useArrival } from "./use-arrival";
import type { useSeen } from "./use-seen";
import "./tiles.css";

export function Tile({
  kind,
  title,
  icon: Icon,
  watch,
  seen,
  still = false,
  children,
}: {
  kind: string;
  title: string;
  icon?: LucideIcon;
  /** From useSeen(), for a tile that changes when it comes into view. */
  watch?: ReturnType<typeof useSeen>["watch"];
  seen?: boolean;
  /** It never moves, wherever it starts. */
  still?: boolean;
  children: ReactNode;
}) {
  const id = useId();
  const { ref, arrival } = useArrival(!still);
  const both = useCallback(
    (element: HTMLElement | null) => {
      const stops = [ref(element), watch?.(element)];
      return () => stops.forEach((stop) => stop?.());
    },
    [ref, watch],
  );
  return (
    <section
      ref={both}
      className={`tile tile-${kind}`}
      data-testid={`tile-${kind}`}
      data-seen={seen || undefined}
      data-arrival={arrival}
      aria-labelledby={id}
    >
      <h2 id={id} className="tile-title">
        {Icon && <Icon aria-hidden="true" />}
        <span>{title}</span>
      </h2>
      {children}
    </section>
  );
}
