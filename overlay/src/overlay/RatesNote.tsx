import { localizedRatesDown } from "../model/presentation";
import { useUiLocale } from "./uiLocale";

/**
 * Over the row of badges (inside BadgeRow, centred across its columns) when the champion's live rates could not
 * be fetched: the badges show the grade alone.
 */
export function RatesNote({ error }: { error: string }) {
  return <div className="rates-note">{localizedRatesDown(useUiLocale(), error)}</div>;
}
