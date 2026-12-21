"use client";

import { serverMessage } from "@/lib/server-messages";
import { usePreferences } from "./preferences";

/** A server message in the chosen language. An untranslated one is marked as English. */
export function ServerMessage({ message }: { message: string }) {
  const { lang } = usePreferences();
  const result = serverMessage(message, lang);
  return <span lang={result.lang}>{result.text}</span>;
}
