import { routing } from "@/i18n/routing";

/**
 * Pages whose server render reads the Supabase session. src/proxy.ts refreshes
 * it only for these (so a rotated refresh token reaches the browser before the
 * page reads it); every other page is pre-rendered and never waits on Supabase.
 */
const SESSION_PAGES = [/^\/account(\/|$)/, /^\/admin(\/|$)/, /^\/membership(\/|$)/, /^\/advisor(\/|$)/, /^\/overlay(\/|$)/, /^\/champions\/[^/]+\/pool$/];

export function readsSession(pathname: string): boolean {
  const locale = routing.locales.find((l) => pathname === `/${l}` || pathname.startsWith(`/${l}/`));
  const path = locale ? pathname.slice(locale.length + 1) || "/" : pathname;
  return SESSION_PAGES.some((page) => page.test(path));
}
