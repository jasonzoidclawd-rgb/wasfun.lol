// Vercel.web_fetch_vercel_url: Fetch a Vercel deployment URL that the user's Vercel account can access, including deployments protected by Vercel Authentication, and return the response. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type WebFetchVercelUrlInput = {
  /** The full URL of the Vercel deployment including the path (e.g. */
  url: string;
};

export function webFetchVercelUrl(input: WebFetchVercelUrlInput): Promise<unknown> {
  return callMCPTool("Vercel", "web_fetch_vercel_url", input);
}
