import type { Metadata } from "next";
import { SupportPage } from "@/components/support-page";
import { dictionary } from "@/lib/i18n";
import { projectSupportAvailable } from "@/lib/project-info";
import { dataMode } from "@/server/data-mode";

export const metadata: Metadata = { title: dictionary.en.supportProject };

export default function Page() {
  return <SupportPage available={projectSupportAvailable(dataMode())} />;
}
