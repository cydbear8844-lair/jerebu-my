import { createContext, use, useCallback, useState, type RefObject } from "react";
import { motionStill } from "@/lib/use-motion";

/** 10% above the foot of the window. All that is above that line counts as reached, however far. */
const LINE: IntersectionObserverInit = { rootMargin: "1000000px 0px -10% 0px" };

/** True once a page is there. What another place adds to it later does not arrive. */
export const PageSettled = createContext<RefObject<boolean>>({ current: false });

/**
 * The movement of something that is first reached by scrolling. It waits only when it starts below
 * the window. The browser is asked after it has put the page back to its old place, as after Back.
 */
export function useArrival(enabled: boolean): {
  ref: (element: HTMLElement | null) => (() => void) | undefined;
  arrival: "waiting" | "arriving" | undefined;
} {
  const [arrival, setArrival] = useState<"waiting" | "arriving">();
  const settled = use(PageSettled);
  const ref = useCallback(
    (element: HTMLElement | null) => {
      if (!element || !enabled || settled.current) return;
      if (typeof IntersectionObserver === "undefined" || motionStill()) return;
      let waiting = false;
      const observer = new IntersectionObserver((entries) => {
        if (waiting) {
          if (entries.some((entry) => entry.isIntersecting)) arrive();
        } else if (element.getBoundingClientRect().top < window.innerHeight) {
          stop();
        } else {
          waiting = true;
          setArrival("waiting");
          element.addEventListener("focusin", arrive);
        }
      }, LINE);
      function stop() {
        observer.disconnect();
        element!.removeEventListener("focusin", arrive);
      }
      function arrive() {
        stop();
        setArrival("arriving");
      }
      observer.observe(element);
      return stop;
    },
    [enabled, settled],
  );
  return { ref, arrival };
}
