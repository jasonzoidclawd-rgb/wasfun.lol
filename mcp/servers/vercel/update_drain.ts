// Vercel.update_drain: Update an existing drain by ID: name, project scope, filter, schemas, delivery destination, sampling, transforms, or enabled/disabled status. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateDrainInput = unknown;

export function updateDrain(input: UpdateDrainInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_drain", input);
}
