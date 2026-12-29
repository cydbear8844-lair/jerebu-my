import type { Metadata } from "next";
import { Privacy } from "@/components/privacy";
import { dictionary } from "@/lib/i18n";

export const metadata: Metadata = { title: dictionary.en.privacy };

export default function Page() {
  return <Privacy />;
}
