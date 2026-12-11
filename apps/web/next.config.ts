import type { NextConfig } from "next";

const config: NextConfig = {
  // The engines package ships TypeScript source; Next compiles it.
  transpilePackages: ["@platform/engines"],
};

export default config;
