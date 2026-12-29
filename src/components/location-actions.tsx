"use client";

import { Check, Share2 } from "lucide-react";
import { useId, useState } from "react";
import { usePreferences } from "./preferences";
import { useBookmark } from "./use-bookmark";

/** Save and share, for the page of the region or station with this id. */
export function LocationActions({ id }: { id: string }) {
  const { saved, toggleSaved, t } = usePreferences();
  const field = useId();
  const [copied, setCopied] = useState(false);
  const [address, setAddress] = useState("");
  const isSaved = saved.includes(id);
  const { bookmark, onPress } = useBookmark(isSaved);
  async function share() {
    const { href } = window.location;
    try {
      if (!navigator.clipboard) throw new Error("Clipboard unavailable");
      await navigator.clipboard.writeText(href);
      setCopied(true);
      setAddress("");
    } catch {
      setCopied(false);
      setAddress(href);
    }
  }
  return (
    <>
      <button
        type="button"
        className="sky-button"
        aria-pressed={isSaved}
        onClick={() => {
          onPress();
          toggleSaved(id);
        }}
      >
        <span className="press">
          {bookmark}
          {t(isSaved ? "unsave" : "save")}
        </span>
      </button>
      <button type="button" className="sky-button" onClick={() => void share()}>
        <span className="press">
          {copied ? <Check aria-hidden="true" /> : <Share2 aria-hidden="true" />}
          {t(copied ? "copied" : "share")}
        </span>
      </button>
      <p className="sr-only" role="status">
        {copied && t("copied")}
      </p>
      {address && (
        <div className="sky-address">
          <label htmlFor={field}>{t("copyFallback")}</label>
          {/* Takes the focus, which selects the address, because copying it is the next step. */}
          <input
            id={field}
            value={address}
            readOnly
            autoFocus
            onFocus={(event) => event.currentTarget.select()}
          />
        </div>
      )}
    </>
  );
}
