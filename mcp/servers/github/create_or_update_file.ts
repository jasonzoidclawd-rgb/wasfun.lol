// github.create_or_update_file: Create or update a single file in a GitHub repository. [can change data]
import { callMCPTool } from "../../client.ts";

export type CreateOrUpdateFileInput = {
  /** Set true to update a symbolic link itself; content must be its new target path. */
  allow_symlink_write?: boolean;
  /** Branch to create/update the file in */
  branch: string;
  /** Content of the file, exactly as it should appear once written. */
  content: string;
  /** Commit message */
  message: string;
  /** Repository owner (username or organization) */
  owner: string;
  /** Path where to create/update the file */
  path: string;
  /** Repository name */
  repo: string;
  /** The blob SHA of the file being replaced. */
  sha?: string;
};

export function createOrUpdateFile(input: CreateOrUpdateFileInput): Promise<unknown> {
  return callMCPTool("github", "create_or_update_file", input);
}
