// Supabase.get_edge_function: Retrieves file contents for an Edge Function in a Supabase project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetEdgeFunctionInput = {
  function_slug: string;
  project_id: string;
};

export function getEdgeFunction(input: GetEdgeFunctionInput): Promise<unknown> {
  return callMCPTool("Supabase", "get_edge_function", input);
}
