import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // shared/market.ts is TypeScript source, not a built package.
  transpilePackages: ["@credenza/shared"],
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
};

export default nextConfig;
