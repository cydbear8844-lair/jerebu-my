import type { Metadata } from "next";
import { MapScreen } from "@/components/screens/map-screen";
import { dictionary } from "@/lib/i18n";

export const metadata: Metadata = { title: dictionary.en.map };

export default function Page() {
  return <MapScreen />;
}
