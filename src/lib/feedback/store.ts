import { supabaseServiceHeaders } from "@/lib/supabase/service-auth";
import { readPatchClocks } from "../data/clocks";
import type { FeedbackDeps, FeedbackImage } from "./report";

/**
 * Keeps visitor reports in Supabase with the server's service role: the
 * `feedback_reports` table and the private `feedback-screenshots` bucket
 * (supabase/migrations/20261127_feedback_reports.sql). Neither is reachable
 * through the public API. The Feedback to Issues workflow files each row as an
 * issue in the private repository (scripts/feedback_to_issues.mjs), so the
 * site itself holds no GitHub token.
 */

export const SCREENSHOT_BUCKET = "feedback-screenshots";
const CONTENT_TYPE: Record<FeedbackImage["type"], string> = { png: "image/png", jpeg: "image/jpeg", webp: "image/webp" };

function config() {
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const key = process.env.SUPABASE_SERVICE_ROLE_KEY;
  return base && key ? { base: base.replace(/\/$/, ""), key } : null;
}

export function feedbackEnabled(): boolean {
  return process.env.WASFUN_FEEDBACK !== "off" && config() !== null;
}

/**
 * The form's optional email field. Off until replies can be sent (the
 * workflow's RESEND_API_KEY and FEEDBACK_EMAIL_FROM) and the privacy page
 * says so, which it does whenever this is on.
 */
export function feedbackEmailEnabled(): boolean {
  return process.env.WASFUN_FEEDBACK_EMAIL === "on";
}

/**
 * The form's "post publicly" box (ticked by default, the visitor can untick
 * it). Off until the workflow can open issues in the public repository
 * (secret PUBLIC_ISSUES_TOKEN).
 */
export function feedbackPublicEnabled(): boolean {
  return process.env.WASFUN_FEEDBACK_PUBLIC === "on";
}

/** One reply the team marked for the reporter (scripts/feedback_to_issues.mjs). */
export interface ReportReply {
  at: string;
  body: string;
}

/** What the status page shows: no visitor text, only the team's side. */
export interface ReportStatus {
  id: string;
  receivedAt: string;
  state: "open" | "closed";
  publicIssueUrl: string | null;
  replies: ReportReply[];
}

/** The status row for one report, or null when there is none (or the store is off). */
export async function readReportStatus(id: string): Promise<ReportStatus | null> {
  if (!config()) return null;
  const response = await supabase(
    `/rest/v1/feedback_status?id=eq.${encodeURIComponent(id)}&select=id,received_at,state,public_issue_url,replies`,
  );
  const rows = (await response.json()) as {
    id: string;
    received_at: string;
    state: string;
    public_issue_url: string | null;
    replies: unknown;
  }[];
  const row = rows[0];
  if (!row) return null;
  const replies = Array.isArray(row.replies)
    ? row.replies
        .filter((reply): reply is ReportReply => typeof reply?.at === "string" && typeof reply?.body === "string")
        .map(({ at, body }) => ({ at, body }))
    : [];
  return {
    id: row.id,
    receivedAt: row.received_at,
    state: row.state === "closed" ? "closed" : "open",
    publicIssueUrl: typeof row.public_issue_url === "string" && row.public_issue_url.startsWith("https://github.com/") ? row.public_issue_url : null,
    replies,
  };
}

async function supabase(path: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<Response> {
  const settings = config();
  if (!settings) throw new Error("feedback store not configured");
  const response = await fetch(`${settings.base}${path}`, {
    ...init,
    cache: "no-store",
    headers: { ...supabaseServiceHeaders(settings.key), ...init.headers },
    signal: AbortSignal.timeout(10_000),
  });
  if (!response.ok) throw new Error(`feedback store ${path.split("?")[0]}: Supabase answered ${response.status}`);
  return response;
}

export function createFeedbackDeps(): FeedbackDeps {
  return {
    enabled: feedbackEnabled,

    countToday: async () => {
      const today = `${new Date().toISOString().slice(0, 10)}T00:00:00Z`;
      const response = await supabase(`/rest/v1/feedback_reports?select=id&created_at=gte.${encodeURIComponent(today)}`, {
        method: "HEAD",
        headers: { Prefer: "count=exact" },
      });
      const total = response.headers.get("content-range")?.match(/\/(\d+)$/);
      if (!total) throw new Error("feedback store: no count");
      return Number(total[1]);
    },

    putImage: async (path, image) => {
      await supabase(`/storage/v1/object/${SCREENSHOT_BUCKET}/${path}`, {
        method: "POST",
        headers: { "Content-Type": CONTENT_TYPE[image.type], "x-upsert": "false" },
        body: image.bytes as BodyInit,
      });
      return path;
    },

    saveReport: async (report) => {
      await supabase("/rest/v1/feedback_reports", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify(report),
      });
    },

    saveStatus: async ({ id, locale }) => {
      await supabase("/rest/v1/feedback_status", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ id, locale }),
      });
    },

    saveContact: async ({ id, email }) => {
      await supabase("/rest/v1/feedback_contacts", {
        method: "POST",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ id, email }),
      });
    },

    emailEnabled: feedbackEmailEnabled,
    publicEnabled: feedbackPublicEnabled,

    patches: async () => {
      const clocks = await readPatchClocks();
      return { game: clocks.structuralPatch, statistics: clocks.statisticsPatch };
    },
  };
}
