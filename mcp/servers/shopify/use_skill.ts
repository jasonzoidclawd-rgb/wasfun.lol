// Shopify.use_skill: Lists and reads this server's skills: step-by-step guides to load before the work they cover. [can change data]
import { callMCPTool } from "../../client.ts";

export type UseSkillInput = {
  /** A skill's frontmatter name. */
  name?: string;
  /** The path of one of the skill's resources, as listed. */
  path?: string;
};

export function useSkill(input: UseSkillInput): Promise<unknown> {
  return callMCPTool("Shopify", "use_skill", input);
}
