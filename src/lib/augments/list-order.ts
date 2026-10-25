/**
 * Row order on the augments list. A rate measured on too few games is dimmed
 * and ranked after every measured one (the champion pages' rule), so a
 * 50.0% on 112 games never sits among the rows it cannot be compared with.
 * Pure and import-free so the client list can use it.
 */
type RateRow = { wr: number | null; pr: number | null; thin: boolean };

export const byRate =
  (key: "wr" | "pr") =>
  (a: RateRow, b: RateRow): number =>
    Number(a.thin) - Number(b.thin) || (b[key] ?? -1) - (a[key] ?? -1);
