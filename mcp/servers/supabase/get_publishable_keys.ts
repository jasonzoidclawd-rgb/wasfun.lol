// Supabase.get_publishable_keys: Gets all publishable API keys for a project, including legacy anon keys (JWT-based) and modern publishable keys (format: sb_publishable_...). [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetPublishableKeysInput = {
  project_id: string;
};

export function getPublishableKeys(input: GetPublishableKeysInput): Promise<unknown> {
  return callMCPTool("Supabase", "get_publishable_keys", input);
}
