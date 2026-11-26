// Vercel.add_route: Add a single routing rule to a project at a specified position. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type AddRouteInput = {
  projectId: string;
  requestBody?: {
    /** Controls where the route is inserted. */
    position?: {
      /** "after"/"before" require referenceId. */
      placement?: "start" | "end" | "after" | "before";
      /** Route ID to insert after/before. */
      referenceId?: string;
    };
    route: {
      description?: string;
      enabled?: boolean;
      name: string;
      route: {
        caseSensitive?: boolean;
        dest?: string;
        has?: Array<{
            key?: string;
            type?: "host" | "header" | "cookie" | "query";
            value?: string;
          }>;
        headers?: Record<string, unknown>;
        missing?: Array<{
            key?: string;
            type?: "host" | "header" | "cookie" | "query";
            value?: string;
          }>;
        respectOriginCacheControl?: boolean;
        src: string;
        status?: number;
        transforms?: Array<{
            args?: unknown;
            env?: Array<unknown>;
            op?: "append" | "set" | "delete";
            target?: Record<string, unknown>;
            type?: "request.headers" | "request.query" | "response.headers";
          }>;
      };
      /** Pattern syntax type. */
      srcSyntax?: "equals" | "path-to-regexp" | "regex";
    };
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function addRoute(input: AddRouteInput): Promise<unknown> {
  return callMCPTool("Vercel", "add_route", input);
}
