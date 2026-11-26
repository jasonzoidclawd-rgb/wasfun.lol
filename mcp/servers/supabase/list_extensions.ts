// Supabase.list_extensions: Lists all extensions in the database. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListExtensionsInput = {
  project_id: string;
};

export function listExtensions(input: ListExtensionsInput): Promise<unknown> {
  return callMCPTool("Supabase", "list_extensions", input);
}
