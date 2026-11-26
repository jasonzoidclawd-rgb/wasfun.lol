// github.run_secret_scanning: Scan files, content, or recent changes for secrets such as API keys, passwords, tokens, and credentials. [can change data]
import { callMCPTool } from "../../client.ts";

export type RunSecretScanningInput = {
  /** A single string or an array of strings containing file contents, snippets, or diff hunks to scan for secrets. */
  files: string | Array<string>;
  /** Repository owner */
  owner: string;
  /** Repository name */
  repo: string;
};

export function runSecretScanning(input: RunSecretScanningInput): Promise<unknown> {
  return callMCPTool("github", "run_secret_scanning", input);
}
