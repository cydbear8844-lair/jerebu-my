import { MapPin } from "lucide-react";
import type { ReactNode } from "react";
import { Landscape } from "./landscape";
import "./sky.css";

/** A plain explanation with one useful next step, in place of a page. */
export function MessageScreen({
  place,
  title,
  text,
  action,
}: {
  /** The name of the place whose page this is. */
  place?: string;
  title: string;
  text: string;
  action?: ReactNode;
}) {
  return (
    <main id="main" className="sky-stage">
      <Landscape level="none" />
      <div className="sky-copy">
        {place && (
          <p className="reading-place">
            <MapPin aria-hidden="true" />
            <span>{place}</span>
          </p>
        )}
        <h1 className="sky-title" tabIndex={-1}>
          {title}
        </h1>
        <p className="sky-text">{text}</p>
        {action && <div className="sky-action">{action}</div>}
      </div>
    </main>
  );
}
