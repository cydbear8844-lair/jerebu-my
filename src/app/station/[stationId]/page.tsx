import type { Metadata } from "next";
import { StationScreen } from "@/components/screens/station-screen";
import { dictionary } from "@/lib/i18n";

export const dynamic = "force-dynamic";

export const metadata: Metadata = { title: dictionary.en.station };

export default async function Page({ params }: { params: Promise<{ stationId: string }> }) {
  return <StationScreen stationId={(await params).stationId} />;
}
