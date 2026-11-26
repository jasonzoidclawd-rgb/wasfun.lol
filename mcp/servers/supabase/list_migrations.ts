// Supabase.list_migrations: Lists all migrations in the database. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type ListMigrationsInput = {
  project_id: string;
};

export function listMigrations(input: ListMigrationsInput): Promise<unknown> {
  return callMCPTool("Supabase", "list_migrations", input);
}
