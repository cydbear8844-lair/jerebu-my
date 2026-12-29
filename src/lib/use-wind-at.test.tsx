// @vitest-environment jsdom
import { act, cleanup, renderHook, waitFor } from "@testing-library/react";
import { Suspense, type ReactNode } from "react";
import { afterEach, beforeEach, expect, it, vi } from "vitest";
import { SnapshotGate } from "@/components/snapshot-gate";
import { testSnapshot } from "@/components/test-snapshots";
import type { Snapshot } from "./types";
import { useWindAt } from "./use-wind-at";
import { createDemoWindField, describeWind, sampleWind, type WindField } from "./wind";

vi.mock("next/navigation", () => ({ useRouter: () => ({ refresh: vi.fn() }) }));

const KL: [number, number] = [101.69, 3.14];
const KUCHING: [number, number] = [110.3, 1.5];
const HOUR = Date.parse("2026-09-01T00:00:00.000Z");
// Answers last for the whole visit, so every test asks about hours of its own.
let hours = 0;
let at: string;
const time = (minutes: number) => new Date(Date.parse(at) + minutes * 60_000).toISOString();
const demoField = (time: string) => createDemoWindField(time)!;
const liveField = (time: string): WindField => ({ ...demoField(time), source: "open-meteo" });

type Reply = (response: Response) => void;
let replies: Reply[];
let fetcher: ReturnType<typeof vi.fn<(url: string, init?: RequestInit) => Promise<Response>>>;
const query = (call: number) =>
  new URL(fetcher.mock.calls[call][0], "http://localhost").searchParams;
const answer = (call: number, body: unknown, status = 200) =>
  act(async () => replies[call](Response.json(body, { status })));

type Props = { coordinates?: [number, number]; at?: string; enabled?: boolean };
const useWind = ({ coordinates = KL, at: asked = at, enabled = true }: Props) =>
  useWindAt(coordinates, asked, enabled);
async function use(props: Props = {}, mode: Snapshot["mode"] = "live") {
  const promise = Promise.resolve(testSnapshot(mode === "demo" ? "demo" : "live", []));
  const wrapper = ({ children }: { children: ReactNode }) => (
    <Suspense>
      <SnapshotGate promise={promise}>{children}</SnapshotGate>
    </Suspense>
  );
  let hook!: ReturnType<typeof renderHook<ReturnType<typeof useWindAt>, Props>>;
  await act(async () => {
    hook = renderHook(useWind, { wrapper, initialProps: props });
  });
  return hook;
}

beforeEach(() => {
  hours += 3;
  at = new Date(HOUR + hours * 3_600_000 + 12 * 60_000).toISOString();
  replies = [];
  fetcher = vi.fn(() => new Promise<Response>((resolve) => replies.push(resolve)));
  vi.stubGlobal("fetch", fetcher);
});
afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

it("asks for nothing until it is enabled, then gives the wind at the place", async () => {
  const { result, rerender } = await use({ enabled: false });
  expect(result.current).toEqual({ state: "idle" });
  expect(fetcher).not.toHaveBeenCalled();
  rerender({ enabled: true });
  expect(result.current).toEqual({ state: "loading" });
  expect(fetcher).toHaveBeenCalledTimes(1);
  await answer(0, liveField(at));
  const expected = describeWind(sampleWind(liveField(at), ...KL)!);
  expect(result.current).toEqual({ state: "ready", validAt: liveField(at).validAt, ...expected });
});

it("asks for real wind in live mode and simulated wind in demo mode", async () => {
  await use();
  expect(query(0).get("source")).toBe("open-meteo");
  expect(query(0).get("at")).toBe(liveField(at).validAt);
  cleanup();
  const { result } = await use({}, "demo");
  expect(query(1).get("source")).toBe("demo");
  await answer(1, demoField(at));
  expect(result.current.state).toBe("ready");
});

it("makes one request for two places that start together in the same hour", async () => {
  const first = await use();
  const second = await use({ coordinates: KUCHING, at: time(20) });
  expect(fetcher).toHaveBeenCalledTimes(1);
  await answer(0, liveField(at));
  expect(first.result.current.state).toBe("ready");
  expect(second.result.current.state).toBe("ready");
  expect(second.result.current.speedKmh).not.toBe(first.result.current.speedKmh);
});

it("keeps the answer for the visit, and asks again for another hour", async () => {
  const first = await use();
  await answer(0, liveField(at));
  first.unmount();
  const { result, rerender } = await use({ coordinates: KUCHING });
  expect(result.current.state).toBe("ready");
  expect(fetcher).toHaveBeenCalledTimes(1);
  rerender({ at: time(60) });
  expect(result.current).toEqual({ state: "loading" });
  expect(fetcher).toHaveBeenCalledTimes(2);
});

it("carries on for one user when another leaves or is turned off", async () => {
  const first = await use();
  const second = await use();
  const third = await use();
  first.unmount();
  second.rerender({ enabled: false });
  expect(fetcher.mock.calls[0][1]?.signal?.aborted ?? false).toBe(false);
  await answer(0, liveField(at));
  expect(second.result.current).toEqual({ state: "idle" });
  expect(third.result.current.state).toBe("ready");
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("does not repeat a failure while looking around, but tries again after a refresh", async () => {
  const { result, rerender } = await use();
  await answer(0, { error: "Wind request budget reached. Try again later." }, 503);
  expect(result.current).toEqual({ state: "unavailable" });
  rerender({ coordinates: KUCHING });
  rerender({ enabled: false });
  rerender({ enabled: true });
  cleanup();
  const again = await use({ coordinates: KUCHING });
  expect(again.result.current).toEqual({ state: "unavailable" });
  expect(fetcher).toHaveBeenCalledTimes(1);
  again.rerender({ at: time(5) });
  expect(again.result.current).toEqual({ state: "loading" });
  expect(fetcher).toHaveBeenCalledTimes(2);
  await answer(1, liveField(at));
  expect(again.result.current.state).toBe("ready");
});

it("tells everyone who was waiting when a shared request fails", async () => {
  const first = await use();
  const second = await use({ at: time(5) });
  await answer(0, {}, 500);
  expect(first.result.current).toEqual({ state: "unavailable" });
  expect(second.result.current).toEqual({ state: "unavailable" });
  expect(fetcher).toHaveBeenCalledTimes(1);
});

it("never shows wind for another hour or from another source", async () => {
  const wrongHour = await use();
  await answer(0, liveField(time(60)));
  expect(wrongHour.result.current).toEqual({ state: "unavailable" });
  const wrongSource = await use({ at: time(60) });
  await answer(1, demoField(time(60)));
  expect(wrongSource.result.current).toEqual({ state: "unavailable" });
});

it("is unavailable when the connection fails, the time is not a time, or there is no value here", async () => {
  fetcher.mockRejectedValueOnce(new TypeError("Failed to fetch"));
  const offline = await use();
  await waitFor(() => expect(offline.result.current).toEqual({ state: "unavailable" }));
  const noTime = await use({ at: "soon" });
  expect(noTime.result.current).toEqual({ state: "unavailable" });
  expect(fetcher).toHaveBeenCalledTimes(1);
  const field = liveField(time(60));
  const gap = await use({ at: time(60) });
  await answer(0, { ...field, valid: field.valid.map(() => false) });
  expect(gap.result.current).toEqual({ state: "unavailable" });
});

it("treats no wind as a value", async () => {
  const { result } = await use();
  await answer(0, { ...createDemoWindField(at, "calm")!, source: "open-meteo" });
  expect(result.current).toMatchObject({ state: "ready", speedKmh: 0, directionFromDegrees: null });
});
