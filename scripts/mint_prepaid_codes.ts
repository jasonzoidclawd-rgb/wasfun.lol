/**
 * Mint prepaid Member / VIP codes offline (cash and Mainland China buyers,
 * docs/plans/2026-12-06-monetization-and-tiered-plans.md phase M1).
 *
 *   npx jiti scripts/mint_prepaid_codes.ts --kind vip --days 30 --count 20 > codes.sql
 *
 * Plaintext codes go to stderr exactly once; stdout is the SQL insert that
 * holds only each code's SHA-256 (hashInviteCode), so the SQL file can be
 * pasted into Supabase without the codes ever reaching git or the database.
 * A code is redeemed once (max_redemptions 1) on /account through
 * redeem_invite, which starts the entitlement at redemption.
 */
import { randomInt } from "node:crypto";
import path from "node:path";
import { hashInviteCode } from "../src/lib/entitlements/core";

// no I, O, 0 or 1: codes are read off a screen or a receipt
const ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789";

export type PrepaidKind = "member" | "vip";

function chunk(): string {
  let out = "";
  for (let i = 0; i < 4; i += 1) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

export function mintPrepaidCodes(input: { kind: PrepaidKind; days: number; count: number }): { codes: string[]; sql: string } {
  const { kind, days, count } = input;
  if (kind !== "member" && kind !== "vip") throw new Error("kind must be member or vip");
  if (!Number.isInteger(days) || days < 1 || days > 366) throw new Error("days must be a whole number from 1 to 366");
  if (!Number.isInteger(count) || count < 1 || count > 1000) throw new Error("count must be a whole number from 1 to 1000");

  const codes = new Set<string>();
  while (codes.size < count) codes.add(`WASFUN-${kind.toUpperCase()}-${chunk()}-${chunk()}`);
  const rows = [...codes].map((code) => `  ('${hashInviteCode(code)}', '${kind}', ${days}, 1)`);
  const sql =
    "insert into public.invite_codes (code_hash, kind, member_duration_days, max_redemptions)\nvalues\n" +
    rows.join(",\n") +
    ";\n";
  return { codes: [...codes], sql };
}

function arg(name: string): string | undefined {
  const i = process.argv.indexOf(`--${name}`);
  return i >= 0 ? process.argv[i + 1] : undefined;
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith("mint_prepaid_codes")) {
  const { codes, sql } = mintPrepaidCodes({
    kind: (arg("kind") ?? "") as PrepaidKind,
    days: Number(arg("days")),
    count: Number(arg("count") ?? "1"),
  });
  process.stderr.write(`${codes.join("\n")}\n`);
  process.stdout.write(sql);
}
