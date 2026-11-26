// Vercel.patch_edge_config_items: Apply a batch of item changes to a Global Config (Edge Config) by ID. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type PatchEdgeConfigItemsInput = {
  edgeConfigId: string;
  requestBody?: {
    items: Array<{
            description?: unknown;
            key: string;
            operation: "create";
            value: unknown;
          } | {
            description?: unknown;
            key: string;
            operation: "update" | "upsert";
            value: unknown;
          } | {
            description: unknown;
            key: string;
            operation: "update" | "upsert";
            value?: unknown;
          } | {
            description?: unknown;
            key: unknown;
            operation: "delete";
            value?: unknown;
          }>;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function patchEdgeConfigItems(input: PatchEdgeConfigItemsInput): Promise<unknown> {
  return callMCPTool("Vercel", "patch_edge_config_items", input);
}
