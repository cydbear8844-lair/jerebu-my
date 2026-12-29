// @vitest-environment jsdom
import { act, cleanup, render } from "@testing-library/react";
import type { Metadata } from "next";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { TopBar } from "@/components/shell/top-bar";
import { write } from "@/lib/browser-storage";
import { metadata as about } from "@/app/about/page";
import { metadata as map } from "@/app/map/page";
import { metadata as places } from "@/app/places/page";
import { metadata as privacy } from "@/app/privacy/page";
import { metadata as station } from "@/app/station/[stationId]/page";
import { metadata as support } from "@/app/support/page";

const { route } = vi.hoisted(() => ({ route: { path: "/" } }));
vi.mock("server-only", () => ({}));
vi.mock("next/navigation", () => ({ usePathname: () => route.path }));

const MISSING = ["We can't find that page", "Halaman itu tidak ditemui"] as const;
const PAGES: [path: string, en: string, bm: string][] = [
  ["/", "Malaysia air quality", "Kualiti udara Malaysia"],
  ["/map", "Map", "Peta"],
  ["/places", "Places", "Tempat"],
  ["/about", "How this works", "Cara ia berfungsi"],
  ["/privacy", "Privacy", "Privasi"],
  ["/support", "Support this project", "Sokong projek ini"],
  ["/region/pulau-pinang", "Pulau Pinang", "Pulau Pinang"],
  ["/station/cheras", "Station", "Stesen"],
  ["/region/atlantis", ...MISSING],
  ["/nowhere", ...MISSING],
];
/** What Next.js does with a page's own metadata, at a time of its choosing. */
const nextTitle = (title: string) => {
  document.head.replaceChildren(
    Object.assign(document.createElement("title"), { textContent: title }),
  );
};
const settle = () => act(async () => {});

beforeEach(() => localStorage.clear());
afterEach(cleanup);

it.each<[string, Metadata | undefined]>([
  ["/map", map],
  ["/places", places],
  ["/about", about],
  ["/privacy", privacy],
  ["/support", support],
  ["/station/cheras", station],
])("has a title from the server for %s", (path, metadata) => {
  expect(metadata?.title).toBe(PAGES.find(([page]) => page === path)![1]);
});

it.each(PAGES)("names %s in the tab, in the language of the page", async (path, en, bm) => {
  route.path = path;
  nextTitle(`${en} | JEREBU / MY`);
  render(<TopBar />);
  await settle();
  expect(document.title).toBe(`${en} | JEREBU / MY`);
  act(() => write("jerebu-language", "bm"));
  await settle();
  expect(document.title).toBe(`${bm} | JEREBU / MY`);
  act(() => write("jerebu-language", "en"));
  await settle();
  expect(document.title).toBe(`${en} | JEREBU / MY`);
});

it.each(["en", "bm"] as const)("follows the visitor from page to page in %s", async (lang) => {
  localStorage.setItem("jerebu-language", lang);
  const { rerender } = render(<TopBar />);
  for (const [path, en, bm] of [...PAGES, PAGES[0]]) {
    route.path = path;
    rerender(<TopBar />);
    // Next.js can bring its English title after the page.
    await settle();
    nextTitle(`${en} | JEREBU / MY`);
    await settle();
    expect(document.title).toBe(`${lang === "bm" ? bm : en} | JEREBU / MY`);
  }
});
