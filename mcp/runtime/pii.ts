// Swaps emails, phone numbers and person names for [EMAIL_1]-style placeholders before data reaches the sandbox, and swaps them back only in input sent to a tool.
import fs from "node:fs";

type Kind = "EMAIL" | "PHONE" | "NAME";

const EMAIL = /[A-Za-z0-9._%+-]+@[A-Za-z0-9-]+(?:\.[A-Za-z0-9-]+)*\.[A-Za-z]{2,}/g;
// Needs separators (or a leading +, or a Taiwan 09xxxxxxxx mobile) so ids, dates and timestamps stay intact.
const PHONE = /(?<![\w+])(?:\+\d{1,3}[\s.-]?)?(?:\(\d{2,4}\)[\s.-]?|\d{2,4}[\s.-])\d{3,4}[\s.-]\d{3,4}(?![\w-])|(?<![\d])09\d{8}(?!\d)|(?<![\w+])\+\d{8,14}(?!\d)/g;
// "Display Name <someone@example.com>" in mail headers.
const NAMED_ADDRESS = /"?([^"<>,;@\n]{1,80}?)"?\s*<([^<>\s]+@[^<>\s]+)>/g;
// Keys whose string value is a person's name wherever they appear.
const PERSON_KEYS = /^(display_?name|full_?name|first_?name|last_?name|given_?name|family_?name|sender_?name|author_?name|user_?name|contact_?name|owner_?name)$/i;
// A plain "name" is a person's name only when the same object also holds an email address.
const EMAIL_KEYS = /^(email|email_?address|mail|address)$/i;
export const TOKEN = /\[(EMAIL|PHONE|NAME)_(\d+)\]/g;

export interface VaultFile { next: Record<Kind, number>; byValue: Record<string, string>; byToken: Record<string, string> }

export class Vault {
  private data: VaultFile;
  private file?: string;
  counts: Record<Kind, number> = { EMAIL: 0, PHONE: 0, NAME: 0 };

  constructor(file?: string) {
    this.file = file;
    this.data = file && fs.existsSync(file)
      ? (JSON.parse(fs.readFileSync(file, "utf8")) as VaultFile)
      : { next: { EMAIL: 1, PHONE: 1, NAME: 1 }, byValue: {}, byToken: {} };
  }

  save(): void {
    if (this.file) fs.writeFileSync(this.file, JSON.stringify(this.data), { mode: 0o600 });
  }

  private token(kind: Kind, value: string): string {
    const v = value.trim();
    const key = `${kind}:${kind === "EMAIL" ? v.toLowerCase() : v}`;
    let t = this.data.byValue[key];
    if (!t) {
      t = `[${kind}_${this.data.next[kind]++}]`;
      this.data.byValue[key] = t;
      this.data.byToken[t] = v;
    }
    this.counts[kind]++;
    return t;
  }

  tokenizeString(s: string): string {
    return s
      .replace(NAMED_ADDRESS, (_m, name: string, addr: string) => {
        const n = name.trim();
        const shownName = n && !n.includes("@") ? `${this.token("NAME", n)} ` : "";
        return `${shownName}<${this.token("EMAIL", addr)}>`;
      })
      .replace(EMAIL, (m) => this.token("EMAIL", m))
      .replace(PHONE, (m) => this.token("PHONE", m));
  }

  tokenize<T>(value: T): T {
    return this.walk(value, undefined) as T;
  }

  private walk(v: unknown, key: string | undefined, siblingHasEmail = false): unknown {
    if (typeof v === "string") {
      if (key && (PERSON_KEYS.test(key) || (siblingHasEmail && /^name$/i.test(key))) && v.trim() && !v.includes("@")) {
        return this.token("NAME", v);
      }
      // Tool results often carry JSON as text; tokenize inside it so structure-aware rules still apply.
      const t = v.trim();
      if ((t.startsWith("{") || t.startsWith("[")) && t.length > 1) {
        try {
          return JSON.stringify(this.walk(JSON.parse(t), undefined));
        } catch {
          /* not JSON */
        }
      }
      return this.tokenizeString(v);
    }
    if (Array.isArray(v)) return v.map((x) => this.walk(x, key));
    if (v && typeof v === "object") {
      const o = v as Record<string, unknown>;
      const hasEmail = Object.entries(o).some(([k, x]) => EMAIL_KEYS.test(k) && typeof x === "string" && x.includes("@"));
      return Object.fromEntries(Object.entries(o).map(([k, x]) => [k, this.walk(x, k, hasEmail)]));
    }
    return v;
  }

  /** Replaces placeholders with real values. Unknown placeholders are an error, never passed through as text. */
  detokenize<T>(value: T): T {
    const swap = (s: string) =>
      s.replace(TOKEN, (m) => {
        const real = this.data.byToken[m];
        if (real === undefined) throw new Error(`unknown placeholder ${m}`);
        return real;
      });
    const walk = (v: unknown): unknown =>
      typeof v === "string" ? swap(v)
        : Array.isArray(v) ? v.map(walk)
          : v && typeof v === "object" ? Object.fromEntries(Object.entries(v as Record<string, unknown>).map(([k, x]) => [k, walk(x)]))
            : v;
    return walk(value) as T;
  }
}
