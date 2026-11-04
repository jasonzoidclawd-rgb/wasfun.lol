import { useEffect, useMemo, useRef, useState } from "react";
import { invoke } from "@tauri-apps/api/core";
import { loadOverlayData, type OverlayData } from "../overlay/data";
import { usePolledCommand } from "../overlay/hooks";
import type { CardReading } from "../overlay/types";
import { parseChampionRates, type ChampionRates } from "../model/reroll";
import { pickLanguage } from "../setup/strings";
import { buildCardModel, type LastGame } from "./model";
import { drawCard } from "./render";
import { GAME_CARD_STRINGS } from "./strings";
import "../setup/setup.css";
import "./gamecard.css";

/**
 * "Share this game": the player's last finished Mayhem game as a picture. An
 * ordinary window (the tray opens it), because the overlay over the game is
 * click-through. The card is drawn here on a canvas; nothing is uploaded.
 */
export default function GameCard() {
  const cardReading = usePolledCommand<CardReading>("get_card_reading", 10_000);
  const language = pickLanguage(cardReading?.game_language ?? null, navigator.language);
  const strings = GAME_CARD_STRINGS[language];
  const game = usePolledCommand<LastGame>("get_last_game", 5000);
  const [data, setData] = useState<OverlayData | null>(null);
  const [rates, setRates] = useState<{ champion: string; rates: ChampionRates | null } | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const canvas = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    loadOverlayData().then(setData).catch(() => {});
  }, []);

  const champion = game?.championSlug ?? null;
  useEffect(() => {
    if (!champion) return;
    let cancelled = false;
    invoke<unknown>("fetch_champion_rates", { champion })
      .then((body) => parseChampionRates(body, champion))
      .catch(() => null)
      .then((parsed) => {
        if (!cancelled) setRates({ champion, rates: parsed });
      });
    return () => {
      cancelled = true;
    };
  }, [champion]);

  // The card waits for the rates (or their failure) so it is drawn once, with
  // the numbers when there are any.
  const ratesReady = rates !== null && rates.champion === champion;
  const model = useMemo(
    () =>
      game && data && ratesReady
        ? buildCardModel(game, data, rates?.rates ?? null, language)
        : null,
    [game, data, ratesReady, rates, language],
  );
  useEffect(() => {
    if (model && canvas.current) drawCard(canvas.current, model, strings, language);
  }, [model, strings, language]);

  const png = (): Promise<Blob | null> =>
    new Promise((resolve) => canvas.current?.toBlob(resolve, "image/png") ?? resolve(null));

  const save = async () => {
    const data64 = canvas.current?.toDataURL("image/png").split(",")[1];
    if (!data64) return setNotice(strings.failed);
    try {
      const path = await invoke<string>("save_share_card", { pngBase64: data64 });
      setNotice(strings.saved.split("{path}").join(path));
    } catch {
      setNotice(strings.failed);
    }
  };

  const canCopy = typeof ClipboardItem !== "undefined" && Boolean(navigator.clipboard?.write);
  const copy = async () => {
    try {
      const blob = await png();
      if (!blob) throw new Error("no picture");
      await navigator.clipboard.write([new ClipboardItem({ "image/png": blob })]);
      setNotice(strings.copied);
    } catch {
      setNotice(strings.failed);
    }
  };

  return (
    <main className="guide gamecard">
      <h1>{strings.title}</h1>
      {game ? (
        <canvas ref={canvas} className="gamecard-canvas" />
      ) : (
        <p className="summary">{strings.empty}</p>
      )}
      <footer>
        {model && canCopy ? (
          <button type="button" onClick={copy}>
            {strings.copy}
          </button>
        ) : null}
        {model ? (
          <button type="button" className="action" onClick={save}>
            {strings.save}
          </button>
        ) : null}
      </footer>
      {notice ? <p className="summary" role="status">{notice}</p> : null}
    </main>
  );
}
