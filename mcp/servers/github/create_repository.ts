// github.create_repository: Create a new GitHub repository in your account or specified organization [can change data]
import { callMCPTool } from "../../client.ts";

export type CreateRepositoryInput = {
  /** Initialize with README */
  autoInit?: boolean;
  /** Repository description */
  description?: string;
  /** Repository name */
  name: string;
  /** Organization to create the repository in (omit to create in your personal account) */
  organization?: string;
  /** Whether the repository should be private. */
  private?: boolean;
};

export function createRepository(input: CreateRepositoryInput): Promise<unknown> {
  return callMCPTool("github", "create_repository", input);
}
