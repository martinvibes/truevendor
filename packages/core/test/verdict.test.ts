import { describe, expect, it } from "vitest";

import { checkIdentifier, confirmPayee, type Verdict } from "../src/verdict";
import {
  ADA_BTC,
  ADA_TRON,
  ADA_WALLET,
  KEMI_WALLET,
  commitPhone,
  snapshot,
} from "./fixtures";

const check = (input: string) => checkIdentifier(input, snapshot, { phoneCommitment: commitPhone });
const confirm = (seller: string, payee: string) =>
  confirmPayee(seller, payee, snapshot, { phoneCommitment: commitPhone });

/** A copy of ada's wallet with the same first and last 4 hex characters. */
const POISONED_EVM = "0x1234ffff99999999999999999999999999995678";

function expectStatus(verdict: Verdict, status: Verdict["status"]) {
  expect(verdict.status, verdict.headline).toBe(status);
}

describe("checkIdentifier: handles", () => {
  it.each([
    "https://www.instagram.com/ada.fashion/",
    "instagram.com/Ada.Fashion?igsh=abc123",
    "ig: @ada.fashion",
    "@ada.fashion",
  ])("matches the verified seller for %s", (input) => {
    const v = check(input);
    expectStatus(v, "match");
    expect(v.vendor?.qieName).toBe("adafashion.qie");
    expect(v.via?.type).toBe("binding");
    expect(v.headline).toContain("adafashion.qie");
  });

  it("matches a bare handle on whichever platform it is bound to", () => {
    const v = check("adafashion");
    expectStatus(v, "match");
    expect(v.via?.type === "binding" && v.via.binding.platform).toBe("tiktok");
  });

  it.each([
    ["instagram.com/ada_fashion", "separator"],
    ["instagram.com/adaa.fashion", "typo"],
    ["instagram.com/ada.fashi0n", "homoglyph"],
    ["instagram.com/ada.fashion.official", "affix"],
    ["instagram.com/adafashion", "separator"],
  ])("flags %s as a close match (%s)", (input, reason) => {
    const v = check(input);
    expectStatus(v, "close_match");
    expect(v.vendor).toBeUndefined();
    expect(v.suggestions[0]?.value).toBe("ada.fashion");
    expect(v.suggestions[0]?.reason).toBe(reason);
    expect(v.detail).toContain("Did you mean Instagram @ada.fashion, verified for adafashion.qie?");
    expect(v.headline).toBe("This isn't @ada.fashion. It's a look-alike.");
  });

  it("does not suggest a platform the copycat is not on", () => {
    // Only TikTok has "adafashion"; an X handle close to it has nothing verified to imitate.
    expectStatus(check("x.com/ada_fashlon"), "unverified");
  });

  it("calls an unknown handle unverified, never a scam", () => {
    const v = check("instagram.com/random.seller");
    expectStatus(v, "unverified");
    expect(v.headline.toLowerCase()).not.toContain("scam");
    expect(v.detail).toContain("isn't proof of a scam");
  });

  it("downgrades expired and revoked bindings", () => {
    const expired = check("instagram.com/kemi.cakes");
    expectStatus(expired, "unverified");
    expect(expired.headline).toContain("no longer verified");
    expect(expired.detail).toContain("expired");

    const revoked = check("x.com/kemi_revoked");
    expectStatus(revoked, "unverified");
    expect(revoked.detail).toContain("revoked");
  });

  it("never offers inactive bindings as the genuine seller", () => {
    expectStatus(check("instagram.com/kemi.cakess"), "unverified");
  });

  it("asks for re-verification when the seller's QIE ID moved", () => {
    const v = check("instagram.com/tunde.gadgets");
    expectStatus(v, "unverified");
    expect(v.headline).toContain("re-verification");
    expect(v.vendor?.qieName).toBe("tundegadgets.qie");
  });

  it("never suggests a seller whose QIE ID moved", () => {
    expectStatus(check("instagram.com/tunde_gadgets"), "unverified");
  });
});

describe("checkIdentifier: phone numbers", () => {
  it.each(["0803 123 4567", "+234 803 123 4567", "https://wa.me/2348031234567"])(
    "matches the seller's WhatsApp number given as %s",
    (input) => {
      const v = check(input);
      expectStatus(v, "match");
      expect(v.vendor?.qieName).toBe("adafashion.qie");
    },
  );

  it("does not match a different number", () => {
    expectStatus(check("08039999999"), "unverified");
  });

  it("refuses phone checks without the server-side commitment", () => {
    const v = checkIdentifier("08031234567", snapshot);
    expectStatus(v, "invalid");
  });
});

