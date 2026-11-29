import { keccak256, stringToHex, type Address, type Hex } from "viem";
import { describe, expect, it } from "vitest";

import { parseDeployment } from "../src/contracts";
import { escrowActions, escrowId, isEscrowOpen, toQieQuote, type EscrowView } from "../src/escrow";

describe("escrow ids", () => {
  it("matches ProtectedPay.escrowIdOf (forge test --mt test_escrowIdMatchesTypeScript)", () => {
    const vendor = "0x00000000000000000000000000000000000a11ce" as Address;
    expect(escrowId(vendor, keccak256(stringToHex("order-1")))).toBe(
      "0x9439f0129b3c194e7198bc280e4b469a70bfc777d263d55f6cc006ed5e4aaf6e",
    );
  });
});

const NOW = 1_800_000_000;

function escrow(overrides: Partial<EscrowView> = {}): EscrowView {
  return {
    id: "0x01" as Hex,
    vendor: "0x00000000000000000000000000000000000a11ce",
    buyer: "0x0000000000000000000000000000000000000b0b",
    orderHash: keccak256(stringToHex("order-1")),
    amount: 25_000_000n,
    status: "funded",
    fundedAt: NOW - 86_400,
    releaseAfter: NOW + 13 * 86_400,
    deadline: NOW + 29 * 86_400,
    closedAt: 0,
    refunded: 0n,
    qieSpent: 0n,
    reason: "",
    response: "",
    resolution: "",
    ...overrides,
  };
}

describe("escrow actions", () => {
  it("lets a funded escrow be confirmed, disputed or refunded inside the window", () => {
    expect(escrowActions(escrow(), NOW)).toEqual({
      confirm: true,
      dispute: true,
      respond: false,
      refund: true,
      claim: false,
      resolve: false,
      confirmRecords: true,
    });
  });

  it("lets the seller claim a silent buyer's payment from releaseAfter, closing disputes", () => {
    const e = escrow({ releaseAfter: NOW });
    expect(escrowActions(e, NOW)).toMatchObject({ claim: true, dispute: false, confirm: true });
    expect(escrowActions(e, NOW - 1)).toMatchObject({ claim: false, dispute: true });
  });

  it("freezes a disputed escrow: no claim, no second dispute", () => {
    const actions = escrowActions(escrow({ status: "disputed", releaseAfter: NOW - 1 }), NOW);
    expect(actions).toMatchObject({ claim: false, dispute: false, respond: true, resolve: true, refund: true, confirm: true });
  });

  it("only records the trade while the receipt is unexpired", () => {
    expect(escrowActions(escrow({ deadline: NOW }), NOW).confirmRecords).toBe(true);
    expect(escrowActions(escrow({ deadline: NOW - 1 }), NOW)).toMatchObject({ confirm: true, confirmRecords: false });
  });

  it.each(["confirmed", "claimed", "refunded", "resolved", "none"] as const)("allows nothing once %s", (status) => {
    expect(isEscrowOpen(status)).toBe(false);
    expect(Object.values(escrowActions(escrow({ status }), NOW)).some(Boolean)).toBe(false);
  });
});

describe("QIE quotes", () => {
  const raw = {
    qieIn: 59_580_000_000_000_000_000n,
    maxQieIn: 61_890_000_000_000_000_000n,
    price: 17_000_000n,
    priceDecimals: 8,
    priceUpdatedAt: 1_799_990_000n,
    priceFresh: true,
  };

  it("suggests the quote plus 1% headroom", () => {
    const quote = toQieQuote(raw);
    expect(quote.payable).toBe(true);
    expect(quote.suggestedValue).toBe(60_175_800_000_000_000_000n);
    expect(quote.priceUpdatedAt).toBe(1_799_990_000);
  });

  it("never suggests more than the oracle bound", () => {
    const quote = toQieQuote({ ...raw, maxQieIn: raw.qieIn + 1n });
    expect(quote.suggestedValue).toBe(raw.qieIn + 1n);
  });

  it.each([
    ["the price is stale", { priceFresh: false, maxQieIn: 0n }],
    ["the pool can't fill it", { qieIn: 0n }],
    ["the pool is dearer than the oracle allows", { qieIn: raw.maxQieIn + 1n }],
  ])("is not payable when %s", (_, overrides) => {
    const quote = toQieQuote({ ...raw, ...overrides });
    expect(quote.payable).toBe(false);
    expect(quote.suggestedValue).toBe(0n);
  });
});

describe("deployments", () => {
  const base = {
    forwarder: "0x5FbDB2315678afecb367f032d93F642f64180aa3",
    qieIdAdapter: "0xe7f1725E7734CE288F8367e1Bb143E90bb3F0512",
    registry: "0x9fE46736679d2D9a65F0992F2272dE9f3c7fa6e0",
    tradeLog: "0xCf7Ed3AccA5a467e9e704C703E8D87F634fB0Fc9",
  };

  it("treats ProtectedPay as optional", () => {
    expect(parseDeployment(base).protectedPay).toBeUndefined();
    expect(parseDeployment({ ...base, protectedPay: "" }).protectedPay).toBeUndefined();
    expect(parseDeployment({ ...base, protectedPay: "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9" }).protectedPay).toBe(
      "0xDc64a140Aa3E981100a9becA4E685f962f0cF6C9",
    );
  });

  it("rejects a malformed ProtectedPay address", () => {
    expect(() => parseDeployment({ ...base, protectedPay: "0x1234" })).toThrow(/protectedPay/);
  });
});
