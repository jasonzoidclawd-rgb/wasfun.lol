import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, it } from "vitest";

// Icons from CommunityDragon go through /assets/cd (src/lib/assets/asset-src.ts):
// on 2026-11-13 its origin was down and every hotlinked icon on the site went blank.
const read = (rel: string) => readFileSync(path.join(process.cwd(), rel), "utf-8");

describe("CommunityDragon art is served by wasfun.lol", () => {
  it("renders champion and ability icons through assetSrc", () => {
    expect(read("src/app/[locale]/augments/[slug]/page.tsx")).toContain("src={assetSrc(c.icon)}");
    expect(read("src/components/champions/ChampionAbilities.tsx")).toContain("src={assetSrc(ability.icon)}");
  });

  it("opens no connection to CommunityDragon from the page shell", () => {
    expect(read("src/app/[locale]/layout.tsx")).not.toContain('href="https://raw.communitydragon.org"');
  });
});
