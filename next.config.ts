import type { NextConfig } from "next";
import { execSync } from "node:child_process";
import { PHASE_PRODUCTION_SERVER } from "next/constants";

/**
 * One id per build, fixed here once and inlined into the bundles, so every replica and every restart of one build agree
 * (the service worker's version, src/app/sw.js/route.ts): Railway's commit, else the git commit, else the moment of the build.
 */
function buildId(): string {
  const given = process.env.RAILWAY_GIT_COMMIT_SHA ?? process.env.NEXT_PUBLIC_BUILD;
  if (given) return given.slice(0, 12);
  try { return execSync("git rev-parse --short=12 HEAD", { stdio: ["ignore", "pipe", "ignore"] }).toString().trim(); } catch { return String(Date.now()); }
}

/*
 * A private family app, still: never framed, no referrer past the origin, the camera and location only for ourselves,
 * every visit over https once a browser has seen us (security items 10 and 11). HSTS is a year since 14 Dec 2026 (the
 * owner's 9-A, after two weeks of report-only screens); no includeSubDomains, and never `preload` without the owner's
 * say-so. The full
 * Content-Security-Policy, with a per-request nonce, is set in src/proxy.ts (report-only first); frame-ancestors stays
 * here as an enforcing header so framing is refused from day one.
 */
const securityHeaders = [
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
  { key: "Content-Security-Policy", value: "frame-ancestors 'none'" },
  { key: "X-Frame-Options", value: "DENY" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Permissions-Policy", value: "camera=(self), microphone=(), geolocation=(self)" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  // Every response, photos and API answers included: nothing of the closet is indexed or shown in a search result.
  { key: "X-Robots-Tag", value: "noindex, nofollow" },
];

const nextConfig: NextConfig = {
  turbopack: {
    rules: {
      "*.css": {
        loaders: ["@tailwindcss/turbopack"],
        as: "*.css",
      },
    },
  },
  // argon2 and pg are native/node-only; keep them out of the bundler.
  serverExternalPackages: ["argon2", "pg", "@prisma/adapter-pg", "sharp"],
  poweredByHeader: false,
  // A check-in selfie goes through a server action; the phone shrinks it first, and a browser that cannot still fits (review D 4.1).
  experimental: { serverActions: { bodySizeLimit: "6mb" } },
  env: { NEXT_PUBLIC_BUILD: buildId() },
  async headers() {
    return [{ source: "/(.*)", headers: securityHeaders }];
  },
};

export default function config(phase: string): NextConfig {
  // APP_URL unset in production sends every reset and invite link to localhost. Say so where the logs are read, loudly, and keep serving.
  if (phase === PHASE_PRODUCTION_SERVER && !process.env.APP_URL) {
    console.error("[config] APP_URL is not set: password-reset and invite links will point at http://localhost:3000. Set APP_URL to the public address.");
  }
  return nextConfig;
}
