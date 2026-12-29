// @vitest-environment jsdom
import { cleanup, render, screen, within } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { existsSync } from "node:fs";
import path from "node:path";
import { ADVICE_SOURCE, MORE_ADVICE } from "@/lib/advice";
import { indexDefinition } from "@/lib/domain";
import { levelWord } from "@/lib/levels";
import { projectInfo, projectSupportHref, projectSupportAvailable } from "@/lib/project-info";
import { About } from "./about";
import { ProjectSupport } from "./project-support";
import { Privacy } from "./privacy";
import { SiteFooter } from "./shell/site-footer";
import { SupportPage } from "./support-page";

const defaults = { ...projectInfo };
beforeEach(() => {
  localStorage.clear();
  Object.assign(projectInfo, defaults);
});
afterEach(() => {
  cleanup();
  Object.assign(projectInfo, defaults);
});

it.each([
  ["en", "Project information", "About", "Data & Credits", "Privacy"],
  ["bm", "Maklumat projek", "Tentang", "Data & Kredit", "Privasi"],
])(
  "renders %s footer ownership, navigation and separate attribution",
  (lang, nav, about, credits, privacy) => {
    localStorage.setItem("jerebu-language", lang);
    render(<SiteFooter />);
    expect(screen.getByRole("navigation", { name: nav })).toBeVisible();
    expect(screen.getByRole("link", { name: about })).toHaveAttribute("href", "/about");
    expect(screen.getByRole("link", { name: credits })).toHaveAttribute("href", "/about#credits");
    expect(screen.getByRole("link", { name: privacy })).toHaveAttribute("href", "/privacy");
    expect(screen.getByRole("contentinfo")).toHaveTextContent("© 2026 CydBear. JEREBU / MY.");
    expect(screen.getByRole("link", { name: "CydBear" })).toHaveAttribute(
      "href",
      "https://github.com/cydbear8844-lair",
    );
    expect(
      screen.getByRole("link", {
        name: lang === "bm" ? "penyumbang OpenStreetMap" : "OpenStreetMap contributors",
      }),
    ).toBeVisible();
    expect(screen.getByRole("link", { name: "ODbL 1.0" })).toBeVisible();
    expect(document.querySelector(".project-support")).toBeNull();
  },
);

it("keeps support hidden until both enabled and configured", () => {
  projectInfo.supportEnabled = false;
  projectInfo.supportUrl = "https://paypal.me/example";
  const view = render(<ProjectSupport available />);
  expect(view.container).toBeEmptyDOMElement();
  projectInfo.supportEnabled = true;
  projectInfo.supportUrl = "";
  view.rerender(<ProjectSupport available />);
  expect(view.container).toBeEmptyDOMElement();
});

it.each([
  "javascript:alert(1)",
  "http://paypal.me/example",
  "https://paypal.me.evil.test/example",
  "https://www.paypal.com/signin",
])("rejects an unsuitable support URL: %s", (supportUrl) => {
  expect(projectSupportHref({ ...projectInfo, supportEnabled: true, supportUrl })).toBeNull();
});

it.each(["en", "bm"])("renders configured %s support navigation without an embed", (lang) => {
  localStorage.setItem("jerebu-language", lang);
  projectInfo.supportEnabled = true;
  projectInfo.supportUrl = "https://paypal.me/example";
  render(<ProjectSupport available />);
  const link = screen.getByRole("link", {
    name: lang === "bm" ? /Sokong projek ini/ : /Support this project/,
  });
  expect(link).toHaveAttribute("href", "/support");
  expect(document.querySelector("iframe, script")).toBeNull();
});

it.each([
  ["demo", true],
  ["live", true],
  ["unconfigured", false],
])("controls support visibility in %s mode", (mode, expected) => {
  expect(projectSupportAvailable(String(mode))).toBe(expected);
});

it("can disable live support independently without hiding demo support", () => {
  expect(projectSupportAvailable("live", { ...projectInfo, supportInLive: false })).toBe(false);
  expect(projectSupportAvailable("demo", { ...projectInfo, supportInLive: false })).toBe(true);
  expect(projectSupportAvailable("demo", { ...projectInfo, supportEnabled: false })).toBe(false);
});

it.each(["en", "bm"])(
  "shows the original QR assets and direct PayPal destination in %s",
  (lang) => {
    localStorage.setItem("jerebu-language", lang);
    render(<SupportPage available />);
    expect(screen.getAllByRole("img")).toHaveLength(2);
    expect(screen.getByRole("main")).toHaveTextContent(projectInfo.maybankRecipient);
    const paypal = screen.getByRole("link", {
      name: lang === "bm" ? /Buka PayPal/ : /Open PayPal/,
    });
    expect(paypal).toHaveAttribute("href", "https://www.paypal.me/CydBear");
    expect(paypal).toHaveAttribute("rel", "noopener noreferrer");
    expect(paypal).toHaveAttribute("referrerpolicy", "no-referrer");
    expect(document.querySelectorAll("svg image")).toHaveLength(2);
    expect(
      screen.getByRole("link", { name: lang === "bm" ? "Simpan QR Maybank" : "Save Maybank QR" }),
    ).toHaveAttribute("download", "jerebu-my-maybank-qr.png");
  },
);

