import { Bookmark } from "lucide-react";
import { useState } from "react";

/** The bookmark on the button that saves a place. It springs once when a press saves the place. */
export function useBookmark(saved: boolean) {
  // Not taken from `saved`, which also changes when the stored places are read on arrival.
  const [justSaved, setJustSaved] = useState(false);
  return {
    bookmark: (
      <Bookmark
        aria-hidden="true"
        fill={saved ? "currentColor" : "none"}
        data-just-saved={justSaved || undefined}
        onAnimationEnd={() => setJustSaved(false)}
      />
    ),
    /** To call when the button is pressed. */
    onPress: () => setJustSaved(!saved),
  };
}
