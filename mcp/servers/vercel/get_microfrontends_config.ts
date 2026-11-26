// Vercel.get_microfrontends_config: Get the microfrontends config for a deployment. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetMicrofrontendsConfigInput = {
  /** The unique deployment identifier */
  deploymentId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getMicrofrontendsConfig(input: GetMicrofrontendsConfigInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_microfrontends_config", input);
}
