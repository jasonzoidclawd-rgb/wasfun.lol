// Gmail.update_label: Modifies an existing label's name, color, and visibility settings in the user's Gmail account. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateLabelInput = {
  /** Deprecated: Do not use. */
  color?: unknown;
  /** Optional. */
  colorPreset?: "LABEL_COLOR_PRESET_UNSPECIFIED" | "LABEL_COLOR_PRESET_BLACK" | "LABEL_COLOR_PRESET_DARK_GRAY" | "LABEL_COLOR_PRESET_GRAY" | "LABEL_COLOR_PRESET_LIGHT_GRAY" | "LABEL_COLOR_PRESET_WHITE" | "LABEL_COLOR_PRESET_RED" | "LABEL_COLOR_PRESET_ORANGE" | "LABEL_COLOR_PRESET_YELLOW" | "LABEL_COLOR_PRESET_GREEN" | "LABEL_COLOR_PRESET_MINT" | "LABEL_COLOR_PRESET_TEAL" | "LABEL_COLOR_PRESET_BLUE" | "LABEL_COLOR_PRESET_PURPLE" | "LABEL_COLOR_PRESET_PINK" | "LABEL_COLOR_PRESET_DARK_RED" | "LABEL_COLOR_PRESET_DARK_ORANGE" | "LABEL_COLOR_PRESET_DARK_GREEN" | "LABEL_COLOR_PRESET_DARK_BLUE" | "LABEL_COLOR_PRESET_DARK_PURPLE" | "LABEL_COLOR_PRESET_DARK_PINK" | "LABEL_COLOR_PRESET_BROWN";
  /** Optional. */
  displayName?: string;
  /** Required. */
  labelId: string;
  /** Optional. */
  labelListVisibility?: "LABEL_LIST_VISIBILITY_UNSPECIFIED" | "LABEL_SHOW" | "LABEL_SHOW_IF_UNREAD" | "LABEL_HIDE";
  /** Optional. */
  messageListVisibility?: "MESSAGE_LIST_VISIBILITY_UNSPECIFIED" | "SHOW" | "HIDE";
};

export function updateLabel(input: UpdateLabelInput): Promise<unknown> {
  return callMCPTool("Gmail", "update_label", input);
}
