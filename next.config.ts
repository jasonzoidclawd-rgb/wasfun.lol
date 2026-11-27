import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

// Sent on every response. The 2026-11-27 red-team run found none of these on
// any page, so /account and /admin/vitals could be framed by another site
// (clickjacking). No full CSP: ads, GTM and Clarity load scripts from hosts
// that change, and a wrong list would blank the page; frame-ancestors alone is
// safe. HSTS without includeSubDomains or preload, so it can be undone.
export const SECURITY_HEADERS = [
  { key: "Content-Security-Policy", value: "frame-ancestors 'self'" },
  { key: "X-Frame-Options", value: "SAMEORIGIN" },
  { key: "X-Content-Type-Options", value: "nosniff" },
  { key: "Referrer-Policy", value: "strict-origin-when-cross-origin" },
  { key: "Strict-Transport-Security", value: "max-age=31536000" },
];

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
  poweredByHeader: false,
  async headers() {
    return [{ source: "/:path*", headers: SECURITY_HEADERS }];
  },
  // Seconds a page may take to prerender (default 60). The Mac mini CI runs
  // two site builds at once, and under that load ordinary pages went past 60 s.
  staticPageGenerationTimeout: 180,
  // Type-check only the app during `next build`. Next 16.4 started checking
  // every file in tsconfig.json, test files included, so a type slip in a test
  // would block a production deploy. Tests run under vitest.
  typescript: { tsconfigPath: "tsconfig.build.json" },
  // Allow CommunityDragon champion icons
  images: {
    remotePatterns: [
      {
        protocol: "https" as const,
        hostname: "raw.communitydragon.org",
      },
      {
        protocol: "https" as const,
        hostname: "ddragon.leagueoflegends.com",
      },
      {
        protocol: "https" as const,
        hostname: "arammayhem.com",
      },
      {
        protocol: "https" as const,
        hostname: "pub-2322c7068eed43b08bc0dddf6528d1e2.r2.dev",
      },
    ],
  },
};

export default withNextIntl(nextConfig);
