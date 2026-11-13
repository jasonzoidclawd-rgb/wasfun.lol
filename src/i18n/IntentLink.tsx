"use client";

import { useState, type ComponentProps } from "react";
import { Link as BaseLink } from "./navigation-base";
import { prefetchMode } from "./prefetch-mode";

/** The site's Link: locale-aware, and it prefetches on intent only (see prefetchMode). */
export function IntentLink({ prefetch, onMouseEnter, onFocus, onTouchStart, ...props }: ComponentProps<typeof BaseLink>) {
  const [intent, setIntent] = useState(false);
  return (
    <BaseLink
      {...props}
      prefetch={prefetchMode(prefetch, intent)}
      onMouseEnter={(event) => {
        setIntent(true);
        onMouseEnter?.(event);
      }}
      onFocus={(event) => {
        setIntent(true);
        onFocus?.(event);
      }}
      onTouchStart={(event) => {
        setIntent(true);
        onTouchStart?.(event);
      }}
    />
  );
}
