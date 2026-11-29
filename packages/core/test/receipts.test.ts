import { hashTypedData, keccak256, stringToHex, verifyTypedData, type Address } from "viem";
import { privateKeyToAccount } from "viem/accounts";
import { describe, expect, it } from "vitest";

import { QUSDC_DECIMALS } from "../src/contracts";
import {
  currencyDecimals,
  decodeCurrency,
  decodeReceiptOffer,
  encodeCurrency,
  encodeReceiptOffer,
  formatAmount,
  InvalidReceiptLinkError,
  orderHash,
  parseAmount,
  PROTECTED_CURRENCY,
  receiptTypedData,
  type Receipt,
  type ReceiptOffer,
} from "../src/receipts";

/** `forge test --match-test test_receiptDigestMatchesTypeScript` asserts the same digest. */
const GOLDEN = {
  chainId: 1990,
  tradeLog: "0x00000000000000000000000000000000007ead10" as Address,
  receipt: {
    vendor: "0x00000000000000000000000000000000000a11ce",
    buyer: "0x0000000000000000000000000000000000000b0b",
    orderHash: keccak256(stringToHex("order-1")),
    amount: 2_500_000n,
    currency: encodeCurrency("NGN"),
    deadline: 1_767_830_400n,
  } satisfies Receipt,
};
const GOLDEN_DIGEST = "0xd28fa0b57e118b4e70beea3a80c2606153bcf7bd7385bfed68b87ddc69ca4dc8";

const vendor = privateKeyToAccount("0x00000000000000000000000000000000000000000000000000000000000a11ce");
const buyer = privateKeyToAccount("0x0000000000000000000000000000000000000000000000000000000000000b0b");
const SALT = keccak256(stringToHex("salt"));

const ESCROW = "0x00000000000000000000000000000000e5c40000" as Address;

async function makeOffer(
  description = "2 Ankara gowns, size 12",
  price: { amount: bigint; currency: string } = { amount: 2_500_000n, currency: "NGN" },
): Promise<ReceiptOffer> {
  const receipt: Receipt = {
    vendor: vendor.address,
    buyer: buyer.address,
    orderHash: orderHash(description, SALT),
    amount: price.amount,
    currency: encodeCurrency(price.currency),
    deadline: 1_767_830_400n,
  };
  const vendorSignature = await vendor.signTypedData(receiptTypedData(1990, GOLDEN.tradeLog, receipt));
  return { chainId: 1990, tradeLog: GOLDEN.tradeLog, receipt, description, salt: SALT, vendorSignature };
}

describe("receipt typed data", () => {
  it("matches the Solidity digest", () => {
    const digest = hashTypedData(receiptTypedData(GOLDEN.chainId, GOLDEN.tradeLog, GOLDEN.receipt));
    expect(digest).toBe(GOLDEN_DIGEST);
  });

  it("produces signatures both parties can verify", async () => {
    const offer = await makeOffer();
    const typed = receiptTypedData(offer.chainId, offer.tradeLog, offer.receipt);
    const buyerSignature = await buyer.signTypedData(typed);
    expect(await verifyTypedData({ ...typed, address: vendor.address, signature: offer.vendorSignature })).toBe(true);
    expect(await verifyTypedData({ ...typed, address: buyer.address, signature: buyerSignature })).toBe(true);
    expect(await verifyTypedData({ ...typed, address: buyer.address, signature: offer.vendorSignature })).toBe(false);
  });
});

