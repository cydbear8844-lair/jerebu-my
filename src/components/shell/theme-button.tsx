"use client";

import { Check, Moon, Sun, SunMoon } from "lucide-react";
import { useEffect, useId, useRef, useState, type KeyboardEvent } from "react";
import { flushSync } from "react-dom";
import { usePreferences } from "@/components/preferences";
import type { TranslationKey } from "@/lib/i18n";
import { useTheme, type ThemeChoice } from "@/lib/use-theme";
import "./theme-button.css";

const OPTIONS: { choice: ThemeChoice; label: TranslationKey; Icon: typeof Sun }[] = [
  { choice: "auto", label: "themeAuto", Icon: SunMoon },
  { choice: "light", label: "themeLight", Icon: Sun },
  { choice: "dark", label: "themeDark", Icon: Moon },
];

export function ThemeButton() {
  const { t } = usePreferences();
  const { choice, setChoice } = useTheme();
  const [open, setOpen] = useState(false);
  const [active, setActive] = useState(0);
  // Only a choice made here: on arrival the stored one also takes the place of another icon.
  const [justChanged, setJustChanged] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const itemRefs = useRef<(HTMLDivElement | null)[]>([]);
  const menuId = useId();
  const current = OPTIONS.find((option) => option.choice === choice) ?? OPTIONS[0];

  useEffect(() => {
    if (open) itemRefs.current[active]?.focus();
  }, [open, active]);

  useEffect(() => {
    if (!open) return;
    const close = (event: PointerEvent) => {
      if (!rootRef.current?.contains(event.target as Node)) setOpen(false);
    };
    document.addEventListener("pointerdown", close);
    return () => document.removeEventListener("pointerdown", close);
  }, [open]);

  function show() {
    setActive(OPTIONS.findIndex((option) => option.choice === choice));
    setOpen(true);
  }
  function close(returnFocus: boolean) {
    setOpen(false);
    if (returnFocus) buttonRef.current?.focus();
  }
  function choose(next: ThemeChoice) {
    setJustChanged(next !== choice);
    setChoice(next);
    close(true);
  }

  function onButtonKeyDown(event: KeyboardEvent) {
    if (event.key !== "ArrowDown") return;
    event.preventDefault();
    show();
  }
  function onItemKeyDown(event: KeyboardEvent, index: number) {
    const last = OPTIONS.length - 1;
    const moves: Record<string, number> = {
      ArrowDown: index === last ? 0 : index + 1,
      ArrowUp: index === 0 ? last : index - 1,
      Home: 0,
      End: last,
    };
    if (event.key in moves) {
      event.preventDefault();
      setActive(moves[event.key]);
    } else if (event.key === "Enter" || event.key === " ") {
      event.preventDefault();
      choose(OPTIONS[index].choice);
    } else if (event.key === "Escape") {
      event.preventDefault();
      close(true);
    } else if (event.key === "Tab") {
      // Focus goes to the button first, so Tab carries on from there. The menu has to be gone by
      // then: Firefox moves on before React's own update, and would go back into it.
      flushSync(() => close(true));
    }
  }

  return (
    <div className="theme-picker" ref={rootRef}>
      <button
        ref={buttonRef}
        type="button"
        className="theme-button"
        aria-label={`${t("theme")}: ${t(current.label)}`}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => (open ? close(false) : show())}
        onKeyDown={onButtonKeyDown}
      >
        <current.Icon
          aria-hidden="true"
          size={22}
          data-just-changed={justChanged || undefined}
          onAnimationEnd={() => setJustChanged(false)}
        />
      </button>
      {open && (
        <div id={menuId} role="menu" aria-label={t("theme")} className="theme-menu">
          {OPTIONS.map(({ choice: value, label, Icon }, index) => (
            <div
              key={value}
              ref={(node) => {
                itemRefs.current[index] = node;
              }}
              role="menuitemradio"
              aria-checked={value === choice}
              tabIndex={index === active ? 0 : -1}
              className="theme-option"
              onClick={() => choose(value)}
              onKeyDown={(event) => onItemKeyDown(event, index)}
            >
              <Icon aria-hidden="true" size={20} />
              <span>{t(label)}</span>
              <Check aria-hidden="true" size={20} className="theme-check" />
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
