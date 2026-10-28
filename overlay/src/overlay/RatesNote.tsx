import { localizedRatesDown } from "../model/presentation";

/** Above the middle badge when the champion's live rates could not be fetched: the badges show the grade alone. */
export function RatesNote({ error, position }: { error: string; position: { left: string; top: string } }) {
  return (
    <div className="rates-note" style={{ left: position.left, top: position.top }}>
      {localizedRatesDown(navigator.language, error)}
    </div>
  );
}
