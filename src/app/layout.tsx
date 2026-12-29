import type { Metadata, Viewport } from "next";
import "@fontsource/barlow/600.css";
import "@fontsource/barlow/700.css";
import "@fontsource/ibm-plex-sans/400.css";
import "@fontsource/ibm-plex-sans/500.css";
import "@fontsource/ibm-plex-sans/600.css";
import "./tokens.css";
import "./globals.css";
import "@/components/press.css";
import { AppShell } from "@/components/shell/app-shell";
import { BEFORE_PAINT } from "@/components/shell/before-paint";
import { dictionary } from "@/lib/i18n";
import { dataMode } from "@/server/data-mode";
import { guessRegion } from "@/server/location-guess";
import { getRequestSnapshot } from "@/server/request-snapshot";
import { searchMetadata } from "@/server/search-engines";
import { windStartsOn } from "@/server/wind-start";

export const dynamic = "force-dynamic";

const about: Metadata = {
  title: { default: `${dictionary.en.siteTitle} | JEREBU / MY`, template: "%s | JEREBU / MY" },
  description:
    "Air-quality readings for Malaysia's states and federal territories, in English and Malay. Not official IPU readings.",
};

export function generateMetadata(): Metadata {
  return { ...about, ...searchMetadata() };
}

// Lets the bottom bar and the page keep clear of rounded corners and the home indicator.
export const viewport: Viewport = { viewportFit: "cover" };

export default async function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
  const guess = await guessRegion();
  // Not awaited, so the page goes out first and the readings stream into it.
  const promise = getRequestSnapshot();
  const mode = dataMode();
  return (
    <html lang="en" data-scroll-behavior="smooth" suppressHydrationWarning>
      <head>
        <script dangerouslySetInnerHTML={{ __html: BEFORE_PAINT }} />
      </head>
      <body className="shell-body">
        <noscript>
          <p className="shell-noscript">
            {dictionary.en.needsJavaScript} <span lang="ms">{dictionary.bm.needsJavaScript}</span>
          </p>
        </noscript>
        <AppShell promise={promise} guess={guess} mode={mode} windStart={windStartsOn(mode)}>
          {children}
        </AppShell>
      </body>
    </html>
  );
}
