// Gmail.forward: Forwards a specific email message in the authenticated user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type ForwardInput = {
  /** Optional. */
  attachments?: Array<unknown>;
  /** Optional. */
  bcc?: Array<string>;
  /** Optional. */
  cc?: Array<string>;
  /** Optional. */
  forwardText?: string;
  /** Optional. */
  htmlBody?: string;
  /** Optional. */
  includeSignature?: boolean;
  /** Required. */
  messageId: string;
  /** Optional. */
  to?: Array<string>;
};

export function forward(input: ForwardInput): Promise<unknown> {
  return callMCPTool("Gmail", "forward", input);
}
