"use client";

import { useEffect } from "react";
import { markInternalVisitor } from "@/lib/analytics";

/** Only the owner's view renders this: the browser stops reporting to GA4 and Clarity. */
export function MarkInternalVisitor() {
  useEffect(() => { markInternalVisitor(); }, []);
  return null;
}
