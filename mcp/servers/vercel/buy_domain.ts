// Vercel.buy_domain: Executes a single-domain registration previously quoted by get_purchase_quote (product:domain); this tool rejects calls without a valid quote. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type BuyDomainInput = {
  /** Whether to auto-renew at the end of the term. */
  autoRenew?: boolean;
  /** Set true to execute the purchase; requires the idempotencyKey from get_purchase_quote. */
  confirm?: boolean;
  /** Registrant (WHOIS) contact. */
  contact?: {
    /** Street address line of the registrant's postal address. */
    address1: string;
    /** City of the registrant's postal address. */
    city: string;
    /** Organization name for the registrant when registering on behalf of a company. */
    companyName?: string;
    /** Two-letter ISO country code, e.g. */
    country: string;
    /** Registrant's contact email address. */
    email: string;
    /** Registrant's first (given) name. */
    firstName: string;
    /** Registrant's last (family) name. */
    lastName: string;
    /** Registrant's phone number in international E.164 format, e.g. */
    phone: string;
    /** State, province, or region of the registrant's postal address. */
    state: string;
    /** Postal or ZIP code of the registrant's postal address. */
    zip: string;
  };
  /** The domain to register, e.g. */
  domain: string;
  /** Required on confirm: the purchasePrice (USD) from the quote. */
  expectedPrice?: number;
  /** The idempotencyKey returned by get_purchase_quote. */
  idempotencyKey?: string;
  /** The ID or slug of the team that owns the resource. */
  teamId: string;
  /** Registration term in years. */
  years?: number;
};

export function buyDomain(input: BuyDomainInput): Promise<unknown> {
  return callMCPTool("Vercel", "buy_domain", input);
}
