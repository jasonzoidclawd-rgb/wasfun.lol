// Vercel.create_flag: Create a new feature flag for a project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateFlagInput = {
  /** The project id or name */
  projectIdOrName: string;
  requestBody: {
    /** A description of the flag */
    description?: string;
    environments: Record<string, {
          active: boolean;
          fallthrough: {
              type: unknown;
              variantId: unknown;
            } | {
              base: unknown;
              /** This variant will be used when the base attribute does not exist */
              defaultVariantId: unknown;
              type: unknown;
              /** The distribution for each variant */
              weights: unknown;
            } | {
              base: unknown;
              /** This variant will be used when the base attribute does not exist */
              defaultVariantId: unknown;
              /** The variant to roll away from */
              rollFromVariantId: unknown;
              /** The variant to roll towards */
              rollToVariantId: unknown;
              /** Each slot defines a promille and how long it is served for. */
              slots: unknown;
              /** Epoch ms when the rollout begins */
              startTimestamp: unknown;
              type: unknown;
            };
          pausedOutcome: {
            type: unknown;
            variantId: string;
          };
          /** Allows linking this environment to another environment so this flag will be evaluated with the other flag's configuration */
          reuse?: {
            /** Whether the reuse is active or not */
            active: boolean;
            /** The environment to link to */
            environment: string;
          };
          /** The revision of the environment config */
          revision?: number;
          rules: Array<{
              conditions: unknown;
              id: unknown;
              outcome: unknown;
            }>;
          /** Allows assigning targets to variants while bypassing the flag's rules */
          targets?: Record<string, Record<string, unknown>>;
        }>;
    /** The kind of flag */
    kind: "boolean" | "string" | "number" | "json";
    /** The user ids of the maintainers of the flag */
    maintainerIds?: Array<string>;
    /** Whether this flag is marked as permanent, indicating it should not be removed */
    permanent?: boolean;
    /** A random seed to prevent split points in different flags from having the same targets */
    seed?: number;
    /** A unique (per project) key for the flag, composed of letters, numbers, dashes, and underscores */
    slug: string;
    state?: "active" | "archived";
    /** Tags for categorizing the flag */
    tags?: Array<string>;
    /** The variants of the flag */
    variants?: Array<{
        /** A description of the variant */
        description?: string;
        /** The id of the variant */
        id: string;
        /** A label for the variant */
        label?: string;
        value: string | number | boolean | Record<string, unknown> | Array<unknown>;
      }>;
  };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createFlag(input: CreateFlagInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_flag", input);
}
