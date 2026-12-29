import { useLayoutEffect, useRef, type RefObject } from "react";

/** The heading of the page shown at the time of the call. */
export const pageHeading = () => document.querySelector<HTMLElement>("main h1");

/**
 * For a control, or a group of them, that can go while it has the focus: `next` gets it, instead of
 * nothing. A function is asked once the new page is in place, for a control that goes with its page.
 */
export function useHandOnFocus<T extends HTMLElement>(
  next: RefObject<HTMLElement | null> | (() => HTMLElement | null) | undefined,
): RefObject<T | null> {
  const own = useRef<T>(null);
  useLayoutEffect(() => {
    const element = own.current;
    const receiver = typeof next === "function" ? null : next?.current;
    return () => {
      if (!element?.contains(document.activeElement)) return;
      if (typeof next === "function")
        queueMicrotask(() => {
          // Something on the new page can have taken the focus already.
          if (document.activeElement === document.body) next()?.focus();
        });
      else receiver?.focus({ preventScroll: true });
    };
  }, [next]);
  return own;
}
