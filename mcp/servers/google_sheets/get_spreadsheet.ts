// Google_Sheets.get_spreadsheet: Returns the spreadsheet content for the given spreadsheet.
import { callMCPTool } from "../../client.ts";

export type GetSpreadsheetInput = {
  /** Optional. */
  commentsIncluded?: boolean;
  /** Optional. */
  fields?: Array<string>;
  /** True if grid data should be returned. */
  includeGridData?: boolean;
  /** Optional. */
  ranges?: Array<string>;
  /** Required. */
  spreadsheetId: string;
};

export function getSpreadsheet(input: GetSpreadsheetInput): Promise<unknown> {
  return callMCPTool("Google_Sheets", "get_spreadsheet", input);
}
