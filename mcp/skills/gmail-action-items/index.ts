// gmail-action-items: for a list of named Gmail searches, pages through every thread, reads each one in code, and keeps only mail that asks for an action, with per-sender counts.
import { searchThreads } from "../../servers/gmail/search_threads.ts";
import { getThread } from "../../servers/gmail/get_thread.ts";
import { mapLimit } from "../../client.ts";

export interface Source { name: string; query: string }
export interface ActionRow { source: string; date: string; sender: string; subject: string; action: string }
export interface SourceCount { source: string; threads: number; actionRows: number; bySender: Record<string, number> }

// Words that mean the mail wants the reader to do something. Matched against subject and body lines.
export const ACTION = /\b(action required|action needed|verify|verification|confirm|review|approve|appeal|policy|violation|strike|suspend|disabled|restricted|limited|failed|declined|overdue|past due|payment (?:due|failed|method)|update (?:your )?(?:payment|billing)|expir|deadline|sign[- ]?in attempt|security alert|new (?:sign[- ]?in|login)|reset your|limit reached|spending limit|budget|quota|unpaid|invoice due|complete your|finish (?:setting|your)|set up your|requires? your|needs? your attention|issue[s]? (?:detected|found)|not (?:indexed|verified)|could not|couldn't|unable to)\b/i;

interface Search { threads?: Array<{ id: string; messages?: Array<{ sender?: string; subject?: string }> }>; nextPageToken?: string }
interface Thread { messages?: Array<{ date?: string; sender?: string; subject?: string; plaintextBody?: string; body?: string; snippet?: string }> }

async function allThreads(query: string, max: number): Promise<NonNullable<Search["threads"]>> {
  const out: NonNullable<Search["threads"]> = [];
  let pageToken: string | undefined;
  do {
    const page = (await searchThreads({ query, pageSize: 50, pageToken, view: "THREAD_VIEW_SUMMARY" })) as Search;
    out.push(...(page.threads ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken && out.length < max);
  return out.slice(0, max);
}

// First body line that asks for an action, trimmed; the subject when the body has none.
// Footer lines ("Privacy policy · Unsubscribe") are boilerplate, not an ask.
const FOOTER = /unsubscribe|privacy policy|manage (?:your )?(?:email )?preferences/i;

export function actionLine(subject: string, body: string): string | undefined {
  const lines = body.split(/\r?\n|(?<=[.!?])\s+/).map((l) => l.replace(/\s+/g, " ").trim()).filter((l) => l.length > 12 && l.length < 400 && !/^https?:\/\//.test(l) && !FOOTER.test(l));
  const hit = lines.find((l) => ACTION.test(l));
  if (hit) return hit.length > 140 ? `${hit.slice(0, 137)}...` : hit;
  return ACTION.test(subject) ? `(subject) ${subject}` : undefined;
}

export async function gmailActionItems(sources: Source[], o: { since: string; maxPerSource?: number; concurrency?: number }) {
  const rows: ActionRow[] = [];
  const counts: SourceCount[] = [];
  let calls = 0;
  for (const s of sources) {
    const threads = await allThreads(`${s.query} after:${o.since}`, o.maxPerSource ?? 100);
    calls += Math.max(1, Math.ceil(threads.length / 50));
    const bySender: Record<string, number> = {};
    const found = await mapLimit(threads, o.concurrency ?? 4, async (t) => {
      calls++;
      const full = (await getThread({ threadId: t.id, messageFormat: "PLAIN_TEXT" })) as Thread;
      const last = full.messages?.[full.messages.length - 1] ?? {};
      const sender = last.sender ?? t.messages?.[0]?.sender ?? "(unknown)";
      const subject = last.subject ?? t.messages?.[0]?.subject ?? "(no subject)";
      bySender[sender] = (bySender[sender] ?? 0) + 1;
      const body = (full.messages ?? []).map((m) => m.plaintextBody ?? m.body ?? m.snippet ?? "").join("\n");
      const action = actionLine(subject, body);
      return action ? { source: s.name, date: (last.date ?? "").slice(0, 16), sender, subject, action } : undefined;
    });
    const mine = found.filter((r): r is ActionRow => Boolean(r));
    rows.push(...mine);
    counts.push({ source: s.name, threads: threads.length, actionRows: mine.length, bySender });
  }
  return { rows, counts, calls };
}
