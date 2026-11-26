// github.get_file_contents: Get the contents of a file or directory from a GitHub repository
import { callMCPTool } from "../../client.ts";

export type GetFileContentsInput = {
  /** Subset of fields to return for each entry when the path is a directory. */
  fields?: Array<"type" | "name" | "path" | "size" | "sha" | "url" | "git_url" | "html_url" | "download_url">;
  /** Repository owner (username or organization) */
  owner: string;
  /** Path to file/directory */
  path?: string;
  /** Accepts optional git refs such as `refs/tags/{tag}`, `refs/heads/{branch}` or `refs/pull/{pr_number}/head` */
  ref?: string;
  /** Repository name */
  repo: string;
  /** Accepts optional commit SHA. */
  sha?: string;
};

export function getFileContents(input: GetFileContentsInput): Promise<unknown> {
  return callMCPTool("github", "get_file_contents", input);
}
