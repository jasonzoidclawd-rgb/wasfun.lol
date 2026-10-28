import { describe, expect, it } from "vitest";
import { NAME_FIELDS, allNames, nameLanguageOf, namesFor } from "./names";

const row = {
  name: "Jeweled Gauntlet",
  name_zh_TW: "寶石手套",
  name_ja: "ジュエル ガントレット",
  name_de: "Juwelenbesetzter Handschuh",
  name_pt_BR: "Manopla Adornada",
  name_vi: "Găng Bảo Thạch",
};

describe("names", () => {
  it("covers English and the twelve other languages", () => {
    expect(NAME_FIELDS).toHaveLength(13);
    expect(NAME_FIELDS).toContain("name_pt_BR");
    expect(NAME_FIELDS).toContain("name_vi");
  });

  it("turns a site locale code into the data's suffix", () => {
    expect(nameLanguageOf("pt-BR")).toBe("pt_BR");
    expect(nameLanguageOf("zh-TW")).toBe("zh_TW");
    expect(nameLanguageOf("de")).toBe("de");
    expect(nameLanguageOf("en")).toBeNull();
    expect(nameLanguageOf("it")).toBeNull();
  });

  it("lists every name a row has, once", () => {
    expect(allNames({ ...row, name_fr: "Jeweled Gauntlet" })).toEqual([
      "Jeweled Gauntlet",
      "寶石手套",
      "ジュエル ガントレット",
      "Manopla Adornada",
      "Juwelenbesetzter Handschuh",
      "Găng Bảo Thạch",
    ]);
  });

  it("expects only English and the client's own language for Latin-script clients", () => {
    expect(namesFor(row, "de")).toEqual(["Jeweled Gauntlet", "Juwelenbesetzter Handschuh"]);
    expect(namesFor(row, "pt-BR")).toEqual(["Jeweled Gauntlet", "Manopla Adornada"]);
    expect(namesFor(row, "en")).toEqual(["Jeweled Gauntlet"]);
    // No Polish name: English alone.
    expect(namesFor(row, "pl")).toEqual(["Jeweled Gauntlet"]);
  });

  it("leaves Chinese, Japanese and Korean to the recognizer's script filter, and an unknown language to everything", () => {
    expect(namesFor(row, "zh-TW")).toEqual(allNames(row));
    expect(namesFor(row, "ja")).toEqual(allNames(row));
    expect(namesFor(row, null)).toEqual(allNames(row));
    expect(namesFor(row, "it")).toEqual(allNames(row));
  });
});
