import { afterEach, describe, expect, it } from "vitest";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

describe("scripts/load-env", () => {
  const keys = ["VOS_TEST_A", "VOS_TEST_B"];
  afterEach(() => keys.forEach((k) => delete process.env[k]));

  it("loads .env.local without overriding variables already set", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "vos-env-"));
    writeFileSync(path.join(dir, ".env.local"), "VOS_TEST_A=from-file\nVOS_TEST_B=from-file\n");
    process.env.VOS_TEST_A = "from-shell";
    const { loadEnvFiles } = await import("../../scripts/env-files");
    expect(loadEnvFiles(dir)).toEqual([".env.local"]);
    expect(process.env.VOS_TEST_A).toBe("from-shell");
    expect(process.env.VOS_TEST_B).toBe("from-file");
  });
});
