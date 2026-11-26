// Vercel.search_repo: List Git repositories in a namespace for a supported Git provider, optionally narrowed by query. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type SearchRepoInput = {
  /** The custom Git host if using a custom Git provider, like GitHub Enterprise Server */
  host?: string;
  installationId?: string;
  namespaceId?: string | number | null;
  provider?: "github" | "github-limited" | "github-custom-host" | "gitlab" | "bitbucket" | "cursor-origin";
  query?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function searchRepo(input: SearchRepoInput): Promise<unknown> {
  return callMCPTool("Vercel", "search_repo", input);
}
