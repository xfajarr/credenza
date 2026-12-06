import type { NextConfig } from "next";

const nextConfig: NextConfig = {
  // Static export: hosted on S3 + CloudFront (see .github/workflows/deploy-web.yml).
  output: "export",
  images: { unoptimized: true },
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
