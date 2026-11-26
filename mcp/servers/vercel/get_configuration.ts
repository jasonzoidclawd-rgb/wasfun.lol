// Vercel.get_configuration: Retrieve an installed integration configuration by ID. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetConfigurationInput = {
  /** ID of the configuration to check */
  id: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getConfiguration(input: GetConfigurationInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_configuration", input);
}
