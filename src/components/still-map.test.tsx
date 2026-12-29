// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import "@testing-library/jest-dom/vitest";
import { execFileSync } from "node:child_process";
import { readFileSync, statSync } from "node:fs";
import { afterEach, describe, expect, it } from "vitest";
import { REGIONS } from "@/lib/regions";
import { StillMap } from "./still-map";
import shapes from "./still-map-shapes.json";
import { hoursBefore, testSnapshot } from "./test-snapshots";

const TINY = ["kuala-lumpur", "labuan", "putrajaya"];
const snapshot = testSnapshot("live", [
  ["Cheras", "kuala-lumpur", 125],
  ["Klang", "selangor", 0],
  ["Ipoh", "perak", 81, hoursBefore(5)],
]);
const parts = (region: string) =>
  [...screen.getByTestId("still-map").querySelectorAll(`[data-region="${region}"]`)] as Element[];

afterEach(cleanup);

describe("the shapes", () => {
  it("cover all 16 regions in a small file", () => {
    expect(Object.keys(shapes.regions).sort()).toEqual(REGIONS.map((r) => r.id).sort());
    for (const path of Object.values(shapes.regions)) expect(path).toMatch(/^M\d+ \d+L.+Z$/);
    expect(statSync("src/components/still-map-shapes.json").size).toBeLessThanOrEqual(40 * 1024);
  });

  it("have a marker for the three regions too small to see", () => {
    expect(Object.keys(shapes.markers).sort()).toEqual(TINY);
  });

  it("keep Penang Island and Langkawi, and count no hole as an island", () => {
    const outlines = (id: keyof typeof shapes.regions) => shapes.regions[id].match(/M/g)?.length;
    expect(outlines("pulau-pinang")).toBe(2);
    expect(outlines("kedah")).toBe(2);
    // Kuala Lumpur and Putrajaya are holes in Selangor.
    expect(outlines("selangor")).toBe(1);
  });

  it("are what the script draws from the boundary file, under the same licence", () => {
    expect(() =>
      execFileSync(process.execPath, ["scripts/build-still-map.mjs", "--check"]),
    ).not.toThrow();
    const source = JSON.parse(readFileSync("public/data/malaysia-regions.geojson", "utf8"));
    expect(shapes.license).toBe(source.license);
    expect(shapes.attribution).toContain("OpenStreetMap contributors");
  });
});

describe("StillMap", () => {
  it("gives every region its level, with zero as a reading and an old one as none", () => {
    render(<StillMap snapshot={snapshot} />);
    const levels = Object.fromEntries(
      REGIONS.map(({ id }) => [id, parts(id).map((part) => part.getAttribute("data-level"))]),
    );
    expect(levels["kuala-lumpur"]).toEqual(["sensitive", "sensitive"]);
    expect(levels.selangor).toEqual(["good"]);
    expect(levels.perak).toEqual(["none"]);
    expect(levels.johor).toEqual(["none"]);
    for (const { id } of REGIONS) expect(parts(id)).toHaveLength(TINY.includes(id) ? 2 : 1);
  });

  it("marks the current region, and none without one", () => {
    const { rerender } = render(<StillMap snapshot={snapshot} currentId="putrajaya" />);
    const current = () =>
      [...screen.getByTestId("still-map").querySelectorAll("[data-current]")].map((part) =>
        part.getAttribute("data-region"),
      );
    expect(new Set(current())).toEqual(new Set(["putrajaya"]));
    rerender(<StillMap snapshot={snapshot} />);
    expect(current()).toEqual([]);
  });

  const drawn = () =>
    [...screen.getByTestId("still-map").querySelectorAll("path.still-region")].map((path) =>
      path.getAttribute("data-region"),
    );

  it.each([undefined, "selangor", "kuala-lumpur", "putrajaya", "pulau-pinang"])(
    "covers no territory inside Selangor when the current region is %s",
    (currentId) => {
      render(<StillMap snapshot={snapshot} currentId={currentId} />);
      const order = drawn();
      expect(order).toHaveLength(16);
      expect(order.indexOf("kuala-lumpur")).toBeGreaterThan(order.indexOf("selangor"));
      expect(order.indexOf("putrajaya")).toBeGreaterThan(order.indexOf("selangor"));
    },
  );

  it.each([
    ["selangor", ["kuala-lumpur", "labuan", "putrajaya"]],
    ["pulau-pinang", ["kuala-lumpur", "labuan", "putrajaya"]],
    ["kuala-lumpur", []],
  ])("draws %s above its neighbours, so that they do not cover its outline", (id, above) => {
    render(<StillMap snapshot={snapshot} currentId={id} />);
    const order = drawn();
    expect(order.slice(order.indexOf(id) + 1)).toEqual(above);
  });

  it.each([
    ["selangor", "good"],
    ["kuala-lumpur", "sensitive"],
    ["perak", "none"],
  ])("gives only %s its level when the map is about that region", (id, level) => {
    render(<StillMap snapshot={snapshot} currentId={id} />);
    for (const region of REGIONS)
      expect(new Set(parts(region.id).map((part) => part.getAttribute("data-level")))).toEqual(
        new Set([region.id === id ? level : null]),
      );
    const css = readFileSync("src/components/still-map.css", "utf8");
    expect(css).toMatch(
      /\.still-region:not\(\[data-level\]\),\s*\.still-marker:not\(\[data-level\]\) circle \{\s*fill: var\(--land\);/,
    );
  });

  it("keeps a band between the outline and the region's own colour, which can be as light", () => {
    render(<StillMap snapshot={snapshot} currentId="kuala-lumpur" />);
    const [shape, marker] = parts("kuala-lumpur");
    expect(shape.previousElementSibling).toHaveClass("still-outline");
    expect(shape.previousElementSibling).toHaveAttribute("d", shape.getAttribute("d"));
    const circles = marker.querySelectorAll("circle");
    expect(circles).toHaveLength(2);
    expect(circles[0]).toHaveClass("still-outline");
    expect(circles[0].getAttribute("cx")).toBe(circles[1].getAttribute("cx"));
    expect(document.querySelectorAll(".still-outline")).toHaveLength(2);
    const css = readFileSync("src/components/still-map.css", "utf8");
    const rule = (selector: string) => css.slice(css.indexOf(`${selector} {`)).split("}")[0];
    const width = (text: string) => Number(/stroke-width: ([\d.]+)px/.exec(text)?.[1]);
    const [outline, band] = [
      rule(".still-outline"),
      rule(".still-marker[data-current] .still-dot"),
    ];
    expect(outline).toContain("stroke: var(--ink);");
    expect(band).toContain("stroke: var(--tile);");
    expect(band).toContain("paint-order: stroke;");
    // Each shows half of its width outside the shape: at least 2px of outline beyond the band.
    expect((width(outline) - width(band)) / 2).toBeGreaterThanOrEqual(2);
    cleanup();
    render(<StillMap snapshot={snapshot} />);
    expect(document.querySelector(".still-outline")).toBeNull();
  });

  it("is decoration for assistive technology", () => {
    render(<StillMap snapshot={snapshot} />);
    expect(screen.getByTestId("still-map")).toHaveAttribute("aria-hidden", "true");
  });
});