it("withholds payment images and destinations when support is unavailable", () => {
  render(<SupportPage available={false} />);
  expect(screen.getByRole("status")).toHaveTextContent("Support is not available right now.");
  expect(screen.queryByRole("img")).toBeNull();
  expect(document.querySelector("a[href*='paypal'], a[download]")).toBeNull();
});

it.each([
  ["en", "Privacy"],
  ["bm", "Privasi"],
])("renders %s privacy information", (lang, heading) => {
  localStorage.setItem("jerebu-language", lang);
  render(<Privacy />);
  expect(screen.getByRole("heading", { level: 1, name: heading })).toBeVisible();
  expect(screen.getByRole("main")).toHaveTextContent("PayPal");
  expect(screen.getByRole("main")).toHaveTextContent(
    lang === "bm" ? "storan setempat" : "local storage",
  );
});

it("links every licence notice to a file shipped in public/licenses", () => {
  const { container } = render(<About />);
  const hrefs = [...container.querySelectorAll("a")]
    .map((a) => a.getAttribute("href") ?? "")
    .filter((href) => href.startsWith("/licenses/"));
  expect(hrefs.length).toBeGreaterThan(0);
  for (const href of hrefs)
    expect(existsSync(path.join(process.cwd(), "public", href)), href).toBe(true);
});

const ABOUT = {
  en: {
    title: "How this works",
    facts: [
      "The landscape shows the air-quality level. It is not a picture of visibility where you are.",
      "Light and dark follow the theme you choose, not the time of day.",
      "The place you chose in Places, or the region of the station found with your exact location",
      "a guess from the rough location that Cloudflare",
      "A summary of Malaysia, with its highest current reading.",
      "It is not the Malaysian IPU.",
      "They are not official readings.",
      "The Malay text is this site's translation.",
    ],
    levels: [/Live readings/, /Simulated readings/],
    credits: "Data & Credits",
  },
  bm: {
    title: "Cara ia berfungsi",
    facts: [
      "Landskap menunjukkan tahap kualiti udara. Ia bukan gambaran jarak penglihatan di tempat anda.",
      "Cerah dan gelap mengikut tema yang anda pilih, bukan waktu siang atau malam.",
      "Tempat yang anda pilih di halaman Tempat, atau wilayah bagi stesen yang ditemui dengan lokasi tepat anda",
      "tekaan daripada lokasi kasar sambungan anda yang diberikan oleh Cloudflare",
      "Ringkasan Malaysia, dengan bacaan semasa yang tertinggi.",
      "Ia bukan IPU Malaysia.",
      "Ia bukan bacaan rasmi.",
      "Teks bahasa Melayu ialah terjemahan laman ini.",
    ],
    levels: [/Bacaan langsung/, /Bacaan simulasi/],
    credits: "Data & Kredit",
  },
} as const;

const PRIVACY = {
  en: {
    facts: [
      "estimates which state or federal territory you are in from rough location information supplied by its host, Cloudflare",
      "uses the estimate to choose the first place shown, and does not store it",
      'only when you press "Use my exact location" or "Near me", or on a later visit to Home',
      "if you pressed it there before and your browser still allows it",
      "Your exact coordinates stay in your browser.",
      "does not send your position to its server",
      "The browser remembers only the last region or station",
    ],
    stored: [
      "Language",
      "Theme",
      "Saved places",
      "The last region or station, and whether it came from your exact location",
      "Wind settings for the map",
    ],
  },
  bm: {
    facts: [
      "menganggarkan negeri atau Wilayah Persekutuan tempat anda berada daripada maklumat lokasi kasar yang dibekalkan oleh hosnya, Cloudflare",
      "digunakan untuk memilih tempat pertama yang ditunjukkan, dan tidak disimpan",
      'hanya apabila anda menekan "Gunakan lokasi tepat saya" atau "Berdekatan saya", atau pada lawatan kemudian ke Utama',
      "jika anda pernah menekannya di situ dan pelayar anda masih membenarkannya",
      "Koordinat tepat anda kekal dalam pelayar anda.",
      "tidak menghantar kedudukan anda ke pelayannya",
      "Pelayar hanya mengingati wilayah atau stesen yang terakhir",
    ],
    stored: [
      "Bahasa",
      "Tema",
      "Tempat yang disimpan",
      "Wilayah atau stesen terakhir, dan sama ada ia ditemui melalui lokasi tepat anda",
      "Tetapan angin untuk peta",
    ],
  },
} as const;

