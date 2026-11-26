// Google_Sheets.copy_sheet_to_another_spreadsheet: Copies a single sheet from a spreadsheet to another spreadsheet. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type CopySheetToAnotherSpreadsheetInput = {
  /** Required. */
  destinationSpreadsheetId: string;
  /** Required. */
  sheetId: number;
  /** Required. */
  spreadsheetId: string;
};

export function copySheetToAnotherSpreadsheet(input: CopySheetToAnotherSpreadsheetInput): Promise<unknown> {
  return callMCPTool("Google_Sheets", "copy_sheet_to_another_spreadsheet", input);
}
