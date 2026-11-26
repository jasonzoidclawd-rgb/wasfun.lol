// Vercel.import-claude-motion-from-url: Import a Claude motion into a protected Vercel deployment from an authenticated URL. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ImportClaudeMotionFromUrlInput = {
  /** Stable Claude artifact ID, unchanged on re-send. */
  claude_design_project_id?: string;
  /** Required access token supplied separately by Claude. */
  download_token: string;
  /** Vercel team ID or slug for the import. */
  teamId?: string;
  /** Suggested title for the imported artifact. */
  title?: string;
  /** Direct HTTPS artifact URL on claudeusercontent.com. */
  url: string;
};

export function importClaudeMotionFromUrl(input: ImportClaudeMotionFromUrlInput): Promise<unknown> {
  return callMCPTool("Vercel", "import-claude-motion-from-url", input);
}
