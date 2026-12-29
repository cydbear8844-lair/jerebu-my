import type { Metadata } from "next";
import { notFound } from "next/navigation";
import { RegionScreen } from "@/components/screens/region-screen";
import { dictionary } from "@/lib/i18n";
import { getRegion } from "@/lib/regions";

export const dynamic = "force-dynamic";

type Props = { params: Promise<{ slug: string }> };

/** The region names are the same in English and Malay. */
export async function generateMetadata({ params }: Props): Promise<Metadata> {
  const region = getRegion((await params).slug);
  if (!region) return { title: dictionary.en.pageNotFound };
  return {
    title: region.name,
    description: `Air quality in ${region.name}, Malaysia: readings from its stations and advice for the level, in English and Malay. Not official IPU readings.`,
  };
}

export default async function Page({ params }: Props) {
  const region = getRegion((await params).slug);
  // Answers 404, because the shell sends nothing of a page for an unknown region before this.
  if (!region) notFound();
  return <RegionScreen region={region} />;
}
