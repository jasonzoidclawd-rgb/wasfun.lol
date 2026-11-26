// Google_Sheets.update_spreadsheet: Applies one or more updates to the spreadsheet. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateSpreadsheetInput = {
  /** Required. */
  requests: Array<Record<string, unknown>>;
  /** Required. */
  spreadsheetId: string;
  /** Optional. */
  writeControl?: unknown;
};

export function updateSpreadsheet(input: UpdateSpreadsheetInput): Promise<unknown> {
  return callMCPTool("Google_Sheets", "update_spreadsheet", input);
}
