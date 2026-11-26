// Vercel.get_deployment_feature_flags: Retrieve the feature flags of a deployment by its deployment ID. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetDeploymentFeatureFlagsInput = {
  deploymentId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function getDeploymentFeatureFlags(input: GetDeploymentFeatureFlagsInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_deployment_feature_flags", input);
}
