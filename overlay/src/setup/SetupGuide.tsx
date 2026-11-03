import { useMemo } from "react";
import { invoke } from "@tauri-apps/api/core";
import { relaunch } from "@tauri-apps/plugin-process";
import { usePolledCommand } from "../overlay/hooks";
import { platformOf } from "../overlay/status";
import type { CardReading, DisplayMode } from "../overlay/types";
import { problemsOf, setupChecks, type SetupCheck } from "./checks";
import {
  languageLabel,
  pickLanguage,
  STRINGS,
  withLanguage,
  withLanguages,
  type GuideLanguage,
  type GuideStrings,
} from "./strings";
import "./setup.css";

/** The window that lists what stops the overlay and how to fix it; it re-checks every few seconds. */
export default function SetupGuide() {
  const platform = useMemo(() => platformOf(navigator.userAgent), []);
  const displayMode = usePolledCommand<DisplayMode>("get_display_mode", 2000, platform === "windows");
  const cardReading = usePolledCommand<CardReading>("get_card_reading", 3000);
  const captureAllowed = usePolledCommand<boolean>("get_capture_access", 2000, platform === "macos");

  const guideLanguage = pickLanguage(cardReading?.game_language ?? null, navigator.language);
  const strings = STRINGS[guideLanguage];
  const checks = setupChecks({ platform, displayMode, cardReading, captureAllowed });
  const problems = problemsOf(checks);
  const answered = checks.length > 0 && checks.every((check) => check.ok !== null);

  return (
    <main className="guide">
      <h1>{strings.title}</h1>
      <p className="summary">
        {problems.length > 0 ? strings.fixThese : answered ? strings.allSet : strings.checking}
      </p>
      <ul className="checks">
        {checks.map((check) => (
          <CheckCard key={check.id} check={check} strings={strings} guideLanguage={guideLanguage} />
        ))}
      </ul>
      <footer>
        <button type="button" onClick={() => void invoke("close_setup_guide").catch(() => {})}>
          {strings.close}
        </button>
      </footer>
    </main>
  );
}

function CheckCard({
  check,
  strings,
  guideLanguage,
}: {
  check: SetupCheck;
  strings: GuideStrings;
  guideLanguage: GuideLanguage;
}) {
  const block =
    check.id === "window-mode"
      ? strings.windowMode
      : check.id === "screen-recording"
        ? strings.screenRecording
        : check.id === "client-language"
          ? strings.clientLanguage
          : strings.ocr;
  // client-language carries the client's own tag, which has no name; ocr-language a card language.
  const language = check.id === "ocr-language" ? languageLabel(guideLanguage, check.language) : null;
  const state = check.ok === false ? "bad" : check.ok === true ? "good" : "unknown";
  const failing =
    check.id === "ocr-language"
      ? language
        ? withLanguage(strings.ocr.title, language)
        : strings.ocr.titleAny
      : check.id === "client-language"
        ? withLanguage(strings.clientLanguage.title, check.language ?? "")
        : block.title;
  const title = state === "bad" ? failing : state === "good" ? block.ok : block.name;
  const steps =
    check.id === "ocr-language"
      ? strings.ocr.steps.map((step) => withLanguage(step, language ?? strings.anyLanguage))
      : block.steps;

  return (
    <li className={`check ${state}`}>
      <div className="head">
        <span className="mark" aria-hidden="true">
          {state === "good" ? "✓" : state === "bad" ? "!" : "·"}
        </span>
        <h2>{title}</h2>
      </div>
      {state === "bad" && (
        <>
          <p className="why">{withLanguages(block.why)}</p>
          <ol>
            {steps.map((step) => (
              <li key={step}>{step}</li>
            ))}
          </ol>
          {check.id === "ocr-language" && (
            <button
              type="button"
              className="action"
              onClick={() => void invoke("open_language_settings").catch(() => {})}
            >
              {strings.ocr.open}
            </button>
          )}
          {/* macOS reads a new Screen Recording grant only at start, so the
              switch does nothing until the app is reopened. */}
          {check.id === "screen-recording" && (
            <button type="button" className="action" onClick={() => void relaunch().catch(() => {})}>
              {strings.screenRecording.reopen}
            </button>
          )}
        </>
      )}
      {state === "unknown" && (
        <p className="why">{check.id === "window-mode" ? strings.windowMode.unknown : strings.checking}</p>
      )}
    </li>
  );
}
