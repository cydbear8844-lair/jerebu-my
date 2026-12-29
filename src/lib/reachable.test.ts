import { readFileSync } from "node:fs";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { ONLINE_TEXT, siteReachable } from "./reachable";

const fetchMock = vi.fn<typeof fetch>();
beforeEach(() => vi.stubGlobal("fetch", fetchMock));
afterEach(() => {
  fetchMock.mockReset();
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

it("expects exactly what the static file holds", () => {
  expect(readFileSync("public/online.txt", "utf8").trim()).toBe(ONLINE_TEXT);
});

it.each([ONLINE_TEXT, `${ONLINE_TEXT}\n`, `${ONLINE_TEXT}\r\n`])(
  "accepts the file's own text (%j)",
  async (text) => {
    fetchMock.mockResolvedValue(new Response(text));
    expect(await siteReachable()).toBe(true);
  },
);

it("asks this site for the file, never a cached copy or a redirect", async () => {
  fetchMock.mockResolvedValue(new Response(ONLINE_TEXT));
  await siteReachable();
  expect(fetchMock).toHaveBeenCalledExactlyOnceWith("/online.txt", {
    cache: "no-store",
    redirect: "error",
    signal: expect.any(AbortSignal),
  });
});

it.each([
  ["other text", new Response("ok")],
  ["an empty body", new Response("")],
  [
    "a sign-in page with status 200",
    new Response(`<!doctype html><title>Sign in</title><p>${ONLINE_TEXT}</p>`, {
      headers: { "Content-Type": "text/html" },
    }),
  ],
  ["the right text with an error status", new Response(ONLINE_TEXT, { status: 503 })],
])("refuses %s", async (_, response) => {
  fetchMock.mockResolvedValue(response);
  expect(await siteReachable()).toBe(false);
});

it("returns false when the request fails, as a blocked redirect does", async () => {
  fetchMock.mockRejectedValue(new TypeError("Failed to fetch"));
  expect(await siteReachable()).toBe(false);
});

const never = (signal: AbortSignal) =>
  new Promise<never>((_, reject) => {
    signal.addEventListener("abort", () => reject(signal.reason));
  });
it.each([
  ["no answer comes", (signal: AbortSignal) => never(signal)],
  [
    "the answer never finishes",
    async (signal: AbortSignal) => ({ ok: true, text: () => never(signal) }) as unknown as Response,
  ],
])("gives up after five seconds when %s", async (_, answer) => {
  vi.useFakeTimers();
  fetchMock.mockImplementation((_url, init) => answer(init!.signal!));
  let result: boolean | undefined;
  void siteReachable().then((value) => {
    result = value;
  });
  await vi.advanceTimersByTimeAsync(4999);
  expect(result).toBeUndefined();
  await vi.advanceTimersByTimeAsync(1);
  expect(result).toBe(false);
});

it("leaves no timer running after an answer", async () => {
  vi.useFakeTimers();
  fetchMock.mockResolvedValue(new Response(ONLINE_TEXT));
  await siteReachable();
  expect(vi.getTimerCount()).toBe(0);
});
