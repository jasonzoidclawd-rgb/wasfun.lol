import { describe, expect, test } from "vitest";
import { readPublicResource } from "@/lib/api/public-catalog";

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
