"use client";

import { Search } from "lucide-react";
import { useId, type ReactNode, type RefObject } from "react";
import { usePreferences } from "./preferences";
import "./search-box.css";

/** A labelled search field, a line that says what it found, and a button that clears it. */
export function SearchBox({
  input,
  label,
  query,
  onChange,
  found,
}: {
  input: RefObject<HTMLInputElement | null>;
  label: string;
  query: string;
  onChange(query: string): void;
  found: ReactNode;
}) {
  const { t } = usePreferences();
  const id = useId();
  return (
    <div className="search-box">
      <label htmlFor={id}>{label}</label>
      <div className="search-box-field">
        <Search aria-hidden="true" />
        <input
          ref={input}
          id={id}
          type="search"
          value={query}
          autoComplete="off"
          onChange={(event) => onChange(event.target.value)}
        />
      </div>
      <div className="search-box-found">
        <p role="status">{found}</p>
        {query && (
          <button
            type="button"
            className="search-box-clear"
            onClick={() => {
              onChange("");
              input.current?.focus();
            }}
          >
            {t("clearSearch")}
          </button>
        )}
      </div>
    </div>
  );
}
