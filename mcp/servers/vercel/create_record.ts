// Vercel.create_record: Creates a DNS record for a domain. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CreateRecordInput = {
  /** The domain used to create the DNS record. */
  domain: string;
  requestBody: {
      /** A comment to add context on what this DNS record is for */
      comment?: string;
      /** A subdomain name or an empty string for the root domain. */
      name: string;
      /** The TTL value. */
      ttl?: number;
      /** Must be of type `A`. */
      type: "A";
      /** The record value must be a valid IPv4 address. */
      value: string;
    } | {
      /** A comment to add context on what this DNS record is for */
      comment?: string;
      /** A subdomain name or an empty string for the root domain. */
      name: string;
      /** The TTL value. */
      ttl?: number;
      /** Must be of type `AAAA`. */
      type: "AAAA";
      /** An AAAA record pointing to an IPv6 address. */
      value: string;
    } | {
      /** A comment to add context on what this DNS record is for */
      comment?: string;
      /** A subdomain name or an empty string for the root domain. */
      name: string;
      /** The TTL value. */
      ttl?: number;
      /** Must be of type `ALIAS`. */
      type: "ALIAS";
      /** An ALIAS virtual record pointing to a hostname resolved to an A record on server side. */
      value: string;
    } | {
      /** A comment to add context on what this DNS record is for */
      comment?: string;
      /** A subdomain name or an empty string for the root domain. */
      name: string;
      /** The TTL value. */
      ttl?: number;
      /** Must be of type `CAA`. */
      type: "CAA";
      /** A CAA record to specify which Certificate Authorities (CAs) are allowed to issue certificates for the domain. */
      value: string;
    } | {
      /** A comment to add context on what this DNS record is for */
      comment?: string;
      /** A subdomain name or an empty string for the root domain. */
      name: string;
      /** The TTL value. */
      ttl?: number;
      /** Must be of type `CNAME`. */
      type: "CNAME";
      /** A CNAME record mapping to another domain name. */
      value?: string;
    } | {
      /** A comment to add context on what this DNS record is for */
      comment?: string;
      mxPriority: number;
      /** A subdomain name or an empty string for the root domain. */
      name: string;
      /** The TTL value. */
      ttl?: number;
      /** Must be of type `MX`. */
      type: "MX";
      /** An MX record specifying the mail server responsible for accepting messages on behalf of the domain name. */
      value: string;
    } | {
      /** A comment to add context on what this DNS record is for */
      comment?: string;
      name: unknown;
      srv: {
        port: number | null;
        priority: number | null;
        target: string;
        weight: number | null;
      };
      /** The TTL value. */
      ttl?: number;
      /** Must be of type `SRV`. */
      type: "SRV";
    } | {
      /** A comment to add context on what this DNS record is for */
      comment?: string;
      name: unknown;
      /** The TTL value. */
      ttl?: number;
      /** Must be of type `TXT`. */
      type: "TXT";
      /** A TXT record containing arbitrary text. */
      value: string;
    } | {
      /** A comment to add context on what this DNS record is for */
      comment?: string;
      /** A subdomain name. */
      name: string;
      /** The TTL value. */
      ttl?: number;
      /** Must be of type `NS`. */
      type: "NS";
      /** An NS domain value. */
      value?: string;
    } | {
      /** A comment to add context on what this DNS record is for */
      comment?: string;
      https: {
        params?: string;
        priority: number | null;
        target: string;
      };
      name: unknown;
      /** The TTL value. */
      ttl?: number;
      /** Must be of type `HTTPS`. */
      type: "HTTPS";
    };
  /** Team slug to use for this operation. */
  slug?: string;
  /** Team ID to use for this operation. */
  teamId?: string;
};

export function createRecord(input: CreateRecordInput): Promise<unknown> {
  return callMCPTool("Vercel", "create_record", input);
}
