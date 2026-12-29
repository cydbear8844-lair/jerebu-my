import type { CSSProperties } from "react";
import { indexDefinition } from "@/lib/domain";
import { scalePosition, type LevelId } from "@/lib/levels";
import "./sky.css";

export function LevelScale({
  value,
  scale,
  chosen,
}: {
  value: number | null;
  scale: string;
  /** The level of an example, which gets an outline. */
  chosen?: LevelId | null;
}) {
  const { categories } = indexDefinition(scale);
  if (!categories.length) return null;
  return (
    <div className="level-scale" data-testid="level-scale" aria-hidden="true">
      {categories.map(({ id }) => (
        <span
          key={id}
          className="level-step"
          data-level={id}
          data-chosen={id === chosen || undefined}
        />
      ))}
      {value !== null && (
        <span
          className="level-marker"
          data-testid="level-marker"
          style={{ "--at": scalePosition(value, scale) } as CSSProperties}
        />
      )}
    </div>
  );
}
