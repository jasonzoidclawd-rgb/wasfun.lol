import { renderToStaticMarkup } from "react-dom/server";
import { describe, expect, it } from "vitest";
import type { BadgeLocale } from "../model/presentation";
import { localizedTeamRoles } from "../model/teamRoleLabels";
import { formatVs, TeamRoles } from "./TeamRoles";

const LOCALES: BadgeLocale[] = ["en", "zh-TW", "zh-CN", "ja", "ko", "es", "pt-BR", "de", "fr", "ru", "vi", "tr", "pl"];

describe("TeamRoles", () => {
  it("signs each line against an average team", () => {
    expect(formatVs(18)).toBe("+18%");
    expect(formatVs(-32)).toBe("−32%");
    expect(formatVs(0)).toBe("0%");
  });

  it("draws a bar from the middle mark, capped at twice or none of an average team", () => {
    const markup = renderToStaticMarkup(
      <TeamRoles
        composition={{
          lines: [
            { key: "front", vs: 250, lacking: false },
            { key: "damage", vs: -50, lacking: true },
            { key: "support", vs: 0, lacking: false },
            { key: "cc", vs: 10, lacking: false },
          ],
          mix: null,
          known: 5,
          total: 5,
        }}
        locale="en"
      />,
    );
    expect(markup).toContain('class="cs-role-fill up" style="width:50%"');
    expect(markup).toContain('class="cs-role-fill down" style="width:25%"');
    expect(markup).toContain("Damage soaked");
    expect(markup).not.toContain("cs-mix");
    expect(markup).not.toContain("(5/5)");
  });

  it("speaks all 13 of the site's languages, every word filled in", () => {
    for (const locale of LOCALES) {
      const labels = localizedTeamRoles(locale);
      const words = [...Object.values(labels.roles), labels.lacking, labels.physical, labels.magic, labels.true, labels.note];
      expect(words.every((word) => word.trim().length > 0), locale).toBe(true);
    }
    expect(localizedTeamRoles("zh-Hant-TW").roles.front).toBe("承傷");
    expect(localizedTeamRoles("de-AT").note).toContain("Durchschnittsteam");
  });
});
