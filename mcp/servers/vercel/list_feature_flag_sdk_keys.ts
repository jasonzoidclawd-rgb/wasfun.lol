// Vercel.list_feature_flag_sdk_keys: List a project's feature flag SDK keys and their metadata, with masked key values. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListFeatureFlagSdkKeysInput = {
  /** The project id or name */
  projectIdOrName: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function listFeatureFlagSdkKeys(input: ListFeatureFlagSdkKeysInput): Promise<unknown> {
  return callMCPTool("Vercel", "list_feature_flag_sdk_keys", input);
}
