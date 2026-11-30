import { describe, expect, it } from "vitest";

import { copycatOf, poisonedCopyOf } from "../src/lib/examples";

describe("copycatOf", () => {
  it("swaps a separator inside the handle", () => {
    expect(copycatOf("ada.fashion")).toBe("ada_fashion");
    expect(copycatOf("ada_fashion")).toBe("ada.fashion");
  });

  it("never puts a period at either end, which Instagram rejects", () => {
    expect(copycatOf("martinvibez_")).toBe("rnartinvibez_");
    expect(copycatOf("_tolu")).toBe("_tolu_official");
  });

  it("falls back to an affix", () => {
    expect(copycatOf("kemi")).toBe("kerni");
    expect(copycatOf("ada")).toBe("ada_official");
  });
});

describe("poisonedCopyOf", () => {
  it("keeps the first and last four characters and changes the rest", () => {
    const real = "0x00bc513564A00F583D10fE6d7d01db70a3BEcb0D";
    const copy = poisonedCopyOf(real);
    expect(copy.slice(0, 6)).toBe(real.slice(0, 6));
    expect(copy.slice(-4)).toBe(real.slice(-4));
    expect(copy.toLowerCase()).not.toBe(real.toLowerCase());
  });
});
