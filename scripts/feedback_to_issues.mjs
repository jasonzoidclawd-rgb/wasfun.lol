#!/usr/bin/env node
/**
 * Files visitor reports as issues in the private repository.
 *
 * POST /api/feedback keeps each report in Supabase (`feedback_reports`, its
 * screenshots in the private `feedback-screenshots` bucket;
 * src/lib/feedback/store.ts). This script, run by the Feedback to Issues
 * workflow with the workflow's own GITHUB_TOKEN (issues only; it never writes
 * to the repository's code), takes every new row, opens one issue labelled
 * `visitor-report` + kind with links to its screenshots that expire with them,
 * and marks the row filed. A row is claimed (`filing`) before its issue is
 * opened, so two runs never file it twice; a row left in `filing` by a crash
 * is reported, not refiled. Filed rows and their screenshots are deleted after
 * KEEP_DAYS; the issue keeps the text.
 *
 * Env: SUPABASE_URL, SUPABASE_SERVICE_ROLE_KEY, GITHUB_TOKEN, GITHUB_REPOSITORY.
 * No dependencies: Node 18+ fetch only.
 */

const BUCKET = "feedback-screenshots";
const GITHUB_API = "https://api.github.com";
const BATCH = 20;
/** How long a filed report's row and screenshots are kept; the issue's screenshot links last as long. */
export const KEEP_DAYS = 14;

export function createClients({ supabaseUrl, serviceKey, githubToken, repo, fetchImpl = fetch }) {
  const base = supabaseUrl.replace(/\/$/, "");

  async function supabase(path, init = {}) {
    const response = await fetchImpl(`${base}${path}`, {
      ...init,
      headers: { apikey: serviceKey, Authorization: `Bearer ${serviceKey}`, ...(init.headers ?? {}) },
    });
    if (!response.ok) throw new Error(`Supabase ${init.method ?? "GET"} ${path.split("?")[0]}: ${response.status}`);
    return response;
  }

  async function github(path, init = {}) {
    return fetchImpl(`${GITHUB_API}${path}`, {
      ...init,
      headers: {
        Accept: "application/vnd.github+json",
        Authorization: `Bearer ${githubToken}`,
        "X-GitHub-Api-Version": "2022-11-28",
        "User-Agent": "wasfun.lol-feedback",
        ...(init.body ? { "Content-Type": "application/json" } : {}),
      },
    });
  }

  async function githubJson(path, init, what) {
    const response = await github(path, init);
    if (!response.ok) throw new Error(`${what}: GitHub answered ${response.status}`);
    return response.json();
  }

  return {
    async claimNew() {
      const rows = await (
        await supabase(`/rest/v1/feedback_reports?status=eq.new&order=created_at.asc&limit=${BATCH}&select=id`)
      ).json();
      const claimed = [];
      for (const { id } of rows) {
        // Only the run whose update matched `new` gets the row back.
        const got = await (
          await supabase(`/rest/v1/feedback_reports?id=eq.${encodeURIComponent(id)}&status=eq.new`, {
            method: "PATCH",
            headers: { "Content-Type": "application/json", Prefer: "return=representation" },
            body: JSON.stringify({ status: "filing" }),
          })
        ).json();
        claimed.push(...got);
      }
      return claimed;
    },

    async release(id) {
      await supabase(`/rest/v1/feedback_reports?id=eq.${encodeURIComponent(id)}&status=eq.filing`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ status: "new" }),
      });
    },

    async markFiled(id, issueNumber, now) {
      await supabase(`/rest/v1/feedback_reports?id=eq.${encodeURIComponent(id)}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json", Prefer: "return=minimal" },
        body: JSON.stringify({ status: "filed", issue_number: issueNumber, filed_at: new Date(now).toISOString() }),
      });
    },

    async stuck(now) {
      const before = new Date(now - 60 * 60_000).toISOString();
      return (
        await supabase(`/rest/v1/feedback_reports?status=eq.filing&created_at=lt.${encodeURIComponent(before)}&select=id`)
      ).json();
    },

    /** Delete filed rows older than KEEP_DAYS, screenshots first. */
    async pruneFiled(now) {
      const before = encodeURIComponent(new Date(now - KEEP_DAYS * 86_400_000).toISOString());
      const old = await (
        await supabase(`/rest/v1/feedback_reports?status=eq.filed&filed_at=lt.${before}&select=id,image_paths`)
      ).json();
      const paths = old.flatMap((row) => row.image_paths ?? []);
      if (paths.length > 0) {
        await supabase(`/storage/v1/object/${BUCKET}`, {
          method: "DELETE",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ prefixes: paths }),
        });
      }
      for (const { id } of old) {
        await supabase(`/rest/v1/feedback_reports?id=eq.${encodeURIComponent(id)}`, { method: "DELETE", headers: { Prefer: "return=minimal" } });
      }
      return old.length;
    },

    /** A link to one screenshot that works until the screenshot is deleted. */
    async signImage(path) {
      const signed = await (
        await supabase(`/storage/v1/object/sign/${BUCKET}/${path}`, {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ expiresIn: KEEP_DAYS * 86_400 }),
        })
      ).json();
      if (typeof signed.signedURL !== "string") throw new Error("Supabase sign: no URL");
      return `${base}/storage/v1${signed.signedURL}`;
    },

    async createIssue(issue) {
      const created = await githubJson(`/repos/${repo}/issues`, { method: "POST", body: JSON.stringify(issue) }, "issue");
      return created.number;
    },
  };
}

/** The stored body with its screenshots, whose links stop working when the screenshots are deleted. */
export function withScreenshots(body, urls) {
  if (urls.length === 0) return body;
  return [
    body,
    "",
    `### Screenshots (links work for ${KEEP_DAYS} days)`,
    "",
    ...urls.map((url, i) => `![screenshot ${i + 1}](${url})`),
  ].join("\n");
}

