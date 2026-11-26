// Vercel.get_access_to_vercel_url: Create or reuse a shareable link for a protected Vercel deployment that the user's Vercel account can access. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetAccessToVercelUrlInput = {
  /** The team ID or slug that owns the deployment. */
  teamId?: string;
  /** The full URL of the Vercel deployment (e.g. */
  url: string;
};

export function getAccessToVercelUrl(input: GetAccessToVercelUrlInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_access_to_vercel_url", input);
}
