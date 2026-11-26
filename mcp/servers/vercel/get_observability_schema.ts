// Vercel.get_observability_schema: Retrieve the available Vercel observability metrics and their query schemas. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GetObservabilitySchemaInput = Record<string, unknown>;

export function getObservabilitySchema(input: GetObservabilitySchemaInput): Promise<unknown> {
  return callMCPTool("Vercel", "get_observability_schema", input);
}
