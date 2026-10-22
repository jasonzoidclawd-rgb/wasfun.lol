import { localizedDataPatch, localizedTieNote } from "../model/presentation";

/**
 * One line above the middle card: ARAMKit's patch while it is not the patch
 * being played (old augments move about 0.5pp between patches; new ones have
 * no data), and a note when the two best cards are within noise, so the
 * screen does not imply a winner the data cannot name.
 */
export function ScreenNote({
  dataPatch,
  tie,
  position,
}: {
  /** The data's patch when it differs from the game's, else null. */
  dataPatch: string | null;
  tie: boolean;
  position: { left: string; top: string };
}) {
  if (!dataPatch && !tie) return null;
  return (
    <div className="screen-note" style={{ left: position.left, top: position.top }}>
      {dataPatch && <span>{localizedDataPatch(navigator.language, dataPatch)}</span>}
      {tie && <span className="tie">{localizedTieNote(navigator.language)}</span>}
    </div>
  );
}
