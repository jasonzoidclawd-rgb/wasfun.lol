// Supabase.deploy_edge_function: Deploys an Edge Function to a Supabase project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type DeployEdgeFunctionInput = {
  /** The entrypoint of the function */
  entrypoint_path: string;
  /** The files to upload. */
  files: Array<{
      content: string;
      name: string;
    }>;
  /** The import map for the function. */
  import_map_path?: string;
  /** The name of the function */
  name: string;
  project_id: string;
  /** Whether to require a valid JWT in the Authorization header. */
  verify_jwt: boolean;
};

export function deployEdgeFunction(input: DeployEdgeFunctionInput): Promise<unknown> {
  return callMCPTool("Supabase", "deploy_edge_function", input);
}
