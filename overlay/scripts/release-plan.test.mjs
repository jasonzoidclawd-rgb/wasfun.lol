import { describe, expect, test } from "vitest";
import { planRelease, releasedDataPatch } from "./release-plan.mjs";

const latest = (version, dataPatch) => ({
  version,
  notes: dataPatch ? `wasfun.lol overlay ${version} · data ${dataPatch}` : `wasfun.lol overlay ${version}`,
});

describe("planRelease", () => {
  test("a tag releases exactly its version", () => {
    expect(
      planRelease({ trigger: "tag", tag: "overlay-v0.3.0", configVersion: "0.2.0", latest: latest("0.2.0"), dataPatch: "26.21" }),
    ).toEqual({ release: true, version: "0.3.0", tag: "overlay-v0.3.0", reason: "tag overlay-v0.3.0" });
  });

  test("a tag without a semver version is refused", () => {
    expect(() => planRelease({ trigger: "tag", tag: "overlay-vnext", configVersion: "0.2.0", latest: null, dataPatch: "26.21" })).toThrow(
      /semver/,
    );
  });

  test("a new game patch releases the next patch version", () => {
    expect(
      planRelease({ trigger: "data", configVersion: "0.2.0", latest: latest("0.2.0"), dataPatch: "26.22" }),
    ).toEqual({ release: true, version: "0.2.1", tag: "overlay-v0.2.1", reason: "data patch 26.22, last release carried none" });
    expect(
      planRelease({ trigger: "data", configVersion: "0.2.0", latest: latest("0.2.4", "26.21"), dataPatch: "26.22" }),
    ).toMatchObject({ release: true, version: "0.2.5", reason: "data patch 26.22, last release carried 26.21" });
  });

  test("the same game patch releases nothing", () => {
    expect(
      planRelease({ trigger: "data", configVersion: "0.2.0", latest: latest("0.2.5", "26.22"), dataPatch: "26.22" }),
    ).toEqual({ release: false, reason: "overlay 0.2.5 already carries data patch 26.22" });
  });

  test("a config version ahead of the last release wins over the bump", () => {
    expect(
      planRelease({ trigger: "data", configVersion: "0.3.0", latest: latest("0.2.5", "26.21"), dataPatch: "26.22" }),
    ).toMatchObject({ release: true, version: "0.3.0", tag: "overlay-v0.3.0" });
  });

  test("a manual run always releases, bumping past the last release", () => {
    expect(
      planRelease({ trigger: "manual", configVersion: "0.2.0", latest: latest("0.2.5", "26.22"), dataPatch: "26.22" }),
    ).toMatchObject({ release: true, version: "0.2.6" });
    expect(planRelease({ trigger: "manual", configVersion: "0.2.0", latest: null, dataPatch: "26.22" })).toMatchObject({
      release: true,
      version: "0.2.0",
    });
  });

  test("no readable data patch releases nothing on a data trigger", () => {
    expect(planRelease({ trigger: "data", configVersion: "0.2.0", latest: latest("0.2.0"), dataPatch: null })).toEqual({
      release: false,
      reason: "no game patch in public/data/pipeline-status.json",
    });
  });
});

describe("releasedDataPatch", () => {
  test("reads the data patch from the release notes", () => {
    expect(releasedDataPatch(latest("0.2.1", "26.22"))).toBe("26.22");
    expect(releasedDataPatch(latest("0.2.0"))).toBeNull();
    expect(releasedDataPatch(null)).toBeNull();
  });
});
