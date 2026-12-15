import { readFileSync } from "node:fs";
import path from "node:path";
import { describe, expect, test } from "vitest";

/**
 * On 2026-12-14 the deploy wrapper's `git fetch` hung on a dead ssh connection
 * for over 22 hours. launchd starts no new run while one is alive, so nothing
 * deployed and the page-cache trim stopped (the live route-cache reached 8 GB).
 * ssh must give up on a connection that stops answering.
 */
const wrapper = readFileSync(path.join(process.cwd(), "deploy/mac-mini/wasfun-deploy"), "utf8");

describe("wasfun-deploy fetch", () => {
  test("ssh times out instead of hanging", () => {
    const line = wrapper.split("\n").find((l) => l.startsWith("export GIT_SSH_COMMAND="));
    expect(line).toBeDefined();
    expect(line).toMatch(/ConnectTimeout=\d+/);
    expect(line).toMatch(/ServerAliveInterval=\d+/);
    expect(line).toMatch(/ServerAliveCountMax=\d+/);
    expect(wrapper.indexOf(line!)).toBeLessThan(wrapper.indexOf("git fetch"));
  });
});
