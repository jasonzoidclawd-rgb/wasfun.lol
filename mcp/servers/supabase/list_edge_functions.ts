// Supabase.list_edge_functions: Lists all Edge Functions in a Supabase project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListEdgeFunctionsInput = {
  project_id: string;
};

export function listEdgeFunctions(input: ListEdgeFunctionsInput): Promise<unknown> {
  return callMCPTool("Supabase", "list_edge_functions", input);
}
