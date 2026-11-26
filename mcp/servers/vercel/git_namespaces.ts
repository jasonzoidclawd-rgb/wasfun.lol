// Vercel.git_namespaces: List Git namespaces for a Git provider (github, github-limited, github-custom-host, gitlab, or bitbucket). [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GitNamespacesInput = {
  /** The custom Git host if using a custom Git provider, like GitHub Enterprise Server */
  host?: string;
  provider?: "github" | "github-limited" | "github-custom-host" | "gitlab" | "bitbucket";
  /** When true, includes the viewer object for each namespace. */
  viewerMetadata?: boolean;
};

export function gitNamespaces(input: GitNamespacesInput): Promise<unknown> {
  return callMCPTool("Vercel", "git_namespaces", input);
}
