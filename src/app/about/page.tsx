import type { Metadata } from "next";
import { About } from "@/components/about";
import { dictionary } from "@/lib/i18n";
import { projectSupportAvailable } from "@/lib/project-info";
import { dataMode } from "@/server/data-mode";

export const metadata: Metadata = { title: dictionary.en.howThisWorks };

export default function Page() {
  return <About supportAvailable={projectSupportAvailable(dataMode())} />;
}