describe("checkIdentifier: payout addresses", () => {
  it.each([
    [ADA_TRON, "payout"],
    [ADA_BTC, "payout"],
    [ADA_WALLET.toUpperCase().replace("0X", "0x"), "payout"],
  ])("matches %s from the seller's QIE ID", (input, via) => {
    const v = check(input);
    expectStatus(v, "match");
    expect(v.vendor?.qieName).toBe("adafashion.qie");
    expect(v.via?.type).toBe(via);
  });

  it("recognises the registered wallet even if it is not a published payout", () => {
    const v = checkIdentifier(KEMI_WALLET, { ...snapshot, vendors: [{ ...snapshot.vendors[1]!, payouts: [] }] });
    expectStatus(v, "match");
    expect(v.via?.type).toBe("wallet");
  });

  it("detects address poisoning", () => {
    const v = check(POISONED_EVM);
    expectStatus(v, "close_match");
    expect(v.headline).toBe("This address is a look-alike. Do not pay it.");
    expect(v.suggestions[0]).toMatchObject({ reason: "poisoning", value: ADA_WALLET });
  });

  it("detects TRON address poisoning", () => {
    const fake = `${ADA_TRON.slice(0, 5)}${"z".repeat(24)}${ADA_TRON.slice(-5)}`;
    const v = checkIdentifier({ kind: "address", chain: "tron", address: fake, raw: fake }, snapshot);
    expectStatus(v, "close_match");
    expect(v.suggestions[0]?.value).toBe(ADA_TRON);
  });

  it("reports an unrelated address as unverified", () => {
    expectStatus(check("0x9999999999999999999999999999999999999999"), "unverified");
  });
});

describe("checkIdentifier: QIE IDs", () => {
  it("matches a verified seller's name", () => {
    expectStatus(check("AdaFashion.qie"), "match");
  });

  it("flags a lookalike name", () => {
    const v = check("adafashi0n.qie");
    expectStatus(v, "close_match");
    expect(v.suggestions[0]?.value).toBe("adafashion.qie");
  });

  it("flags a name that no longer resolves to the seller", () => {
    expectStatus(check("tundegadgets.qie"), "unverified");
  });
});

describe("checkIdentifier: input errors", () => {
  it.each(["", "   ", "!!!", "instagram.com/p/C0d3xyz"])("rejects %j", (input) => {
    expectStatus(check(input), "invalid");
  });

  it("explains that bank account numbers are not supported yet", () => {
    const v = check("0123456789");
    expectStatus(v, "invalid");
    expect(v.detail).toContain("Bank account numbers");
  });
});

describe("confirmPayee", () => {
  it("confirms the seller's own payout address", () => {
    const v = confirm("instagram.com/ada.fashion", ADA_TRON);
    expectStatus(v, "match");
    expect(v.headline).toMatch(/belongs to adafashion\.qie$/);
  });

  it("confirms the seller's own WhatsApp number", () => {
    expectStatus(confirm("adafashion.qie", "08031234567"), "match");
  });

  it("rejects another verified seller's address", () => {
    const v = confirm("instagram.com/ada.fashion", KEMI_WALLET);
    expectStatus(v, "no_match");
    expect(v.detail).toContain("kemikitchen.qie");
  });

  it("rejects a poisoned copy of the seller's address", () => {
    const v = confirm("instagram.com/ada.fashion", POISONED_EVM);
    expectStatus(v, "no_match");
    expect(v.headline).toContain("look-alike");
    expect(v.suggestions[0]?.value).toBe(ADA_WALLET);
  });

  it("rejects an address the seller never published and lists the real ones", () => {
    const v = confirm("@ada.fashion", "0x9999999999999999999999999999999999999999");
    expectStatus(v, "no_match");
    expect(v.detail).toContain("TRON");
  });

  it("cannot confirm anything for an unverified seller", () => {
    const v = confirm("instagram.com/ada_fashion", ADA_TRON);
    expectStatus(v, "close_match");
    expect(v.headline).toMatch(/^Can't confirm the payee/);
  });

  it("reports unreadable payment details", () => {
    expectStatus(confirm("@ada.fashion", "???"), "invalid");
  });
});

describe("signals", () => {
  it("describes evidence without judgement", () => {
    const labels = check("@ada.fashion").signals.map((s) => s.label);
    expect(labels).toContain("QIE ID adafashion.qie confirmed live on QIE Mainnet");
    expect(labels).toContain("12 co-signed deliveries from 9 buyers");
    expect(labels).toContain("1 past dispute, all withdrawn");
    expect(labels.some((l) => l.startsWith("Proved control of Instagram, TikTok, WhatsApp"))).toBe(true);
  });

  it("warns about new sellers and open disputes", () => {
    const signals = check("instagram.com/kemi_kitchen").signals;
    expect(signals).toContainEqual({ tone: "caution", label: "New seller, verified 3 days ago" });
    expect(signals).toContainEqual({ tone: "danger", label: "1 open dispute from buyers" });
  });
});
