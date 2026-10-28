import type { FeedbackDeps, FeedbackImage } from "./report";

/**
 * Files "Help us improve" reports as issues in the private repository.
 *
 * FEEDBACK_GITHUB_TOKEN: a fine-grained token for that one repository with
 * Issues and Contents read and write. Unset, the form is off and the page
 * points visitors to email. FEEDBACK_GITHUB_REPO overrides the repository.
 *
 * Screenshots go to the `feedback-uploads` branch, which holds nothing else
 * (made on first use with no history), so they stay as private as the
 * repository and never touch main; the branch's own vercel.json turns Vercel
 * deploys off for it, and CI runs only on main. A github.com image link
 * loads with the viewer's own sign-in, so it shows in the issue for anyone who
 * can open the repository and for nobody else.
 */

const API = "https://api.github.com";
const DEFAULT_REPO = "jasonzoidclawd-rgb/wasfun.lol";
export const UPLOAD_BRANCH = "feedback-uploads";

export function feedbackRepo(): string {
  return process.env.FEEDBACK_GITHUB_REPO || DEFAULT_REPO;
}

export function feedbackEnabled(): boolean {
  return Boolean(process.env.FEEDBACK_GITHUB_TOKEN);
}

async function github(path: string, init: RequestInit = {}): Promise<Response> {
  return fetch(`${API}${path}`, {
    ...init,
    headers: {
      Accept: "application/vnd.github+json",
      Authorization: `Bearer ${process.env.FEEDBACK_GITHUB_TOKEN}`,
      "X-GitHub-Api-Version": "2022-11-28",
      "User-Agent": "wasfun.lol-feedback",
      ...(init.body ? { "Content-Type": "application/json" } : {}),
    },
    signal: AbortSignal.timeout(10_000),
  });
}

async function ok<T>(response: Response, what: string): Promise<T> {
  if (!response.ok) throw new Error(`${what}: GitHub answered ${response.status}`);
  return (await response.json()) as T;
}

/** The upload branch as one commit with a README and no parent. */
async function createUploadBranch(repo: string): Promise<void> {
  const readme = "Screenshots attached to visitor reports from wasfun.lol/feedback. Written by the site; not code.\n";
  const tree = await ok<{ sha: string }>(
    await github(`/repos/${repo}/git/trees`, {
      method: "POST",
      body: JSON.stringify({
        tree: [
          { path: "README.md", mode: "100644", type: "blob", content: readme },
          // Vercel reads this from each pushed commit: no deploy queues behind a screenshot.
          { path: "vercel.json", mode: "100644", type: "blob", content: '{ "git": { "deploymentEnabled": false } }\n' },
        ],
      }),
    }),
    "upload tree",
  );
  const commit = await ok<{ sha: string }>(
    await github(`/repos/${repo}/git/commits`, {
      method: "POST",
      body: JSON.stringify({ message: "Start the visitor report screenshots branch", tree: tree.sha, parents: [] }),
    }),
    "upload commit",
  );
  const ref = await github(`/repos/${repo}/git/refs`, {
    method: "POST",
    body: JSON.stringify({ ref: `refs/heads/${UPLOAD_BRANCH}`, sha: commit.sha }),
  });
  // 422: another report made it first.
  if (!ref.ok && ref.status !== 422) throw new Error(`upload branch: GitHub answered ${ref.status}`);
}

function base64(bytes: Uint8Array): string {
  return Buffer.from(bytes).toString("base64");
}

export function createFeedbackDeps(): FeedbackDeps {
  const repo = feedbackRepo();
  return {
    enabled: feedbackEnabled,

    countToday: async () => {
      const today = new Date().toISOString().slice(0, 10);
      const q = encodeURIComponent(`repo:${repo} is:issue label:visitor-report created:>=${today}`);
      const result = await ok<{ total_count: number }>(await github(`/search/issues?q=${q}&per_page=1`), "count");
      return result.total_count;
    },

    putImage: async (path: string, image: FeedbackImage) => {
      const put = () =>
        github(`/repos/${repo}/contents/${path}`, {
          method: "PUT",
          body: JSON.stringify({ message: `Visitor report screenshot ${path}`, content: base64(image.bytes), branch: UPLOAD_BRANCH }),
        });
      let response = await put();
      // The branch does not exist yet: GitHub answers 404 (or 422 on some paths).
      if (response.status === 404 || response.status === 422) {
        await createUploadBranch(repo);
        response = await put();
      }
      await ok(response, "screenshot");
      return `https://github.com/${repo}/blob/${UPLOAD_BRANCH}/${path}?raw=true`;
    },

    createIssue: async (issue) => {
      const created = await ok<{ number: number }>(
        await github(`/repos/${repo}/issues`, { method: "POST", body: JSON.stringify(issue) }),
        "issue",
      );
      return created.number;
    },
  };
}
