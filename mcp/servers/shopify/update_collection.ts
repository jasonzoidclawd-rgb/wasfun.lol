// Shopify.update-collection: Update an existing collection's title, description, image, sort order, or rules. [can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateCollectionInput = {
  /** New HTML description of the collection */
  descriptionHtml?: string;
  /** The collection GID (e.g. */
  id: string;
  /** New collection image. */
  image?: {
    /** Image alt text */
    altText?: string;
    /** Publicly accessible HTTPS image URL for the collection */
    url: string;
  };
  /** Updated rules for a smart collection. */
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
  /** New sort order for products in the collection */
  sortOrder?: "ALPHA_ASC" | "ALPHA_DESC" | "BEST_SELLING" | "CREATED" | "CREATED_DESC" | "MANUAL" | "PRICE_ASC" | "PRICE_DESC";
  /** New collection title */
  title?: string;
};

export function updateCollection(input: UpdateCollectionInput): Promise<unknown> {
  return callMCPTool("Shopify", "update-collection", input);
}
