// Supabase.list_tables: Lists all tables in one or more schemas. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListTablesInput = {
  project_id: string;
  /** List of schemas to include. */
  schemas: Array<string>;
  /** When true, includes column details, primary keys, and foreign key constraints. */
  verbose: boolean;
};

export function listTables(input: ListTablesInput): Promise<unknown> {
  return callMCPTool("Supabase", "list_tables", input);
}
