import { describe, expect, it } from "vitest";

import { compareHandles, editDistance, findLookalikes, isPoisonedLookalike, skeleton } from "../src/lookalike";

describe("compareHandles", () => {
  it.each([
    ["ada_fashion", "ada.fashion", "separator"],
    ["adafashion", "ada.fashion", "separator"],
    ["ada.fashi0n", "ada.fashion", "homoglyph"],
    ["ada.fashlon", "ada.fashion", "homoglyph"],
    ["kemi.kitchem", "kemi.kitchen", "typo"],
    ["adaa.fashion", "ada.fashion", "typo"],
    ["ada.fahsion", "ada.fashion", "typo"],
    ["ada.fashion.official", "ada.fashion", "affix"],
    ["real_adafashion", "ada.fashion", "affix"],
    ["adafashionstore", "ada.fashion", "affix"],
    ["rnama.chi", "mama.chi", "homoglyph"],
  ])("%s imitates %s (%s)", (query, target, reason) => {
    expect(compareHandles(query, target)?.reason).toBe(reason);
  });

  it.each([
    ["ada.fashion", "ada.fashion"],
    ["kemi.kitchen", "ada.fashion"],
    ["bola", "tola.styles"],
    ["ng", "ng.store"],
  ])("%s does not imitate %s", (query, target) => {
    expect(compareHandles(query, target)).toBeNull();
  });

  it("is stricter for short handles", () => {
    expect(compareHandles("abcd", "abxy")).toBeNull();
    expect(compareHandles("abcx", "abcd")?.reason).toBe("typo");
  });
});

describe("findLookalikes", () => {
  it("orders by how convincing the imitation is", () => {
    const matches = findLookalikes("ada_fashion", ["adafashions", "ada.fashion", "zzz"], (v) => v);
    expect(matches.map((m) => m.value)).toEqual(["ada.fashion", "adafashions"]);
  });
});

describe("helpers", () => {
  it("computes Damerau–Levenshtein distance", () => {
    expect(editDistance("kitten", "sitting")).toBe(3);
    expect(editDistance("abcd", "abdc")).toBe(1);
    expect(editDistance("", "abc")).toBe(3);
  });

  it("collapses confusables into one skeleton", () => {
    expect(skeleton("Ada.Fashi0n")).toBe(skeleton("adaa_fashion"));
  });
});

describe("isPoisonedLookalike", () => {
  const real = "0x1234abcd00000000000000000000000000005678";

  it("flags same-ends different-middle addresses", () => {
    expect(isPoisonedLookalike("0x1234ffff99999999999999999999999999995678", real)).toBe(true);
    expect(isPoisonedLookalike("0X1234FFFF99999999999999999999999999995678", real)).toBe(true);
  });

  it("ignores identical and unrelated addresses", () => {
    expect(isPoisonedLookalike(real, real)).toBe(false);
    expect(isPoisonedLookalike("0x9999abcd00000000000000000000000000005678", real)).toBe(false);
  });

  it("ignores the fixed chain prefix", () => {
    expect(isPoisonedLookalike("TUNGxzzzzzzzzzzzzzzzzzzzzzzzzZnQ6g", "TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g")).toBe(true);
    // Only "T" in common: the prefix every TRON address shares is not evidence.
    expect(isPoisonedLookalike("TAAAAzzzzzzzzzzzzzzzzzzzzzzzzZnQ6g", "TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g")).toBe(false);
  });
});
