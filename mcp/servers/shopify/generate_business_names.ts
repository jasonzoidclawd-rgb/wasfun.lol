// Shopify.generate-business-names: Generate business name ideas for someone starting a Shopify store. [asks for approval in the connector settings]
import { callMCPTool } from "../../client.ts";

export type GenerateBusinessNamesInput = {
  /** REQUIRED — always send this field. */
  description: string;
  /** Domain of the PreviewStore to use, e.g. */
  store?: string;
};

export function generateBusinessNames(input: GenerateBusinessNamesInput): Promise<unknown> {
  return callMCPTool("Shopify", "generate-business-names", input);
}
