import { donateEnabled } from "@/lib/plans/flags";

/**
 * Tip-jar hosts the Donate button may point at. Anything else (a typo, an
 * http:// link, a look-alike domain) counts as unset, so the button never
 * sends a visitor somewhere unexpected.
 */
export const DONATE_HOSTS: ReadonlySet<string> = new Set([
  "ko-fi.com",
  "buymeacoffee.com",
  "www.buymeacoffee.com",
  "paypal.me",
  "www.paypal.me",
  "www.paypal.com",
  "github.com", // GitHub Sponsors only, checked below
  "p.ecpay.com.tw", // 綠界 實況主收款 short links
  "payment.ecpay.com.tw",
  "payment.opay.tw", // 歐付寶 實況主收款
]);

/** A cleaned tip-jar link, or null when the value is not an allowed https link. */
export function donateLink(value: string | undefined): string | null {
  const raw = value?.trim();
  if (!raw) return null;
  let url: URL;
  try {
    url = new URL(raw);
  } catch {
    return null;
  }
  if (url.protocol !== "https:" || url.username || url.password || url.port) return null;
  if (!DONATE_HOSTS.has(url.hostname)) return null;
  if (url.hostname === "github.com" && !/^\/sponsors\/[^/]+/.test(url.pathname)) return null;
  if (url.pathname === "/" || url.pathname === "") return null;
  return url.toString();
}

/** The owner's tip jar (owner decision 2026-11-26: he gave this link to turn Donate on). */
export const OWNER_DONATE_URL = "https://ko-fi.com/thanksforyoursupport";

/**
 * Where the Donate button goes, or null to hide it: the owner's Ko-fi unless
 * NEXT_PUBLIC_DONATE_URL names another link (an invalid one hides the button
 * rather than falling back). Both values are inlined at build time
 * (`NEXT_PUBLIC_`), so the button costs no server work per request.
 */
export function donateHref(): string | null {
  if (!donateEnabled()) return null;
  const override = process.env.NEXT_PUBLIC_DONATE_URL?.trim();
  return donateLink(override || OWNER_DONATE_URL);
}