describe("receipt links", () => {
  it("round-trips through a URL-safe payload", async () => {
    const offer = await makeOffer();
    const payload = encodeReceiptOffer(offer);
    expect(payload).toMatch(/^[A-Za-z0-9_-]+$/);
    expect(decodeReceiptOffer(payload)).toEqual(offer);
  });

  it("rejects a link whose description was edited", async () => {
    const offer = await makeOffer();
    const tampered = encodeReceiptOffer({ ...offer, description: "5 Ankara gowns, size 12" });
    expect(() => decodeReceiptOffer(tampered)).toThrow(/does not match what the seller signed/);
  });

  it.each(["", "not-base64!", "W10", btoa(JSON.stringify([2]))])("rejects malformed payload %j", (payload) => {
    expect(() => decodeReceiptOffer(payload)).toThrow(InvalidReceiptLinkError);
  });

  it("keeps plain receipt links in the v1 format", async () => {
    const fields = JSON.parse(atob(encodeReceiptOffer(await makeOffer()).replace(/-/g, "+").replace(/_/g, "/")));
    expect(fields).toHaveLength(12);
    expect(fields[0]).toBe(1);
  });

  it("round-trips a protected (ProtectedPay) offer as v2", async () => {
    const offer = { ...(await makeOffer("Phone case", { amount: 25_000_000n, currency: "QUSDC" })), protectedPay: ESCROW };
    const payload = encodeReceiptOffer(offer);
    const fields = JSON.parse(atob(payload.replace(/-/g, "+").replace(/_/g, "/")));
    expect(fields).toHaveLength(13);
    expect(fields[0]).toBe(2);
    expect(decodeReceiptOffer(payload)).toEqual(offer);
  });

  it("only protects receipts priced in QUSDC", async () => {
    const offer = { ...(await makeOffer()), protectedPay: ESCROW };
    expect(() => encodeReceiptOffer(offer)).toThrow(/priced in QUSDC/);
    // A hand-built v2 link with another currency is rejected on decode too.
    const fields = JSON.parse(atob(encodeReceiptOffer(await makeOffer()).replace(/-/g, "+").replace(/_/g, "/")));
    const forged = btoa(JSON.stringify([2, ...fields.slice(1), ESCROW]))
      .replace(/\+/g, "-")
      .replace(/\//g, "_")
      .replace(/=+$/, "");
    expect(() => decodeReceiptOffer(forged)).toThrow(/priced in QUSDC/);
  });

  it("rejects a v2 link with a bad escrow address or a v1 link with 13 fields", async () => {
    const offer = { ...(await makeOffer("Phone case", { amount: 25_000_000n, currency: "QUSDC" })), protectedPay: ESCROW };
    const fields = JSON.parse(atob(encodeReceiptOffer(offer).replace(/-/g, "+").replace(/_/g, "/")));
    const encode = (f: unknown[]) =>
      btoa(JSON.stringify(f)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(() => decodeReceiptOffer(encode([...fields.slice(0, 12), "0x1234"]))).toThrow(/bad escrow/);
    expect(() => decodeReceiptOffer(encode([1, ...fields.slice(1)]))).toThrow(/unsupported format/);
  });

  it("rejects out-of-range numbers", async () => {
    const offer = await makeOffer();
    const fields = JSON.parse(atob(encodeReceiptOffer(offer).replace(/-/g, "+").replace(/_/g, "/"))) as unknown[];
    fields[6] = (1n << 128n).toString();
    const payload = btoa(JSON.stringify(fields)).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
    expect(() => decodeReceiptOffer(payload)).toThrow(/bad amount/);
  });
});

describe("amounts and currencies", () => {
  it.each([
    ["25,000", 2_500_000n],
    ["25000.5", 2_500_050n],
    ["0.01", 1n],
    ["1 000 000", 100_000_000n],
  ])("parses %s", (input, expected) => {
    expect(parseAmount(input)).toBe(expected);
  });

  it.each(["0", "-5", "1.234", "abc", ""])("rejects %j", (input) => {
    expect(parseAmount(input)).toBeNull();
  });

  it("formats minor units", () => {
    expect(formatAmount(2_500_000n, "NGN")).toBe("₦25,000");
    expect(formatAmount(2_500_050n, "NGN")).toBe("₦25,000.50");
    expect(formatAmount(1_999n, "USDT")).toBe("USDT 19.99");
    expect(formatAmount(100n, "XYZ")).toBe("XYZ 1");
  });

  it("parses and formats QUSDC in its 6-decimal units", () => {
    expect(currencyDecimals(PROTECTED_CURRENCY)).toBe(QUSDC_DECIMALS);
    expect(currencyDecimals("NGN")).toBe(2);
    expect(parseAmount("25", QUSDC_DECIMALS)).toBe(25_000_000n);
    expect(parseAmount("12.345678", QUSDC_DECIMALS)).toBe(12_345_678n);
    expect(parseAmount("0.000001", QUSDC_DECIMALS)).toBe(1n);
    expect(parseAmount("1.0000001", QUSDC_DECIMALS)).toBeNull();
    expect(formatAmount(25_000_000n, "QUSDC")).toBe("QUSDC 25");
    expect(formatAmount(25_500_000n, "QUSDC")).toBe("QUSDC 25.50");
    expect(formatAmount(12_345_000n, "QUSDC")).toBe("QUSDC 12.345");
    expect(formatAmount(1n, "QUSDC")).toBe("QUSDC 0.000001");
    expect(formatAmount(1_234_567_890_000n, "QUSDC")).toBe("QUSDC 1,234,567.89");
  });

  it("encodes currency codes as bytes8", () => {
    expect(encodeCurrency("NGN")).toBe("0x4e474e0000000000");
    expect(decodeCurrency(encodeCurrency("USDT"))).toBe("USDT");
    expect(decodeCurrency("0x0000000000000000"), "undisclosed").toBe("");
    expect(() => encodeCurrency("ngn")).toThrow();
  });
});
