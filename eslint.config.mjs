import nextCoreWebVitals from "eslint-config-next/core-web-vitals";
import nextTypescript from "eslint-config-next/typescript";

const eslintConfig = [
  ...nextCoreWebVitals,
  ...nextTypescript,
  {
    files: ["overlay/**/*.{ts,tsx}"],
    rules: {
      "@next/next/no-img-element": "off",
    },
  },
  {
    // Locale-routed pages link through @/i18n/navigation (AGENTS.md). The
    // admin pages are not locale-routed.
    files: ["src/**/*.{ts,tsx}"],
    ignores: ["src/app/admin/**"],
    rules: {
      "no-restricted-imports": [
        "error",
        { paths: [{ name: "next/link", message: "Use Link from @/i18n/navigation so the locale is kept." }] },
      ],
    },
  },
  {
    ignores: [
      "node_modules/**",
      ".next/**",
      "out/**",
      "build/**",
      "overlay/dist/**",
      "overlay/src-tauri/target/**",
      "next-env.d.ts",
      // pstack, vendored third-party code (scripts/vendor_pstack.sh)
      ".claude/**",
    ],
  },
];

export default eslintConfig;
