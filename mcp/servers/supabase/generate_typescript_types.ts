// Supabase.generate_typescript_types: Generates TypeScript types for a project. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GenerateTypescriptTypesInput = {
  project_id: string;
};

export function generateTypescriptTypes(input: GenerateTypescriptTypesInput): Promise<unknown> {
  return callMCPTool("Supabase", "generate_typescript_types", input);
}
