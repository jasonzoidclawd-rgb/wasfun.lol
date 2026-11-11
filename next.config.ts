import createNextIntlPlugin from "next-intl/plugin";
import type { NextConfig } from "next";

const withNextIntl = createNextIntlPlugin("./src/i18n/request.ts");

const nextConfig: NextConfig = {
  outputFileTracingRoot: process.cwd(),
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