describe.each(["en", "bm"] as const)("the information pages in %s", (lang) => {
  beforeEach(() => localStorage.setItem("jerebu-language", lang));

  it("say on About what the landscape is, what the theme follows and which place comes first", () => {
    render(<About />);
    const { title, facts } = ABOUT[lang];
    expect(screen.getByRole("heading", { level: 1, name: title })).toBeVisible();
    for (const fact of facts) expect(screen.getByRole("main")).toHaveTextContent(fact);
    expect(screen.getByRole("main")).not.toHaveTextContent(/Carbon|banner|sepanduk/i);
  });

  it("keep the two level scales apart on About", () => {
    render(<About />);
    const [live, simulated] = ABOUT[lang].levels.map((name) => screen.getByRole("table", { name }));
    const rows = (table: HTMLElement) =>
      within(table)
        .getAllByRole("row")
        .slice(1)
        .map((row) => row.textContent);
    const words = (scale: string) => {
      const { categories, thresholds } = indexDefinition(scale);
      return categories.map(({ id }, i) => thresholds[i] + levelWord(id, scale, lang));
    };
    expect(within(live).getByRole("columnheader", { name: "AQI" })).toBeVisible();
    expect(rows(live)).toEqual(words("WAQI_AQI"));
    expect(within(simulated).getByRole("columnheader", { name: "IPU" })).toBeVisible();
    expect(rows(simulated)).toEqual(words("MY_IPU"));
  });

  it("credit the sources of the advice, the boundaries and the wind on About", () => {
    const { container } = render(<About />);
    for (const { url } of [ADVICE_SOURCE, MORE_ADVICE])
      expect(container.querySelector(`a[href="${url}"]`)).toBeVisible();
    const credits = screen.getByRole("region", { name: ABOUT[lang].credits });
    expect(credits).toHaveAttribute("id", "credits");
    const links = within(credits)
      .getAllByRole("link")
      .map((link) => link.getAttribute("href"));
    expect(links).toEqual([
      "https://www.openstreetmap.org/copyright",
      "https://opendatacommons.org/licenses/odbl/1-0/",
      "/data/malaysia-regions.geojson",
      "https://open-meteo.com/",
      "https://www.ecmwf.int/",
      "https://creativecommons.org/licenses/by/4.0/",
      "/licenses/mapcn-MIT.txt",
      "/licenses/maplibre-BSD.txt",
      "/licenses/barlow-OFL.txt",
      "/licenses/ibm-plex-sans-OFL.txt",
      "/licenses/lucide-LICENSE.txt",
    ]);
    // The history tile links to it.
    expect(container.querySelector("#history")).toBeVisible();
  });

  it("say on Privacy what is known about the location and what is kept", () => {
    render(<Privacy />);
    const main = screen.getByRole("main");
    for (const fact of PRIVACY[lang].facts) expect(main).toHaveTextContent(fact);
    expect(
      within(main)
        .getAllByRole("listitem")
        .map((item) => item.textContent),
    ).toEqual(expect.arrayContaining([...PRIVACY[lang].stored]));
    expect(main).not.toHaveTextContent("Location is requested only when you choose Near Me");
    expect(main).not.toHaveTextContent("Lokasi hanya diminta apabila anda memilih Berdekatan saya");
  });

  it.each([
    ["About", <About key="about" supportAvailable />],
    ["Privacy", <Privacy key="privacy" />],
    ["Support", <SupportPage key="support" available />],
  ])("give %s headings in order, and name every link that opens a new tab", (_, page) => {
    render(page);
    const levels = screen.getAllByRole("heading").map(({ tagName }) => Number(tagName[1]));
    expect(levels[0]).toBe(1);
    expect(levels.filter((level) => level === 1)).toHaveLength(1);
    levels.slice(1).forEach((level, i) => expect(level - levels[i]).toBeLessThanOrEqual(1));
    for (const link of screen.getAllByRole("link"))
      if (link.getAttribute("target") === "_blank")
        expect(link).toHaveAccessibleName(lang === "bm" ? /\(tab baharu\)$/ : /\(new tab\)$/);
  });

  it.each([true, false])("lead back from Support to Home when it is available: %s", (available) => {
    render(<SupportPage available={available} />);
    expect(
      screen.getByRole("link", { name: lang === "bm" ? "Kembali ke Utama" : "Back to Home" }),
    ).toHaveAttribute("href", "/");
    expect(screen.getByRole("main")).not.toHaveTextContent(/0[12] \//);
  });
});
