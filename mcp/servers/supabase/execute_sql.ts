// Supabase.execute_sql: Executes raw SQL in the Postgres database. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ExecuteSqlInput = {
  project_id: string;
  /** The SQL query to execute */
  query: string;
};

export function executeSql(input: ExecuteSqlInput): Promise<unknown> {
  return callMCPTool("Supabase", "execute_sql", input);
}
