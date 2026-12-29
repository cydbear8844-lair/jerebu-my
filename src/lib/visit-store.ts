import { read, write } from "./browser-storage";

/**
 * One stored value that still holds for this visit when storage refuses a write.
 * A later successful write clears it.
 */
export function visitStore(key: string) {
  let held: string | null = null;
  return {
    read: (fallback: string) => held ?? read(key, fallback),
    write(value: string) {
      held = write(key, value) ? null : value;
      // write() notified listeners before held changed, so notify again.
      window.dispatchEvent(new Event("jerebu-preferences"));
    },
  };
}
