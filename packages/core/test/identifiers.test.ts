import { describe, expect, it } from "vitest";

import { detectAddress, parseBitcoinAddress, parseTronAddress, sameAddress, shortenAddress } from "../src/addresses";
import { candidatePlatforms, parseIdentifier, shareableQuery } from "../src/identifiers";
import { maskPhone, normalizePhone } from "../src/phone";
import { isValidHandle, normalizeHandle, platformFromIndex, PLATFORMS } from "../src/platforms";
import { normalizeQieName } from "../src/qieId";

describe("parseIdentifier", () => {
  it.each([
    ["https://www.instagram.com/ada.fashion/", { kind: "handle", platform: "instagram", handle: "ada.fashion" }],
    ["instagr.am/Ada.Fashion", { kind: "handle", platform: "instagram", handle: "ada.fashion" }],
    ["https://www.tiktok.com/@ada_styles?lang=en", { kind: "handle", platform: "tiktok", handle: "ada_styles" }],
    ["https://twitter.com/AdaStyles", { kind: "handle", platform: "x", handle: "adastyles" }],
    ["x.com/adastyles/status/123", { kind: "handle", platform: "x", handle: "adastyles" }],
    ["https://web.facebook.com/ada.fashion.ng", { kind: "handle", platform: "facebook", handle: "ada.fashion.ng" }],
    ["t.me/adastore", { kind: "handle", platform: "telegram", handle: "adastore" }],
    ["tt @ada_styles", { kind: "handle", platform: "tiktok", handle: "ada_styles" }],
    ["@Ada.Fashion", { kind: "handle", platform: null, handle: "ada.fashion" }],
    ["wa.me/2348031234567", { kind: "phone", e164: "+2348031234567" }],
    ["https://api.whatsapp.com/send?phone=2348031234567", { kind: "phone", e164: "+2348031234567" }],
    ["0803 123 4567", { kind: "phone", e164: "+2348031234567" }],
    ["AdaFashion.QIE", { kind: "qieName", name: "adafashion.qie" }],
    ["TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g", { kind: "address", chain: "tron" }],
    ["bc1q862t69r2c8ffmpdnq80y2h0wfrkrdw9hjcw5cs", { kind: "address", chain: "bitcoin" }],
    ["0xe63a7e2c9b068056916d02807a976d42d460c92f", { kind: "address", chain: "evm" }],
    ["So11111111111111111111111111111111111111112", { kind: "address", chain: "solana" }],
  ])("classifies %s", (input, expected) => {
    expect(parseIdentifier(input)).toMatchObject(expected);
  });

  it.each([
    ["", "Nothing to check"],
    ["instagram.com/p/C0d3xyz", "post, not a profile"],
    ["instagram.com/reel/abc", "post, not a profile"],
    ["hello world!", "Paste a username"],
    ["x".repeat(201), "too long"],
    ["0x3C44ffff99999999999999999999999999993BC", "39 characters after 0x instead of 40"],
    ["TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6h", "TRON address fails its checksum"],
    ["bc1q862t69r2c8ffmpdnq80y2h0wfrkrdw9hjcw5cx", "Bitcoin address fails its checksum"],
  ])("rejects %j with a helpful reason", (input, reason) => {
    const result = parseIdentifier(input);
    expect(result.kind).toBe("unknown");
    expect(result.kind === "unknown" && result.reason).toContain(reason);
  });

  it.each([
    ["0123456789", { nuban: "0123456789", bank: null }],
    ["012 345 6789", { nuban: "0123456789", bank: null }],
    ["0123456789 GTBank", { nuban: "0123456789", bank: "gtbank" }],
    ["Zenith Bank: 012-345-6789", { nuban: "0123456789", bank: "zenith" }],
    ["GTB 0123456789 Ada Okafor", { nuban: "0123456789", bank: "gtbank" }],
    ["Acct no: 0123456789 (Kuda MFB)", { nuban: "0123456789", bank: "kuda" }],
    ["8031234567 Opay", { nuban: "8031234567", bank: "opay" }],
    ["0123456789 Some Unknown Bank", { nuban: "0123456789", bank: null }],
  ])("reads %j as a bank account", (input, expected) => {
    expect(parseIdentifier(input)).toMatchObject({ kind: "bankAccount", ...expected });
  });

  it.each([
    ["08031234567", "phone"],
    ["+234 803 123 4567", "phone"],
    ["ada0123456789", "handle"],
    ["@0123456789", "unknown"],
    ["01234567890123", "unknown"],
    ["0123456789 0123456789", "unknown"],
  ])("doesn't read %j as a bank account", (input, kind) => {
    expect(parseIdentifier(input).kind).toBe(kind);
  });

  it("rejects usernames that break the platform's rules", () => {
    expect(parseIdentifier("instagram.com/ada..fashion").kind).toBe("unknown");
  });

  it("checksums EVM addresses", () => {
    const result = parseIdentifier("0xe63a7e2c9b068056916d02807a976d42d460c92f");
    expect(result.kind === "address" && result.address).toBe("0xE63A7e2C9B068056916d02807A976d42d460C92f");
  });

  it("lists every platform a bare handle could live on", () => {
    expect(candidatePlatforms("ada.fashion")).toEqual(["instagram", "tiktok", "facebook"]);
    expect(candidatePlatforms("ada_fashion")).toContain("x");
  });
});

