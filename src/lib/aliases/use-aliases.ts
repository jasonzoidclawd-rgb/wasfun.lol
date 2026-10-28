"use client";

import { useEffect, useState } from "react";
import { useLocale } from "next-intl";
import { EMPTY_ALIASES, type AliasFile } from "@/lib/aliases/entity-aliases";

const requests = new Map<string, Promise<AliasFile>>();

export function fetchAliases(locale: string): Promise<AliasFile> {
  let request = requests.get(locale);
  if (!request) {
    request = fetch(`/data/aliases/${encodeURIComponent(locale)}.json`)
      .then((r) => (r.ok ? (r.json() as Promise<AliasFile>) : EMPTY_ALIASES))
      .then((data) => ({ ...EMPTY_ALIASES, ...data }))
      .catch(() => {
        requests.delete(locale); // a failed load retries on the next mount
        return EMPTY_ALIASES;
      });
    requests.set(locale, request);
  }
  return request;
}

/**
 * The page language's alias file for search boxes, loaded once per language
 * and shared. Nothing is fetched until `enabled` (the visitor has typed a
 * query), and it is empty until it arrives, so a search matches names first.
 */
export function useEntityAliases(enabled: boolean): AliasFile {
  const locale = useLocale();
  const [aliases, setAliases] = useState<AliasFile>(EMPTY_ALIASES);
  useEffect(() => {
    if (!enabled) return;
    let live = true;
    fetchAliases(locale).then((data) => {
      if (live) setAliases(data);
    });
    return () => {
      live = false;
    };
  }, [locale, enabled]);
  return aliases;
}
