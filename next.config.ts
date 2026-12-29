import type { NextConfig } from "next";

const config: NextConfig = {
  poweredByHeader: false,
  reactStrictMode: true,
  agentRules: false,
  // Before any page renders, so that the old address does not start a reading load.
  async redirects() {
    return [{ source: "/saved", destination: "/places", permanent: true }];
  },
};

export default config;
