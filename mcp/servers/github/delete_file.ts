// github.delete_file: Delete a file from a GitHub repository [can change data]
import { callMCPTool } from "../../client.ts";

export type DeleteFileInput = {
  /** Branch to delete the file from */
  branch: string;
  /** Commit message */
  message: string;
  /** Repository owner (username or organization) */
  owner: string;
  /** Path to the file to delete */
  path: string;
  /** Repository name */
  repo: string;
};

export function deleteFile(input: DeleteFileInput): Promise<unknown> {
  return callMCPTool("github", "delete_file", input);
}
