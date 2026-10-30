import { describe, expect, test } from "vitest";
import { readPublicResource, withAttribution } from "@/lib/api/public-catalog";

describe("/api/v1/[resource]", () => {
  test("Object.prototype names are unknown resources (404), not a 500", async () => {
    for (const name of ["constructor", "toString", "__proto__", "hasOwnProperty"]) {
      await expect(readPublicResource(name)).resolves.toBeNull();
    }
  });

  test("a real resource still reads", async () => {
    const body = await readPublicResource("meta");
    expect(body).not.toBeNull();
  });
});

describe("withAttribution", () => {
  test("wasfun.lol stays the source; the file's own source becomes dataSource", () => {
    const out = withAttribution({ patch: "26.21", source: "https://aramkit.com" });
    expect(out.source).toBe("wasfun.lol");
    expect(out.dataSource).toBe("https://aramkit.com");
    expect(out.patch).toBe("26.21");
    expect("dataSource" in withAttribution({ patch: "26.21" })).toBe(false);
  });
});
