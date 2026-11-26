// Vercel.get_webhooks: List the team's webhooks, optionally filtered to a single project by projectId. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetWebhooksInput = {
  projectId?: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getWebhooks(input: GetWebhooksInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_webhooks", input);
}
