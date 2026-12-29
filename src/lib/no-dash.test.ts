import { readdirSync, readFileSync } from "node:fs";
import path from "node:path";
import { expect, it } from "vitest";

// src/components/ui holds vendored code whose comments use the character.
const vendored = path.join("src", "components", "ui");

it("shows words, never an em dash, where a value is missing", () => {
  const files = readdirSync("src", { recursive: true, encoding: "utf8" })
    .map((file) => path.join("src", file))
    .filter((file) => /\.(tsx?|css|json)$/.test(file) && !file.startsWith(vendored));
  expect(files.length).toBeGreaterThan(50);
  const dash = String.fromCharCode(0x2014);
  expect(files.filter((file) => readFileSync(file, "utf8").includes(dash))).toEqual([]);
  // It reads every file, which takes a busy machine longer than the usual 5 seconds.
}, 30_000);
