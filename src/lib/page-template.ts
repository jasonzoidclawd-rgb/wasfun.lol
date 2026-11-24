import { routing } from "@/i18n/routing";
import registry from "./page-templates.json";

const TEMPLATES: readonly (readonly [string, RegExp])[] = registry.templates.map(([name, pattern]) => [name, new RegExp(pattern)] as const);

export const PAGE_TEMPLATES: readonly string[] = [...TEMPLATES.map(([name]) => name), "other"];

/** The path without its locale prefix, query or trailing slash ("/zh-TW/augments/x/" → "/augments/x"). */
export function pathWithoutLocale(pathname: string): string {
  const parts = pathname.split(/[?#]/)[0].split("/").filter(Boolean);
  if (parts.length > 0 && (routing.locales as readonly string[]).includes(parts[0])) parts.shift();
  return `/${parts.join("/")}`;
}

/** Which page template a path belongs to (src/lib/page-templates.json). */
export function pageTemplate(pathname: string): string {
  const path = pathWithoutLocale(pathname);
  return TEMPLATES.find(([, pattern]) => pattern.test(path))?.[0] ?? "other";
}
