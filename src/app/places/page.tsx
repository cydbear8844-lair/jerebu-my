import type { Metadata } from "next";
import { PlacesScreen } from "@/components/screens/places-screen";
import { dictionary } from "@/lib/i18n";

export const metadata: Metadata = { title: dictionary.en.places };

export default function Page() {
  return <PlacesScreen />;
}
