// Supabase.create_edge_function_secret: Creates or updates an Edge Function secret for the project. [can change data]
import { callMCPTool } from "../../client.ts";

export type CreateEdgeFunctionSecretInput = {
  name: string;
  project_id: string;
  /** Set to true to ask the user for a new value even if this secret was updated in the last 10 minutes. */
  replace?: boolean;
};

export function createEdgeFunctionSecret(input: CreateEdgeFunctionSecretInput): Promise<unknown> {
  return callMCPTool("Supabase", "create_edge_function_secret", input);
}
