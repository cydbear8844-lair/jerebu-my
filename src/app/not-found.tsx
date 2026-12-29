import type { Metadata } from "next";
import { NotFoundScreen } from "@/components/screens/not-found-screen";
import { dictionary } from "@/lib/i18n";

export const metadata: Metadata = { title: dictionary.en.pageNotFound };

export default function NotFound() {
  return <NotFoundScreen />;
}
