import type { NextConfig } from "next";

const raw = process.env.NEXT_PUBLIC_BASE_PATH?.trim();
const basePath = !raw
  ? "/signoff-desk"
  : raw === "/"
    ? ""
    : (raw.startsWith("/") ? raw : `/${raw}`).replace(/\/+$/, "");

/**
 * Every page is prerendered at build time from `@signoff-desk/core` and `evals/results/`.
 * No backend or model calls at runtime. Served under `/signoff-desk`; set `NEXT_PUBLIC_BASE_PATH=/`
 * for root hosting. `STATIC_EXPORT=1 pnpm -s build` writes plain static files to `apps/web/out`.
 */
const nextConfig: NextConfig = {
  basePath,
  trailingSlash: true,
  ...(process.env.STATIC_EXPORT ? { output: "export" as const } : {}),
  env: { BASE_PATH: basePath },
  reactStrictMode: true,
  poweredByHeader: false,
  transpilePackages: ["@signoff-desk/core"],
  outputFileTracingRoot: new URL("../..", import.meta.url).pathname,
};

export default nextConfig;
