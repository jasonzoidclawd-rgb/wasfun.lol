// github.push_files: Push multiple files to a GitHub repository in a single commit [can change data]
import { callMCPTool } from "../../client.ts";

export type PushFilesInput = {
  /** Branch to push to */
  branch: string;
  /** Array of file objects to push, each object with path (string) and content (string) */
  files: Array<{
      /** file content */
      content: string;
      /** path to the file */
      path: string;
    }>;
  /** Commit message */
  message: string;
  /** Repository owner */
  owner: string;
  /** Repository name */
  repo: string;
};

export function pushFiles(input: PushFilesInput): Promise<unknown> {
  return callMCPTool("github", "push_files", input);
}
