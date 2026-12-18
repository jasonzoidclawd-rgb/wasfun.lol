"use client";

import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { copy } from "./copy";
import styles from "./vitals.module.css";

export function RefreshVitals() {
  const router = useRouter();
  const [paused, setPaused] = useState(false);
  const [pending, startTransition] = useTransition();

  useEffect(() => {
    if (paused) return;
    const refresh = () => {
      if (document.visibilityState === "visible") router.refresh();
    };
    const timer = window.setInterval(refresh, 120_000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [router, paused]);

  const handleManual = () => {
    startTransition(async () => {
      await fetch("/api/admin/vitals", { method: "POST", credentials: "same-origin" }).catch(() => {});
      router.refresh();
    });
  };

  return (
    <span className={styles.refreshControls}>
      <button type="button" className={styles.controlButton} disabled={pending} onClick={handleManual}>
        {pending ? copy.refreshing : copy.refresh}
      </button>
      <button
        type="button"
        className={styles.controlButton}
        aria-pressed={paused}
        onClick={() => setPaused((p) => !p)}
      >
        {paused ? "Paused" : "Auto 2m"}
      </button>
    </span>
  );
}
