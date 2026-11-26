// Shopify.create-discount: Create a percentage-based discount code for the connected Shopify store. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateDiscountInput = {
  /** The discount code customers will enter */
  code: string;
  /** Scope the discount to every product in a collection the merchant already has (e.g. */
  collectionId?: string;
  /** Set to "all_customers" once the merchant has explicitly confirmed they want this discount available to every customer. */
  customerEligibility?: "all_customers";
  /** Customer segment names to scope the discount to (e.g. */
  customerSegments?: Array<string>;
  /** ISO 8601 end date (defaults to no end date) */
  endsAt?: string;
  /** Minimum order subtotal required to use the discount (must be greater than 0). */
  minimumPurchaseAmount?: number;
  /** Minimum number of items required to use the discount. */
  minimumQuantity?: number;
  /** The discount percentage (1-100) */
  percentage: number;
  /** Scope the discount to specific products. */
  productIds?: Array<string>;
  /** ISO 8601 start date. */
  startsAt?: string;
  /** The title of the discount */
  title: string;
};

export function createDiscount(input: CreateDiscountInput): Promise<unknown> {
  return callMCPTool("Shopify", "create-discount", input);
}
