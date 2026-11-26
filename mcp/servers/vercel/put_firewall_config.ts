// Vercel.put_firewall_config: Set a project's entire firewall configuration to the provided rules and settings, creating it or overwriting the existing configuration. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type PutFirewallConfigInput = {
  projectId: string;
  requestBody: {
    botIdEnabled?: boolean;
    /** Custom Ruleset */
    crs?: {
      /** Generic Attack - Provide broad protection from various undefined or novel attack vectors. */
      gen?: {
        action: "deny" | "log";
        active: boolean;
      };
      /** Java Attack - Mitigate risks of exploitation targeting Java-based applications or components. */
      java?: {
        action: "deny" | "log";
        active: boolean;
      };
      /** Local File Inclusion Attack - Prevent unauthorized access to local files through web applications. */
      lfi?: {
        action: "deny" | "log";
        active: boolean;
      };
      /** Multipart Attack - Block attempts to bypass security controls using multipart/form-data encoding. */
      ma?: {
        action: "deny" | "log";
        active: boolean;
      };
      /** PHP Attack - Safeguard against vulnerability exploits in PHP-based applications. */
      php?: {
        action: "deny" | "log";
        active: boolean;
      };
      /** Remote Execution Attack - Prevent unauthorized execution of remote scripts or commands. */
      rce?: {
        action: "deny" | "log";
        active: boolean;
      };
      /** Remote File Inclusion Attack - Prohibit unauthorized upload or execution of remote files. */
      rfi?: {
        action: "deny" | "log";
        active: boolean;
      };
      /** Scanner Detection - Detect and prevent reconnaissance activities from network scanning tools. */
      sd?: {
        action: "deny" | "log";
        active: boolean;
      };
      /** Session Fixation Attack - Prevent unauthorized takeover of user sessions by enforcing unique session IDs. */
      sf?: {
        action: "deny" | "log";
        active: boolean;
      };
      /** SQL Injection Attack - Prohibit unauthorized use of SQL commands to manipulate databases. */
      sqli?: {
        action: "deny" | "log";
        active: boolean;
      };
      /** XSS Attack - Prevent injection of malicious scripts into trusted webpages. */
      xss?: {
        action: "deny" | "log";
        active: boolean;
      };
    };
    firewallEnabled: boolean;
    ips?: Array<{
        action: "deny" | "challenge" | "log" | "bypass";
        hostname: string;
        id?: string;
        ip: string;
        notes?: string;
      }>;
    logHeaders?: string | Array<string>;
    managedRules?: Record<string, unknown>;
    rules?: Array<{
        action: {
          mitigate?: {
            action: "log" | "challenge" | "deny" | "bypass" | "rate_limit" | "redirect";
            actionDuration?: unknown | unknown;
            bypassSystem?: unknown | unknown;
            logHeaders?: unknown;
            rateLimit?: unknown;
            redirect?: unknown;
          };
        };
        active: boolean;
        conditionGroup: Array<{
            conditions: Array<unknown>;
          }>;
        description?: string;
        id?: string;
        name: string;
        valid?: boolean;
        validationErrors?: Array<string> | string;
      }>;
    rulesets?: Array<{
          action?: {
            mitigate?: {
              action: unknown;
            };
          };
          active: boolean;
          conditionGroup: Array<{
              conditions: unknown;
            }>;
          description?: string;
          id?: string;
          name: string;
          valid?: boolean;
          validationErrors?: Array<unknown> | string;
        }> | Record<string, {
          action: "deny" | "challenge" | "log" | "allow";
        }>;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function putFirewallConfig(input: PutFirewallConfigInput): Promise<unknown> {
  return callMCPTool("Vercel", "put_firewall_config", input);
}
