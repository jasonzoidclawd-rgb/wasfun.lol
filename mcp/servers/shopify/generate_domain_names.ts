// Shopify.generate-domain-names: Suggest available domain names for a Shopify store. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GenerateDomainNamesInput = {
  /** Optional. */
  exactDomain?: string;
  /** REQUIRED — always send this field, in every call. */
  query: string;
  /** Domain of the PreviewStore to use, e.g. */
  store?: string;
  /** Optional. */
  storeName?: string;
};

export function generateDomainNames(input: GenerateDomainNamesInput): Promise<unknown> {
  return callMCPTool("Shopify", "generate-domain-names", input);
}
