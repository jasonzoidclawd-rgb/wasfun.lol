import { describe, expect, test } from "vitest";
import { NAV_ITEMS, isNavActive } from "@/components/ui/nav-config";

function activeKeys(pathname: string): string[] {
  return NAV_ITEMS.filter((item) => isNavActive(pathname, item.match)).map((item) => item.key);
}

describe("tier lists in the nav", () => {
  test.each(["/tier-list", "/tier-list/prismatic", "/tier-list/gold", "/tier-list/silver"])("%s sits under Augments, not Champions", (pathname) => {
    expect(activeKeys(pathname)).toEqual(["augments"]);
  });

  test("champion pages and the Plan tab keep their own sections", () => {
    expect(activeKeys("/champions/ahri")).toEqual(["champions"]);
    expect(activeKeys("/champions/ahri/plan")).toEqual(["plan"]);
    expect(activeKeys("/augments/some-augment")).toEqual(["augments"]);
  });
});
