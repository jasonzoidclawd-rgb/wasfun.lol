// Vercel.create_flag: Create a new feature flag for a project. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateFlagInput = {
  /** The project id or name */
  projectIdOrName: string;
  requestBody: {
    /** A description of the flag */
    description?: string;
    environments: {

      };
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
        value: string | number | boolean | {

          } | Array<unknown>;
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