export async function fileReports(clients, now = Date.now(), log = console.log) {
  const rows = await clients.claimNew();
  const filed = [];
  const failed = [];
  for (const row of rows) {
    let issued = false;
    try {
      const urls = [];
      for (const path of row.image_paths ?? []) urls.push(await clients.signImage(path));
      const number = await clients.createIssue({ title: row.title, body: withScreenshots(row.body, urls), labels: row.labels });
      // From here the issue exists: the row is never released back to `new`.
      issued = true;
      await clients.markFiled(row.id, number, now);
      filed.push({ id: row.id, issue: number });
      log(`report ${row.id} -> issue #${number}`);
    } catch (error) {
      failed.push({ id: row.id, error: error.message });
      log(`report ${row.id} not filed: ${error.message}`);
      if (!issued) await clients.release(row.id).catch(() => {});
    }
  }
  const stuck = await clients.stuck(now);
  for (const { id } of stuck) log(`report ${id} has been 'filing' for over an hour: its issue may exist; check, then set status by hand`);
  await clients.pruneFiled(now);
  return { filed, failed, stuck: stuck.map((row) => row.id) };
}

async function main() {
  const env = process.env;
  const missing = ["SUPABASE_URL", "SUPABASE_SERVICE_ROLE_KEY", "GITHUB_TOKEN", "GITHUB_REPOSITORY"].filter((name) => !env[name]);
  if (missing.length > 0) {
    console.error(`feedback_to_issues: missing ${missing.join(", ")}`);
    process.exit(2);
  }
  const clients = createClients({
    supabaseUrl: env.SUPABASE_URL,
    serviceKey: env.SUPABASE_SERVICE_ROLE_KEY,
    githubToken: env.GITHUB_TOKEN,
    repo: env.GITHUB_REPOSITORY,
  });
  const result = await fileReports(clients);
  console.log(JSON.stringify(result));
  if (result.failed.length > 0 || result.stuck.length > 0) process.exit(1);
}

if (import.meta.url === `file://${process.argv[1]}`) {
  main().catch((error) => {
    console.error(`feedback_to_issues: ${error.message}`);
    process.exit(1);
  });
}
