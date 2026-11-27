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

async function supabase(path: string, init: RequestInit & { headers?: Record<string, string> } = {}): Promise<Response> {
  const settings = config();
  if (!settings) throw new Error("feedback store not configured");
  const response = await fetch(`${settings.base}${path}`, {
    ...init,
    cache: "no-store",
    headers: { apikey: settings.key, Authorization: `Bearer ${settings.key}`, ...init.headers },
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

    patches: async () => {
      const clocks = await readPatchClocks();
      return { game: clocks.structuralPatch, statistics: clocks.statisticsPatch };
    },
  };
}
