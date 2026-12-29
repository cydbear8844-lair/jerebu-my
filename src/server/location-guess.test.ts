import { afterEach, expect, it, vi } from "vitest";

const mocks = vi.hoisted(() => ({ cloudflare: vi.fn(), headers: vi.fn() }));
vi.mock("server-only", () => ({}));
vi.mock("@opennextjs/cloudflare", () => ({ getCloudflareContext: mocks.cloudflare }));
vi.mock("next/headers", () => ({ headers: mocks.headers }));

afterEach(() => {
  vi.unstubAllEnvs();
  vi.resetAllMocks();
});

function withHeader(value: string | null) {
  mocks.headers.mockResolvedValue(
    new Headers(value === null ? {} : { "x-jerebu-test-region": value }),
  );
}
function noCloudflare() {
  mocks.cloudflare.mockImplementation(() => {
    throw new Error("No Cloudflare context");
  });
}

it("accepts the test header only in demo mode", async () => {
  noCloudflare();
  withHeader("14");
  vi.stubEnv("DATA_MODE", "demo");
  const { guessRegion } = await import("./location-guess");
  expect(await guessRegion()).toBe("kuala-lumpur");
});

it("ignores the test header in live mode", async () => {
  noCloudflare();
  withHeader("14");
  vi.stubEnv("DATA_MODE", "live");
  const { guessRegion } = await import("./location-guess");
  expect(await guessRegion()).toBeNull();
  expect(mocks.headers).not.toHaveBeenCalled();
});

it("reads only country and region code from Cloudflare", async () => {
  withHeader(null);
  vi.stubEnv("DATA_MODE", "live");
  mocks.cloudflare.mockReturnValue({
    cf: { country: "MY", regionCode: "10", city: "Shah Alam", latitude: "3.07" },
  });
  const { guessRegion } = await import("./location-guess");
  expect(await guessRegion()).toBe("selangor");
});

it("gives no guess outside Malaysia or without a Cloudflare context", async () => {
  withHeader(null);
  vi.stubEnv("DATA_MODE", "live");
  mocks.cloudflare.mockReturnValue({ cf: { country: "SG", regionCode: "01" } });
  const { guessRegion } = await import("./location-guess");
  expect(await guessRegion()).toBeNull();
  noCloudflare();
  expect(await guessRegion()).toBeNull();
  mocks.cloudflare.mockReturnValue({});
  expect(await guessRegion()).toBeNull();
});

it("gives no guess when the header is invalid in demo mode", async () => {
  noCloudflare();
  withHeader("99");
  vi.stubEnv("DATA_MODE", "demo");
  const { guessRegion } = await import("./location-guess");
  expect(await guessRegion()).toBeNull();
});
