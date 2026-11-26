// github.fork_repository: Fork a GitHub repository to your account or specified organization [can change data]
import { callMCPTool } from "../../client.ts";

export type ForkRepositoryInput = {
  /** Organization to fork to */
  organization?: string;
  /** Repository owner */
  owner: string;
  /** Repository name */
  repo: string;
};

export function forkRepository(input: ForkRepositoryInput): Promise<unknown> {
  return callMCPTool("github", "fork_repository", input);
}
