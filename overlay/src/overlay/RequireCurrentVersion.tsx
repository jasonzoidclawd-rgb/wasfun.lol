import { useEffect, useState, type ReactNode } from "react";
import { invoke, isTauri } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";

type Status = "checking" | "required" | "unavailable" | "current" | "store";

export function RequireCurrentVersion({ children }: { children: ReactNode }) {
  const [status, setStatus] = useState<Status>(isTauri() ? "checking" : "current");
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!isTauri()) return;
    let active = true;
    const refresh = () => invoke<Status>("overlay_version_status").then(
      (value) => { if (active) setStatus(value); },
      () => { if (active) setStatus("unavailable"); },
    );
    void refresh();
    const timer = setInterval(refresh, 1000);
    return () => { active = false; clearInterval(timer); };
  }, []);

  if (status === "current") return children;

  async function install() {
    setBusy(true);
    setMessage("Checking for a signed update…");
    try {
      await invoke("install_required_overlay");
      await relaunch();
    } catch {
      setMessage("Could not install the signed update. Retry or reinstall from wasfun.lol/overlay.");
    } finally {
      setBusy(false);
    }
  }

  return (
    <main style={{ background: "#111723", color: "white", padding: 24, minHeight: "100vh", fontFamily: "system-ui" }}>
      <h1>{status === "checking" ? "Checking overlay version…" : "Overlay update required"}</h1>
      {status === "store" ? (
        <p>Open Microsoft Store → Library → Get updates. This build cannot verify the current Store version.</p>
      ) : (
        <>
          <p>{status === "unavailable" ? "Could not confirm the latest version. Reconnect, then choose Check for updates in the tray." : "Overlay features are paused until this copy is current."}</p>
          {status !== "checking" && <button type="button" disabled={busy} onClick={() => void install()}>
            I’ve closed League. Install signed update
          </button>}
          <p>Manual download: wasfun.lol/overlay</p>
        </>
      )}
      <p role="status">{message}</p>
    </main>
  );
}
