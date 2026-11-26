// Vercel.create_ai_gateway_virtual_model: Use this when creating a Vercel AI Gateway virtual model, a reusable model configuration that every request of the team can call as vmc/<slug>. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateAiGatewayVirtualModelInput = {
  requestBody: {
    /** Allow fallback from fast to standard providers on failure. */
    allowFallbackFromFast?: boolean;
    /** The BYOK credentials that this virtual model can use. */
    byokCredentialIds?: Array<string>;
    /** Use caching if available. */
    caching?: "@default" | "auto";
    description?: string;
    /** Only use providers that do not train on prompts. */
    disallowPromptTraining?: boolean;
    /** The name shown in the UI. */
    displayName?: string;
    /** Limit providers to those with these features. */
    has?: Array<"implicit-caching" | "reasoning" | "structured-output" | "tool-use" | "vision">;
    /** Only use HIPAA-compliant providers. */
    hipaaCompliant?: boolean;
    /** The region that requests are pinned to. */
    inferenceRegion?: {
      /** The geo zone, for example `us` or `eu`. */
      geoRegion?: string;
      /** Region overrides for each provider, keyed by provider slug. */
      providers?: Record<string, {
            /** The geo zone, for example `us` or `eu`. */
            geoRegion?: string;
            /** The pin scope: `zone` (a geo zone) or `global`. */
            scope?: "zone" | "global";
          } | null>;
      /** The pin scope: `zone` (a geo zone) or `global`. */
      scope?: "zone" | "global";
    };
    /** The model that the virtual model resolves to: a catalog model such as `openai/gpt-4o-mini`, or one of your team's private models as `private/<slug>`. */
    modelSlug?: string;
    /** The ordered fallback models, optionally led by one conditional `{ model, when }` entry. */
    models?: Array<string | {
          /** A model ID: a catalog model such as `openai/gpt-4o`, or one of your team's private models as `private/<slug>`. */
          model: string;
          /** The fallback model is used when the answers of the primary model match this condition. */
          when: {
            /** Nested conditions. */
            all?: Array<unknown>;
            /** Nested conditions. */
            any?: Array<unknown>;
            atLeast?: {
              /** Nested conditions. */
              conditions: unknown;
              /** Must not be more than the number of conditions. */
              count: unknown;
            };
            confidenceBelow?: number;
            /** A `[lower, upper]` pair. */
            probabilityBetween?: Array<unknown>;
            /** The question to check, with `confidenceBelow` or `probabilityBetween`. */
            question?: string;
          };
        }>;
    /** Observability tags attached to requests through this virtual model. */
    observabilityTags?: Array<string>;
    /** Restrict routing to these providers. */
    providerOnly?: Array<string>;
    /** Provider-specific options, keyed by provider slug. */
    providerOptions?: Record<string, Record<string, unknown>>;
    /** The providers to try, in order. */
    providerOrder?: Array<string>;
    /** Provider timeouts in milliseconds. */
    providerTimeouts?: "@default" | {
        /** The timeout for each provider that uses a BYOK credential, keyed by provider slug. */
        byok?: Record<string, number>;
      };
    /** The service tier for providers that support it. */
    serviceTier?: "@default" | "flex" | "priority" | "fast";
    /** Rank eligible providers by an attribute. */
    sort?: "@default" | "cost" | "ttft" | "tps" | "price" | "latency" | "throughput";
    /** Only use the fastest providers, with short timeouts. */
    speed?: "fast";
    /** The lifecycle status: `draft`, `active`, or `archived`. */
    status?: string;
    /** The slug of the virtual model. */
    virtualModelSlug: string;
    /** Only use providers that do not train on prompts. */
    zeroDataRetention?: boolean;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createAiGatewayVirtualModel(input: CreateAiGatewayVirtualModelInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_ai_gateway_virtual_model", input);
}
