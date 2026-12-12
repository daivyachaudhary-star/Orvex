import type { NextConfig } from "next";

const config: NextConfig = {
  // The engines package ships TypeScript source; Next compiles it.
  transpilePackages: ["@platform/engines"],
  // Menu photos are shrunk in the browser and capped at 4 MB on the server (Vercel's request limit is 4.5 MB).
  experimental: { serverActions: { bodySizeLimit: "5mb" } },
};

export default config;
