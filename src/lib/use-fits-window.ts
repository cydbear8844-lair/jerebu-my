import { useCallback, useState } from "react";

/** False while the element that gets `watch` as its ref is taller than the window. */
export function useFitsWindow() {
  const [fits, setFits] = useState(true);
  const watch = useCallback((element: HTMLElement | null) => {
    if (!element || typeof ResizeObserver === "undefined") return;
    // Heights are rounded, so one pixel over still fits.
    const check = () => setFits(element.offsetHeight <= window.innerHeight + 1);
    const observer = new ResizeObserver(check);
    observer.observe(element);
    window.addEventListener("resize", check);
    return () => {
      observer.disconnect();
      window.removeEventListener("resize", check);
    };
  }, []);
  return { fits, watch };
}
