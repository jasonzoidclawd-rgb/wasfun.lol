import { useCallback, useEffect, useReducer, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { emit, listen } from "@tauri-apps/api/event";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { check } from "@tauri-apps/plugin-updater";
import { useCollectorStatus } from "../collector/CollectorStatus";
import {
  CHECK_FOR_UPDATES_EVENT,
  GAME_DETECTION_EVENT,
  INITIAL_UPDATE_STATE,
  SETTINGS_CHANGED_EVENT,
  clientStatus,
  displayModeStatus,
  collectorStatus,
  errorMessage,
  exportedTodayText,
  gameStatus,
  overlayStatus,
  updateBusy,
  updateReducer,
  updateStateText,
  type AppInfo,
  type AppSettings,
  type DisplayMode,
  type GameDetection,
  type StatusLine,
} from "./mainWindow";
import { installUpdate, runUpdateCheck } from "./updater";
import "./main.css";

type UpdateHandle = Awaited<ReturnType<typeof check>>;

const SITE_URL = "https://wasfun.lol";
const NOOP_STATUS = () => {};

function StatusRow({ label, line }: { label: string; line: StatusLine }) {
  return (
    <div className="mw-status-row">
      <span className="mw-status-label">{label}</span>
      <span className={`mw-status-value tone-${line.tone}`}>{line.text}</span>
    </div>
  );
}

interface ToggleProps {
  id: string;
  label: string;
  checked: boolean;
  disabled?: boolean;
  onChange: (next: boolean) => void;
}

function Toggle({ id, label, checked, disabled, onChange }: ToggleProps) {
  return (
    <label className="mw-toggle" htmlFor={id}>
      <span>{label}</span>
      <input
        id={id}
        type="checkbox"
        role="switch"
        aria-checked={checked}
        checked={checked}
        disabled={disabled}
        onChange={(event) => onChange(event.target.checked)}
      />
      <span className="mw-switch" aria-hidden="true" />
    </label>
  );
}

export function MainWindow() {
  const [appInfo, setAppInfo] = useState<AppInfo | null>(null);
  const [settings, setSettings] = useState<AppSettings | null>(null);
  const [settingsError, setSettingsError] = useState<string | null>(null);
  const [detection, setDetection] = useState<GameDetection | null>(null);
  const [displayMode, setDisplayMode] = useState<DisplayMode | null>(null);
  const [updateState, dispatch] = useReducer(updateReducer, INITIAL_UPDATE_STATE);
  const updateHandleRef = useRef<UpdateHandle>(null);
  const autoCheckedRef = useRef(false);
  const { status: collector, setPaused } = useCollectorStatus(NOOP_STATUS, { poll: false });

  useEffect(() => {
    let cancelled = false;
    invoke<AppInfo>("get_app_info")
      .then((info) => { if (!cancelled) setAppInfo(info); })
      .catch(() => {});
    invoke<AppSettings>("get_settings")
      .then((next) => { if (!cancelled) setSettings(next); })
      .catch((error) => {
        if (!cancelled) setSettingsError(errorMessage(error, "settings unavailable"));
      });
    invoke<GameDetection>("get_game_detection")
      .then((next) => { if (!cancelled) setDetection(next); })
      .catch(() => {});
    return () => { cancelled = true; };
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listen<GameDetection>(GAME_DETECTION_EVENT, (event) => {
      setDetection(event.payload);
    }).then((fn) => {
      if (disposed) fn(); else unlisten = fn;
    });
    return () => { disposed = true; unlisten?.(); };
  }, []);

  // League's display mode can change between games, so read it again whenever
  // the client or game phase changes.
  const detectionPhase = detection?.phase;
  useEffect(() => {
    let cancelled = false;
    invoke<DisplayMode>("get_display_mode")
      .then((mode) => { if (!cancelled) setDisplayMode(mode); })
      .catch(() => { if (!cancelled) setDisplayMode("unknown"); });
    return () => { cancelled = true; };
  }, [detectionPhase]);

  const checkForUpdates = useCallback(async () => {
    updateHandleRef.current = await runUpdateCheck(dispatch);
  }, []);

  useEffect(() => {
    let disposed = false;
    let unlisten: (() => void) | null = null;
    void listen(CHECK_FOR_UPDATES_EVENT, () => { void checkForUpdates(); }).then((fn) => {
      if (disposed) fn(); else unlisten = fn;
    });
    return () => { disposed = true; unlisten?.(); };
  }, [checkForUpdates]);

  useEffect(() => {
    if (!settings || autoCheckedRef.current) return;
    autoCheckedRef.current = true;
    if (settings.auto_check_updates) void checkForUpdates();
  }, [settings, checkForUpdates]);

  const saveSettings = useCallback(async (patch: Partial<AppSettings>) => {
    if (!settings) return;
    const optimistic = { ...settings, ...patch };
    setSettings(optimistic);
    try {
      const saved = await invoke<AppSettings>("set_settings", { settings: optimistic });
      setSettings(saved);
      setSettingsError(null);
      await emit(SETTINGS_CHANGED_EVENT, saved);
    } catch (error) {
      setSettings(settings);
      setSettingsError(errorMessage(error, "could not save settings"));
    }
  }, [settings]);

  const install = useCallback(() => {
    void installUpdate(updateHandleRef.current, dispatch);
  }, []);

  const busy = updateBusy(updateState);
  const updateText = updateStateText(updateState);
  const exported = exportedTodayText(collector);

  return (
    <main className="mw-root">
      <header className="mw-brand">
        <img src="/icon.png" alt="" className="mw-brand-icon" />
        <span className="mw-brand-name">wasfun.lol</span>
        <span className="mw-brand-version">{appInfo ? `v${appInfo.version}` : ""}</span>
      </header>

      <section className="mw-card" aria-label="Status">
        <h2 className="mw-card-title">Status</h2>
        <StatusRow label="League client" line={clientStatus(detection)} />
        <StatusRow label="Game" line={gameStatus(detection)} />
        <StatusRow label="Overlay" line={overlayStatus(settings, detection)} />
        <StatusRow label="Screen mode" line={displayModeStatus(displayMode)} />
      </section>

      <section className="mw-card" aria-label="Settings">
        <h2 className="mw-card-title">Settings</h2>
        <Toggle
          id="setting-popup"
          label="Show popup when a Mayhem game is detected"
          checked={settings?.show_popup_on_detection ?? true}
          disabled={!settings}
          onChange={(next) => void saveSettings({ show_popup_on_detection: next })}
        />
        <Toggle
          id="setting-overlay"
          label="Overlay enabled"
          checked={settings?.overlay_enabled ?? true}
          disabled={!settings}
          onChange={(next) => void saveSettings({ overlay_enabled: next })}
        />
        <Toggle
          id="setting-updates"
          label="Check for updates automatically"
          checked={settings?.auto_check_updates ?? true}
          disabled={!settings}
          onChange={(next) => void saveSettings({ auto_check_updates: next })}
        />
        {settingsError && <p className="mw-error">{settingsError}</p>}
      </section>

      <section className="mw-card" aria-label="Collector">
        <h2 className="mw-card-title">Member collector</h2>
        <StatusRow label="Collection" line={collectorStatus(collector)} />
        {exported && <p className="mw-sub">{exported}</p>}
        {collector?.lastError && <p className="mw-error">{collector.lastError}</p>}
        {collector?.consent === "accepted" && (
          <button
            type="button"
            className="mw-button secondary"
            onClick={() => void setPaused(!collector.paused)}
          >
            {collector.paused ? "Resume collection" : "Pause collection"}
          </button>
        )}
      </section>

      <section className="mw-card" aria-label="Updates">
        <h2 className="mw-card-title">Updates</h2>
        <div className="mw-update-row">
          <span className={`mw-update-text${updateState.status === "error" ? " tone-error" : ""}`}>
            {updateText}
          </span>
          {updateState.status === "available" ? (
            <button type="button" className="mw-button" onClick={install}>
              Install
            </button>
          ) : (
            <button
              type="button"
              className="mw-button secondary"
              disabled={busy}
              onClick={() => void checkForUpdates()}
            >
              Check for updates
            </button>
          )}
        </div>
        {updateState.status === "downloading" && (
          <progress
            className="mw-progress"
            max={updateState.total ?? undefined}
            value={updateState.total ? updateState.downloaded : undefined}
          />
        )}
      </section>

      <footer className="mw-footer">
        <p>Statistics: ARAMGG · arammayhem.com · Game data: Riot Data Dragon</p>
        <button type="button" className="mw-link" onClick={() => void openUrl(SITE_URL)}>
          wasfun.lol
        </button>
      </footer>
    </main>
  );
}
