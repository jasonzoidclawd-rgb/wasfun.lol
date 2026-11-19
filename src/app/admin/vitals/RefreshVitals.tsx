"use client";

import { useEffect, useTransition } from "react";
import { useRouter } from "next/navigation";
import { copy } from "./copy";

export function RefreshVitals() {
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  useEffect(() => {
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refresh, 120_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router]);
  return <button type="button" className="cursor-pointer underline" disabled={pending}
    onClick={() => startTransition(() => router.refresh())}>{pending ? copy.refreshing : copy.refresh}</button>;
}
