import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { usePolledCommand } from "../overlay/hooks";
import type { CardReading } from "../overlay/types";
import { pickLanguage } from "../setup/strings";
import { AccountLink } from "./AccountLink";
import { termsAccepted, type CollectorStatus } from "./RequireTerms";
import { SHARING_STRINGS } from "./strings";
import "../setup/setup.css";

/**
 * The game-sharing terms, a condition of using the app: shown at launch until
 * the player accepts, and from the tray. Declining quits the app.
 */
export default function Sharing() {
  const cardReading = usePolledCommand<CardReading>("get_card_reading", 10_000);
  const strings = SHARING_STRINGS[pickLanguage(cardReading?.game_language ?? null, navigator.language)];
  const [answered, setAnswered] = useState<CollectorStatus | null>(null);
  const polled = usePolledCommand<CollectorStatus>("get_collector_status", 5000);
  const accepted = termsAccepted(answered ?? polled);

  const answer = (accept: boolean) => {
    invoke<CollectorStatus>("set_collector_consent", { accepted: accept })
      .then(setAnswered)
      .catch(() => {});
  };
  const close = () => void invoke("close_sharing").catch(() => {});

  return (
    <main className="guide">
      <h1>{strings.title}</h1>
      <p className="summary">{strings.lead}</p>
      <section className="sharing-list">
        <h2>{strings.sentHeading}</h2>
        <ul>
          {strings.sent.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
        <h2>{strings.neverHeading}</h2>
        <ul>
          {strings.never.map((line) => (
            <li key={line}>{line}</li>
          ))}
        </ul>
      </section>
      <p className="summary">{strings.how}</p>
      <p className="summary">{strings.required}</p>
      {accepted && <AccountLink strings={strings} />}
      <footer>
        {accepted ? (
          <>
            <p className="summary">{strings.accepted}</p>
            <button type="button" onClick={close}>
              {strings.close}
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => answer(false)}>
              {strings.quit}
            </button>
            <button type="button" className="action" onClick={() => answer(true)}>
              {strings.accept}
            </button>
          </>
        )}
      </footer>
    </main>
  );
}
