import { useCallback, useState } from "react";

const IN_VIEW: IntersectionObserverInit = { threshold: 0.3 };

/**
 * Turns true once, when the element that gets `watch` as its ref first comes into view. Options of
 * another kind must be a constant, because a new object starts the watch again.
 */
export function useSeen(options = IN_VIEW) {
  const [seen, setSeen] = useState(false);
  const watch = useCallback(
    (element: Element | null) => {
      if (!element) return;
      if (typeof IntersectionObserver === "undefined") {
        setSeen(true);
        return;
      }
      const observer = new IntersectionObserver((entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        setSeen(true);
        observer.disconnect();
      }, options);
      observer.observe(element);
      return () => observer.disconnect();
    },
    [options],
  );
  return { seen, watch };
}