describe("addresses", () => {
  it("validates TRON base58check", () => {
    expect(parseTronAddress("TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g")).not.toBeNull();
    expect(parseTronAddress("TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6h")).toBeNull();
  });

  it("validates Bitcoin bech32 and rejects bad checksums", () => {
    expect(parseBitcoinAddress("BC1Q862T69R2C8FFMPDNQ80Y2H0WFRKRDW9HJCW5CS")).toBe(
      "bc1q862t69r2c8ffmpdnq80y2h0wfrkrdw9hjcw5cs",
    );
    expect(parseBitcoinAddress("bc1q862t69r2c8ffmpdnq80y2h0wfrkrdw9hjcw5cx")).toBeNull();
    expect(parseBitcoinAddress("1A1zP1eP5QGefi2DMPTfTL5SLmv7DivfNa")).not.toBeNull();
  });

  it("rejects garbage", () => {
    expect(detectAddress("0x123")).toBeNull();
    expect(detectAddress("not an address")).toBeNull();
  });

  it("compares case-insensitively only where the encoding is", () => {
    expect(sameAddress("evm", "0xABCDEF0000000000000000000000000000000001", "0xabcdef0000000000000000000000000000000001")).toBe(true);
    expect(sameAddress("tron", "TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g", "tungxjisrxezhzahcjcqn4mmnae6vznq6g")).toBe(false);
  });

  it("shortens addresses keeping both ends", () => {
    expect(shortenAddress("TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g")).toBe("TUNGxJ…ZnQ6g");
    expect(shortenAddress("short")).toBe("short");
  });
});

describe("phone numbers", () => {
  it.each([
    ["08031234567", "+2348031234567"],
    ["+234 803 123 4567", "+2348031234567"],
    ["2348031234567", "+2348031234567"],
    ["00234 803-123-4567", "+2348031234567"],
    ["+44 20 7946 0958", "+442079460958"],
  ])("normalises %s", (input, expected) => {
    expect(normalizePhone(input)).toBe(expected);
  });

  it.each(["0803123456", "+234803123456", "12345", "call me", "+1234567890123456"])("rejects %s", (input) => {
    expect(normalizePhone(input)).toBeNull();
  });

  it("masks numbers to fit the on-chain hint", () => {
    const masked = maskPhone("+2348031234567");
    expect(masked).toBe("+234 *** *** 4567");
    expect(new TextEncoder().encode(masked).length).toBeLessThanOrEqual(24);
  });
});

describe("platforms and names", () => {
  it("keeps the Solidity enum order", () => {
    expect(PLATFORMS.map((_, i) => platformFromIndex(i))).toEqual([
      "instagram",
      "tiktok",
      "x",
      "facebook",
      "telegram",
      "whatsapp",
    ]);
    expect(() => platformFromIndex(6)).toThrow();
  });

  it("normalises handles", () => {
    expect(normalizeHandle("  @Ada.Fashion ")).toBe("ada.fashion");
    expect(isValidHandle("instagram", "ada.fashion")).toBe(true);
    expect(isValidHandle("x", "ada.fashion")).toBe(false);
    expect(isValidHandle("telegram", "ada")).toBe(false);
  });

  it("normalises QIE IDs", () => {
    expect(normalizeQieName(" Anish.QIE ")).toBe("anish.qie");
    expect(normalizeQieName("anish")).toBeNull();
    expect(normalizeQieName("an_ish.qie")).toBeNull();
  });
});

describe("shareableQuery", () => {
  it.each([
    ["https://www.instagram.com/Ada.Fashion/?igsh=abc123", "instagram.com/ada.fashion"],
    ["tiktok.com/@ada.fashion", "tiktok.com/@ada.fashion"],
    ["ig: @ada_fashion", "instagram.com/ada_fashion"],
    ["https://twitter.com/ada_fashion", "x.com/ada_fashion"],
    ["t.me/ada_fashion", "t.me/ada_fashion"],
    ["@ada.fashion", "@ada.fashion"],
    ["Ada.QIE", "ada.qie"],
    ["TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g", "TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g"],
  ])("shortens %s to %s, which reads back the same", (input, expected) => {
    const identifier = parseIdentifier(input);
    const query = shareableQuery(identifier);
    expect(query).toBe(expected);
    const { raw: _raw, ...again } = parseIdentifier(query!);
    const { raw: _original, ...original } = identifier;
    expect(again).toEqual(original);
  });

  it.each(["+234 803 123 4567", "wa.me/2348031234567", "???"])("never puts %s in a link", (input) => {
    expect(shareableQuery(parseIdentifier(input))).toBeNull();
  });

  it("never puts a bank account in a link", () => {
    expect(shareableQuery(parseIdentifier("0123456789 GTBank"))).toBeNull();
  });
});
