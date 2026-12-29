export function subscribe(callback: () => void) {
  window.addEventListener("storage", callback);
  window.addEventListener("jerebu-preferences", callback);
  return () => {
    window.removeEventListener("storage", callback);
    window.removeEventListener("jerebu-preferences", callback);
  };
}

export function read(key: string, fallback: string) {
  try {
    return localStorage.getItem(key) ?? fallback;
  } catch {
    return fallback;
  }
}

/** Returns whether storage accepted the value. */
export function write(key: string, value: string): boolean {
  let stored = true;
  try {
    localStorage.setItem(key, value);
  } catch {
    stored = false; // Preferences are optional in private or restricted storage.
  }
  window.dispatchEvent(new Event("jerebu-preferences"));
  return stored;
}
