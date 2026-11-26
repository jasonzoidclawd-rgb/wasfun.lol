// Shopify.create-collection: Create a new collection in the connected Shopify store and publish it to the Online Store. [can change data]
import { callMCPTool } from "../../client.ts";

export type CreateCollectionInput = {
  /** HTML description of the collection */
  descriptionHtml?: string;
  /** Collection image. */
  image?: {
    /** Image alt text */
    altText?: string;
    /** Publicly accessible HTTPS image URL for the collection */
    url: string;
  };
  /** Product GIDs to add to a manual collection (e.g. */
  productIds?: Array<string>;
  /** Rules for a smart collection. */
  ruleSet?: {
    /** true = products match ANY rule (OR), false = products match ALL rules (AND) */
    appliedDisjunctively: boolean;
    rules: Array<{
        /** Rule column: TAG, VENDOR, TYPE, TITLE, VARIANT_PRICE, etc. */
        column: string;
        /** The value to match against (e.g. */
        condition: string;
        /** Rule relation: EQUALS, NOT_EQUALS, CONTAINS, NOT_CONTAINS, STARTS_WITH, ENDS_WITH, GREATER_THAN, LESS_THAN */
        relation: string;
      }>;
  };
  /** The order in which products are sorted in the collection */
  sortOrder?: "ALPHA_ASC" | "ALPHA_DESC" | "BEST_SELLING" | "CREATED" | "CREATED_DESC" | "MANUAL" | "PRICE_ASC" | "PRICE_DESC";
  /** The collection title */
  title: string;
};

export function createCollection(input: CreateCollectionInput): Promise<unknown> {
  return callMCPTool("Shopify", "create-collection", input);
}
