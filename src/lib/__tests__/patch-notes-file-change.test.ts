import { describe, expect, test } from "vitest";
import { readFileSync } from "node:fs";
import path from "node:path";
import { fileChangeKey } from "@/lib/patch-notes/file-change";

const fixed = { en: "Removed in the CommunityDragon snapshot." };

describe("file change sentences", () => {
  test("a row with only the pipeline's fixed English sentence is said in the page's language", () => {
    expect(fileChangeKey({ kind: "removed", text: fixed, metrics: [] })).toBe("fileRemoved");
    expect(fileChangeKey({ kind: "added", text: { en: "Added in the CommunityDragon snapshot." }, metrics: [] })).toBe("fileAdded");
    expect(fileChangeKey({ kind: "changed", text: { en: "Changed in the CommunityDragon snapshot." }, metrics: [] })).toBe("fileChanged");
  });

  test("a row with metrics shows them, not a sentence", () => {
    expect(
      fileChangeKey({ kind: "changed", text: fixed, metrics: [{ label: "cost", before: "1", after: "2" }] }),
    ).toBeNull();
  });

  test("text a row carries in another language is real prose and stays", () => {
    expect(fileChangeKey({ kind: "removed", text: { en: "Gone.", "zh-tw": "已移除。" }, metrics: [] })).toBeNull();
  });

  test("kinds that are not file changes keep their own text", () => {
    expect(fileChangeKey({ kind: "hotfix", text: fixed, metrics: [] })).toBeNull();
  });

  test("every page language has the three sentences", () => {
    for (const file of ["en", "zh-TW", "zh-CN", "ja", "ko", "de", "es", "fr", "pt-BR", "ru", "tr", "vi", "pl"]) {
      const messages = JSON.parse(readFileSync(path.join(process.cwd(), "messages", `${file}.json`), "utf8"));
      for (const key of ["fileAdded", "fileRemoved", "fileChanged"]) {
        expect(messages.patchNotes[key], `${file} ${key}`).toBeTruthy();
      }
    }
  });
});
