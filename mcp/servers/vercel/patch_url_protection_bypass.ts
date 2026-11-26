// Vercel.patch_url_protection_bypass: Change protection bypass for an alias or deployment URL. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type PatchUrlProtectionBypassInput = {
  /** The alias or deployment ID */
  id: string;
  requestBody?: {
      /** Optional instructions for revoking and regenerating a shareable link */
      revoke?: {
        /** Whether or not a new shareable link should be created after the provided secret is revoked */
        regenerate: boolean;
        /** Sharebale link to revoked */
        secret: string;
      };
      /** Optional time the shareable link is valid for in seconds. */
      ttl?: number;
    } | {
      /** Instructions for creating a user scoped protection bypass */
      scope: unknown;
    } | {
      override: {
        action: "create" | "revoke";
        scope: "alias-protection-override";
      };
    };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function patchUrlProtectionBypass(input: PatchUrlProtectionBypassInput): Promise<unknown> {
  return callMCPTool("Vercel", "patch_url_protection_bypass", input);
}
