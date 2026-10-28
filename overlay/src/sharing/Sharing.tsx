import { useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { usePolledCommand } from "../overlay/hooks";
import type { CardReading } from "../overlay/types";
import { pickLanguage } from "../setup/strings";
import { SHARING_STRINGS } from "./strings";
import "../setup/setup.css";

interface CollectorStatus {
  consent: "pending" | "accepted" | "declined";
  paused: boolean;
}

/**
 * The page that asks whether to share the player's games and says exactly
 * what is sent. It opens once after the first game, and from the tray.
 */
export default function Sharing() {
  const cardReading = usePolledCommand<CardReading>("get_card_reading", 10_000);
  const strings = SHARING_STRINGS[pickLanguage(cardReading?.game_language ?? null, navigator.language)];
  const [answered, setAnswered] = useState<CollectorStatus | null>(null);
  const polled = usePolledCommand<CollectorStatus>("get_collector_status", 5000);
  const status = answered ?? polled;
  const sharing = status?.consent === "accepted" && !status.paused;

  const answer = (accepted: boolean) => {
    invoke<CollectorStatus>("set_collector_consent", { accepted })
      .then((next) => {
        setAnswered(next);
        if (!accepted) void invoke("close_sharing").catch(() => {});
      })
      .catch(() => {});
  };
  const close = () => {
    void invoke("dismiss_collector_ask")
      .catch(() => {})
      .finally(() => void invoke("close_sharing").catch(() => {}));
  };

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
      <p className="summary">{strings.stop}</p>
      <footer>
        {sharing ? (
          <>
            <p className="summary">{strings.sharing}</p>
            <button type="button" onClick={close}>
              {strings.close}
            </button>
          </>
        ) : (
          <>
            <button type="button" onClick={() => answer(false)}>
              {strings.no}
            </button>
            <button type="button" className="action" onClick={() => answer(true)}>
              {strings.yes}
            </button>
          </>
        )}
      </footer>
    </main>
  );
}
