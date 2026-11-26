// Vercel.update_session_network_policy: Replaces the network access policy of a running session. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateSessionNetworkPolicyInput = {
  requestBody?: {
      /** List of IP address ranges (in CIDR notation) the sandbox is allowed to connect to. */
      allowedCIDRs?: Array<string>;
      /** List of domain names the sandbox is allowed to connect to. */
      allowedDomains?: Array<string>;
      /** List of IP address ranges (in CIDR notation) the sandbox is blocked from connecting to. */
      deniedCIDRs?: Array<string>;
      /** HTTP header injection rules for outgoing requests matching specific domains. */
      injectionRules?: Array<{
          /** The domain (or pattern) of requests to add headers for. */
          domain: string;
          /** HTTP headers to inject into requests for this domain. */
          headers: Record<string, string>;
          /** Optional L7 match. */
          match?: {
            /** Header matchers. */
            headers?: Array<unknown>;
            /** HTTP methods to match. */
            method?: Array<unknown>;
            /** Match on the request path. */
            path?: {
              /** Match the value exactly. */
              exact?: unknown;
              /** Match values that start with the given prefix. */
              startsWith?: unknown;
            };
            /** Query-string entry matchers. */
            queryString?: Array<unknown>;
          };
        }>;
      /** The network access policy mode. */
      mode: "allow-all" | "deny-all" | "custom" | "default-allow" | "default-deny";
    } | {
      allow?: Array<string> | Record<string, Array<{
              /** HTTP/1.1 proxy URL to forward traffic to. */
              forwardURL?: unknown;
              /** Optional L7 match. */
              match?: unknown;
              /** Answer matching requests from the proxy with this response instead of forwarding them to the origin. */
              response?: unknown;
              transform?: unknown;
            }>>;
      subnets?: {
        allow?: Array<string>;
        deny?: Array<string>;
      };
    };
  /** The unique identifier of the session to update the network policy for. */
  sessionId: string;
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function updateSessionNetworkPolicy(input: UpdateSessionNetworkPolicyInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_session_network_policy", input);
}
