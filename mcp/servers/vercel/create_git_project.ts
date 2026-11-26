// Vercel.create_git_project: Create a Vercel project linked to an accessible remote Git repository, or reuse the project already linked to it, to automatically deploy changes on every push. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateGitProjectInput = {
  /** Whether to create a preview deployment from the linked repository's production branch. */
  deploy?: boolean;
  /** Vercel project to create or reuse. */
  projectName?: string;
  /** Git provider to link. */
  provider?: "github" | "gitlab" | "bitbucket" | "cursor-origin";
  /** Repository as "owner/name", or a repository URL such as https://github.com/owner/name or https://origin.cursor.com/owner/name. */
  repo: string;
  /** Root-relative directory to build in a monorepo. */
  rootDirectory?: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
};

export function createGitProject(input: CreateGitProjectInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_git_project", input);
}
