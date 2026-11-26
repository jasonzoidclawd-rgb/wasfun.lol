// Vercel.search_vercel_documentation: Search Vercel's published documentation for a topic and return relevant excerpts. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type SearchVercelDocumentationInput = {
  /** Maximum number of tokens to include in the result. */
  tokens?: number;
  /** Topic to focus the documentation search on (e.g., 'routing', 'data-fetching'). */
  topic: string;
};

export function searchVercelDocumentation(input: SearchVercelDocumentationInput): Promise<unknown> {
  return callMCPTool("Vercel", "search_vercel_documentation", input);
}
