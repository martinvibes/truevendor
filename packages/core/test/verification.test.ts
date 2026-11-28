import { describe, expect, it } from "vitest";

import { createPhoneCommitter } from "../src/server";
import { bioCode, containsBioCode, handleSubject } from "../src/verification";

const base = {
  chainId: 1990,
  registry: "0x0000000000000000000000000000000000001234",
  vendor: "0x00000000000000000000000000000000000a11ce",
  platform: "instagram",
  subject: handleSubject("ada.fashion"),
} as const;

describe("handleSubject", () => {
  it("matches Solidity keccak256(bytes(handle))", () => {
    // cast keccak "ada.fashion"
    expect(handleSubject("ada.fashion")).toBe("0xf0a0091da8a54bf804b6f0a5d46800adce98424db96751d82238110d79a00a45");
  });
});

describe("bioCode", () => {
  it("is short, readable and deterministic", () => {
    const code = bioCode(base);
    expect(code).toMatch(/^TV-[0-9A-HJKMNP-TV-Z]{6}$/);
    expect(bioCode(base)).toBe(code);
    expect(bioCode({ ...base, vendor: "0x00000000000000000000000000000000000A11CE" })).toBe(code);
  });

  it("differs for a copycat wallet, another handle, platform, registry or chain", () => {
    const code = bioCode(base);
    expect(bioCode({ ...base, vendor: "0x000000000000000000000000000000000000c10e" })).not.toBe(code);
    expect(bioCode({ ...base, subject: handleSubject("ada.fashion2") })).not.toBe(code);
    expect(bioCode({ ...base, platform: "tiktok" })).not.toBe(code);
    expect(bioCode({ ...base, registry: "0x0000000000000000000000000000000000005678" })).not.toBe(code);
    expect(bioCode({ ...base, chainId: 1983 })).not.toBe(code);
  });

  it("is found in a bio regardless of case and spacing", () => {
    const code = bioCode(base);
    expect(containsBioCode(`Lagos fashion ✨ DM to order | ${code.toLowerCase()}`, code)).toBe(true);
    expect(containsBioCode(`verified: ${code.replace("-", " ")}`, code)).toBe(true);
    expect(containsBioCode("Lagos fashion ✨ DM to order", code)).toBe(false);
  });
});

describe("phone commitments", () => {
  const commit = createPhoneCommitter("a".repeat(32));

  it("is deterministic per pepper and never the plain hash", () => {
    const value = commit("+2348031234567");
    expect(value).toMatch(/^0x[0-9a-f]{64}$/);
    expect(commit("+2348031234567")).toBe(value);
    expect(createPhoneCommitter("b".repeat(32))("+2348031234567")).not.toBe(value);
    expect(commit("+2348031234568")).not.toBe(value);
  });

  it("refuses weak peppers and non-E.164 input", () => {
    expect(() => createPhoneCommitter("short")).toThrow(/at least 32 bytes/);
    expect(() => commit("08031234567")).toThrow(/E\.164/);
  });
});
