// Vercel.update_attack_challenge_mode: Enable or disable Attack Challenge mode for a project by setting attackModeEnabled, optionally with attackModeActiveUntil to set when it stops being active. [asks for approval in the connector settings; can change data]
import { callMCPTool } from "../../client.ts";

export type UpdateAttackChallengeModeInput = unknown;

export function updateAttackChallengeMode(input: UpdateAttackChallengeModeInput): Promise<unknown> {
  return callMCPTool("Vercel", "update_attack_challenge_mode", input);
}
