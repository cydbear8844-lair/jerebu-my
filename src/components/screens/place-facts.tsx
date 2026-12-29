import type { ReactNode } from "react";
import "./place-facts.css";

/** What a row of a list of places says, inside its `place-main`. */
export function PlaceFacts({
  name,
  value,
  unit,
  children,
}: {
  name: string;
  value: number | null;
  unit: string;
  children: ReactNode;
}) {
  return (
    <>
      <span className="place-name">{name}</span>{" "}
      {value !== null && (
        <>
          <span className="place-value">
            <strong>{value}</strong> <span>{unit}</span>
          </span>{" "}
        </>
      )}
      {children}
    </>
  );
}

/** The swatch takes its colour from the `data-level` of the row. */
export function PlaceLevel({ word }: { word: string }) {
  return (
    <span className="place-word">
      <span className="place-swatch" aria-hidden="true" />
      {word}
    </span>
  );
}
