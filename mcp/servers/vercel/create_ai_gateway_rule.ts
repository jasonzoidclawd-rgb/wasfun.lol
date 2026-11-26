// Vercel.create_ai_gateway_rule: Use this when adding a Vercel AI Gateway routing rule that sends requests for one model to another model (type rewrite) or rejects them (type deny). [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateAiGatewayRuleInput = {
  requestBody: {
    /** Required when `type` is `rewrite`. */
    action?: {
      /** Why the model is denied. */
      reason?: string;
      /** The model that serves the request: a catalog model, or one of your virtual models as `vmc/<slug>`. */
      rewriteModel?: string;
    };
    /** A free-text note about the rule. */
    description?: string;
    /** Whether the rule is enabled. */
    enabled?: boolean;
    match: {
      /** The model that the rule applies to. */
      model: string;
    };
    /** `rewrite` sends requests for the matched model to another model. */
    type: "rewrite" | "deny";
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createAiGatewayRule(input: CreateAiGatewayRuleInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_ai_gateway_rule", input);
}
