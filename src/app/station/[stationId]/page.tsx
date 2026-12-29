import type { Metadata } from "next";
import { StationScreen } from "@/components/screens/station-screen";
import { dictionary } from "@/lib/i18n";

export const dynamic = "force-dynamic";

/** Stations come and go with the feed, so search engines list the regions instead. */
export const metadata: Metadata = {
  title: dictionary.en.station,
  robots: { index: false, follow: false },
};

export default async function Page({ params }: { params: Promise<{ stationId: string }> }) {
  return <StationScreen stationId={(await params).stationId} />;
}
