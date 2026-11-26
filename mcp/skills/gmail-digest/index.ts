// gmail-digest: searches Gmail in code, pages through every result, and returns a per-sender summary instead of the raw threads.
import { searchThreads } from "../../servers/gmail/search_threads.ts";

interface Msg { sender?: string; subject?: string }
interface Page { threads?: Array<{ id: string; messageCount?: number; messages?: Msg[] }>; nextPageToken?: string }

export interface Digest {
  query: string;
  threads: number;
  pages: number;
  bySender: Array<{ sender: string; threads: number; subjects: string[] }>;
  matches: Array<{ sender: string; subject: string }>;
}

/**
 * query: Gmail search syntax; placeholders such as from:[EMAIL_1] work and are mapped back by the bridge.
 * flag:  subjects matching this pattern are listed in `matches`.
 */
export async function gmailDigest(query: string, o: { maxThreads?: number; subjectsPerSender?: number; flag?: RegExp } = {}): Promise<Digest> {
  const max = o.maxThreads ?? 200;
  const seen: NonNullable<Page["threads"]> = [];
  let pageToken: string | undefined;
  let pages = 0;
  do {
    const page = (await searchThreads({ query, pageSize: 50, pageToken, view: "THREAD_VIEW_SUMMARY" })) as Page;
    pages++;
    seen.push(...(page.threads ?? []));
    pageToken = page.nextPageToken;
  } while (pageToken && seen.length < max);

  const groups = new Map<string, Set<string>>();
  const count = new Map<string, number>();
  const matches: Digest["matches"] = [];
  for (const t of seen.slice(0, max)) {
    const first = t.messages?.[0] ?? {};
    const sender = first.sender ?? "(unknown)";
    const subject = first.subject ?? "(no subject)";
    count.set(sender, (count.get(sender) ?? 0) + 1);
    (groups.get(sender) ?? groups.set(sender, new Set()).get(sender)!).add(subject);
    if (o.flag?.test(subject)) matches.push({ sender, subject });
  }
  const bySender = [...count.entries()]
    .sort((a, b) => b[1] - a[1])
    .map(([sender, threads]) => ({ sender, threads, subjects: [...groups.get(sender)!].slice(0, o.subjectsPerSender ?? 3) }));
  return { query, threads: Math.min(seen.length, max), pages, bySender, matches };
}
