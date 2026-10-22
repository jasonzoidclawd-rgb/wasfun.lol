import { Fragment, useEffect, useRef, useState } from "react";
import {
  AFTER_RESPAWN_MS,
  GAME_START_SECONDS,
  buildStrip,
  shopOpen,
  type OverlayBuilds,
  type StripItem,
} from "../model/builds";
import { localizedDataPatch, localizedStripLabels } from "../model/presentation";
import type { LivePlayerData } from "./types";

/**
 * True for a moment after the player respawns, so the strip stays long enough
 * to check the last purchase.
 */
function useJustRespawned(dead: boolean): boolean {
  const wasDead = useRef(dead);
  const [justRespawned, setJustRespawned] = useState(false);
  useEffect(() => {
    const respawned = wasDead.current && !dead;
    wasDead.current = dead;
    if (!respawned) return;
    const show = setTimeout(() => setJustRespawned(true), 0);
    const hide = setTimeout(() => setJustRespawned(false), AFTER_RESPAWN_MS);
    return () => {
      clearTimeout(show);
      clearTimeout(hide);
      setJustRespawned(false);
    };
  }, [dead]);
  return justRespawned;
}

function Route({ items }: { items: StripItem[] }) {
  return (
    <>
      {items.map((item, index) => (
        <Fragment key={item.id}>
          {index > 0 && " → "}
          <span className={item.held ? "held" : undefined}>{item.name}</span>
        </Fragment>
      ))}
    </>
  );
}

/**
 * The champion's item build while the player can shop (ARAM's shop opens at
 * the start of the game and while dead): ARAMKit's core route, the next item
 * not yet held with the gold it costs, the boots, and at the start the
 * starting items. Read from the player's own items and gold only.
 */
export function BuildStrip({
  builds,
  live,
  dataPatch,
}: {
  builds: OverlayBuilds;
  live: LivePlayerData | null;
  /** The data's patch, for the credit line. */
  dataPatch: string | null;
}) {
  const justRespawned = useJustRespawned(live?.is_dead ?? false);
  if (!live || !shopOpen(live, justRespawned)) return null;
  const view = buildStrip(builds, live.items ?? [], navigator.language, live.game_time < GAME_START_SECONDS);
  if (!view) return null;
  const labels = localizedStripLabels(navigator.language);
  const gold = typeof live.current_gold === "number" ? Math.floor(live.current_gold) : null;
  return (
    <div className="build-strip">
      <div className="strip-title">
        {labels.core} · {view.family}
      </div>
      <div>
        <Route items={view.core} />
      </div>
      {view.mostBuilt && (
        <div>
          <span className="strip-label">{labels.mostBuilt}</span>
          <Route items={view.mostBuilt} />
        </div>
      )}
      {view.next && (
        <div>
          <span className="strip-label">{labels.next}</span>
          <span className="next">{view.next.name}</span>
          {view.next.cost !== null && (
            <span className="strip-label">
              {" "}
              {gold !== null ? `${gold} / ${view.next.cost}` : view.next.cost}
            </span>
          )}
        </div>
      )}
      {view.boots && (
        <div>
          <span className="strip-label">{labels.boots}</span>
          {view.boots}
        </div>
      )}
      {view.starter && (
        <div>
          <span className="strip-label">{labels.start}</span>
          {view.starter.join(" + ")}
        </div>
      )}
      <div className="strip-credit">{dataPatch ? localizedDataPatch(navigator.language, dataPatch) : "ARAMKit"}</div>
    </div>
  );
}
