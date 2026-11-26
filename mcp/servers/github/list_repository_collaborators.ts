// github.list_repository_collaborators: List collaborators of a GitHub repository.
import { callMCPTool } from "../../client.ts";

export type ListRepositoryCollaboratorsInput = {
  /** Filter by affiliation. */
  affiliation?: "outside" | "direct" | "all";
  /** Repository owner */
  owner: string;
  /** Page number for pagination (default 1, min 1) */
  page?: number;
  /** Results per page for pagination (default 30, min 1, max 100) */
  perPage?: number;
  /** Repository name */
  repo: string;
};

export function listRepositoryCollaborators(input: ListRepositoryCollaboratorsInput): Promise<unknown> {
  return callMCPTool("github", "list_repository_collaborators", input);
}
