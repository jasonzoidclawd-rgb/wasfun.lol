// Shopify.test-digital-products-connection: Verify that the connected store can exchange its Admin token and reach the Digital Products connector.
import { callMCPTool } from "../../client.ts";

export type TestDigitalProductsConnectionInput = Record<string, unknown>;

export function testDigitalProductsConnection(input: TestDigitalProductsConnectionInput): Promise<unknown> {
  return callMCPTool("Shopify", "test-digital-products-connection", input);
}
