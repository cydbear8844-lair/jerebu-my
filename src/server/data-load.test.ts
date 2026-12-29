import { afterEach, beforeEach, expect, it, vi } from "vitest";
import type { Snapshot } from "../lib/types";

vi.mock("server-only", () => ({}));
vi.mock("./waqi", async (original) => ({
  ...(await original<typeof import("./waqi")>()),
  fetchWaqiSnapshot: vi.fn(),
}));

import { loadSnapshot } from "./data";
import { fetchWaqiSnapshot, WAQI_HYDRATION_BUDGET_MS, waqiUnavailable } from "./waqi";

const upstream = vi.mocked(fetchWaqiSnapshot);
const never = () => new Promise<Snapshot>(() => {});
const answer = (message: string) => waqiUnavailable(new Date().toISOString(), message);
/** Whether a promise has settled, without waiting for it. */
function watch(promise: Promise<Snapshot>) {
  const seen: { snapshot?: Snapshot } = {};
  void promise.then((snapshot) => (seen.snapshot = snapshot));
  return seen;
}

beforeEach(() => {
  vi.useFakeTimers();
  vi.stubEnv("DATA_MODE", "live");
  vi.stubEnv("WAQI_API_TOKEN", "test-key");
  upstream.mockReset();
});
afterEach(async () => {
  // Leaves no load behind for the next test, nor one of the six a minute.
  await vi.advanceTimersByTimeAsync(120_000);
  vi.useRealTimers();
  vi.unstubAllEnvs();
});

it("answers every caller of a load that never ends, and starts a new one for the next", async () => {
  upstream.mockImplementationOnce(never);
  const first = watch(loadSnapshot());
  await vi.advanceTimersByTimeAsync(15_000);
  const second = watch(loadSnapshot());
  expect(upstream).toHaveBeenCalledTimes(1);

  await vi.advanceTimersByTimeAsync(WAQI_HYDRATION_BUDGET_MS - 15_000);
  // The load's own limit comes first, because it brings the readings that did arrive.
  expect(first.snapshot).toBeUndefined();
  await vi.advanceTimersByTimeAsync(5_000);
  for (const { snapshot } of [first, second])
    expect(snapshot).toMatchObject({
      mode: "live",
      status: "unavailable",
      sourceId: "waqi",
      stations: [],
      observations: [],
    });

  upstream.mockImplementationOnce(async () => answer("New load."));
  expect((await loadSnapshot()).message).toBe("New load.");
  expect(upstream).toHaveBeenCalledTimes(2);
});

it("shares a load that is still young and clears each caller's timer when it ends", async () => {
  let finish!: (snapshot: Snapshot) => void;
  upstream.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  const callers = [loadSnapshot(), loadSnapshot()];
  expect(upstream).toHaveBeenCalledTimes(1);
  expect(vi.getTimerCount()).toBe(2);
  finish(answer("Shared load."));
  for (const snapshot of await Promise.all(callers)) expect(snapshot.message).toBe("Shared load.");
  expect(vi.getTimerCount()).toBe(0);
});

it("does not let an abandoned load that ends late take the place of the new one", async () => {
  let finish!: (snapshot: Snapshot) => void;
  upstream.mockImplementationOnce(() => new Promise((resolve) => (finish = resolve)));
  void loadSnapshot();
  await vi.advanceTimersByTimeAsync(WAQI_HYDRATION_BUDGET_MS + 5_000);
  upstream.mockImplementation(never);
  void loadSnapshot();
  expect(upstream).toHaveBeenCalledTimes(2);
  finish(answer("Too late."));
  await vi.advanceTimersByTimeAsync(0);
  void loadSnapshot();
  expect(upstream).toHaveBeenCalledTimes(2);
});
