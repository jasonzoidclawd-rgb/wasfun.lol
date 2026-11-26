// Supabase.apply_migration: Applies a migration to the database. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ApplyMigrationInput = {
  /** The name of the migration in snake_case */
  name: string;
  project_id: string;
  /** The SQL query to apply */
  query: string;
};

export function applyMigration(input: ApplyMigrationInput): Promise<unknown> {
  return callMCPTool("Supabase", "apply_migration", input);
}
