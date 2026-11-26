// Vercel.edit_route: Replace a routing rule identified by its ID, or restore it from the current production version. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type EditRouteInput = {
  projectId: string;
  requestBody: {
      /** If true, restores the staged route to the value in the production version. */
      restore?: boolean;
      /** The full route object to replace the existing route with */
      route: {
        description?: string;
        enabled?: boolean;
        name: string;
        route: {
          caseSensitive?: boolean;
          dest?: string;
          has?: Array<{
              key?: unknown;
              type?: unknown;
              value?: unknown;
            }>;
          headers?: Record<string, unknown>;
          missing?: Array<{
              key?: unknown;
              type?: unknown;
              value?: unknown;
            }>;
          respectOriginCacheControl?: boolean;
          src: string;
          status?: number;
          transforms?: Array<{
              args?: unknown;
              env?: unknown;
              op?: unknown;
              target?: unknown;
              type?: unknown;
            }>;
        };
        /** Pattern syntax type. */
        srcSyntax?: "equals" | "path-to-regexp" | "regex";
      };
    } | {
      restore: true;
      /** The full route object to replace the existing route with */
      route?: {
        description?: string;
        enabled?: boolean;
        name: string;
        route: {
          caseSensitive?: boolean;
          dest?: string;
          has?: Array<{
              key?: unknown;
              type?: unknown;
              value?: unknown;
            }>;
          headers?: Record<string, unknown>;
          missing?: Array<{
              key?: unknown;
              type?: unknown;
              value?: unknown;
            }>;
          respectOriginCacheControl?: boolean;
          src: string;
          status?: number;
          transforms?: Array<{
              args?: unknown;
              env?: unknown;
              op?: unknown;
              target?: unknown;
              type?: unknown;
            }>;
        };
        /** Pattern syntax type. */
        srcSyntax?: "equals" | "path-to-regexp" | "regex";
      };
    };
  routeId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function editRoute(input: EditRouteInput): Promise<unknown> {
  return callMCPTool("Vercel", "edit_route", input);
}
