// Vercel.generate_route: Generate a routing rule configuration from a natural language description. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type GenerateRouteInput = {
  projectId: string;
  requestBody?: {
    currentRoute?: {
      actions: Array<{
          dest?: string;
          headers?: Array<{
              key?: unknown;
              op?: unknown;
              value?: unknown;
            }>;
          status?: number;
          subType?: string;
          type?: string;
        }>;
      conditions?: Array<{
          field?: string;
          key?: string;
          missing?: boolean;
          operator?: string;
          value?: string;
        }>;
      description?: string;
      name?: string;
      pathCondition: {
        syntax?: string;
        value?: string;
      };
    };
    prompt: string;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function generateRoute(input: GenerateRouteInput): Promise<unknown> {
  return callMCPTool("Vercel", "generate_route", input);
}
