import { describe, expect, it } from "vitest";

import { checkIdentifier, confirmPayee, type Verdict } from "../src/verdict";
import {
  ADA_BTC,
  ADA_GTBANK,
  ADA_KUDA,
  ADA_TRON,
  ADA_WALLET,
  KEMI_WALLET,
  KEMI_ZENITH,
  SHARED_ACCOUNT,
  TUNDE_ACCOUNT,
  commitBankAccount,
  commitPhone,
  snapshot,
} from "./fixtures";

const options = { phoneCommitment: commitPhone, bankAccountCommitment: commitBankAccount };
const check = (input: string) => checkIdentifier(input, snapshot, options);
const confirm = (seller: string, payee: string) => confirmPayee(seller, payee, snapshot, options);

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
    expect(v.detail.toLowerCase()).not.toContain("scam");
    expect(v.detail).toContain("Don't pay until they verify.");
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

  it("can't match bank accounts without the server's commitment", () => {
    const v = checkIdentifier(ADA_GTBANK, snapshot, { phoneCommitment: commitPhone });
    expectStatus(v, "invalid");
    expect(v.headline).toBe("Bank account checks are unavailable here");
  });
});

describe("checkIdentifier: bank accounts", () => {
  it.each([ADA_GTBANK, "012 345 6789", "0123456789 GTBank", "GTB: 0123456789 Ada Okafor"])(
    "finds the seller that published %s",
    (input) => {
      const v = check(input);
      expectStatus(v, "match");
      expect(v.vendor?.qieName).toBe("adafashion.qie");
      expect(v.via).toMatchObject({ type: "bankAccount", account: { display: "GTBank ····6789", bank: "gtbank" } });
      expect(v.headline).toBe("GTBank ····6789 is on adafashion.qie's profile");
      expect(v.detail).toContain("account name your bank shows");
      expect(v.listedBy?.map((x) => x.qieName)).toEqual(["adafashion.qie"]);
    },
  );

  it("doesn't match the same number at a different bank", () => {
    const v = check(`${ADA_GTBANK} Zenith`);
    expectStatus(v, "unverified");
    expect(v.vendor).toBeUndefined();
    expect(v.headline).toBe("No verified seller lists Zenith Bank ····6789");
    expect(v.detail).toContain("at GTBank, not Zenith Bank");
  });

  it("won't pick between sellers that published the same account", () => {
    const v = check(SHARED_ACCOUNT);
    expectStatus(v, "unverified");
    expect(v.vendor).toBeUndefined();
    expect(v.listedBy).toHaveLength(2);
    expect(v.detail).toContain("adafashion.qie, kemikitchen.qie");
  });

  it("ignores accounts of a seller whose QIE ID moved", () => {
    const v = check(TUNDE_ACCOUNT);
    expectStatus(v, "unverified");
    expect(v.listedBy).toEqual([]);
  });

  it("is unverified, not an accusation, when nobody published it", () => {
    const v = check("1112223334");
    expectStatus(v, "unverified");
    expect(v.headline).toBe("No verified seller lists Bank account ····3334");
    expect(v.detail).not.toContain("leading 0");
  });

  it("never says scam", () => {
    const verdicts = [ADA_GTBANK, SHARED_ACCOUNT, "1112223334", `${ADA_GTBANK} UBA`].map(check);
    verdicts.push(confirm("@ada.fashion", "9990006789"), confirm("@ada.fashion", KEMI_ZENITH));
    for (const v of verdicts) expect(`${v.headline} ${v.detail}`.toLowerCase()).not.toContain("scam");
  });

  it("suggests the leading 0 when it looks like a mobile number", () => {
    expect(check("8039998888").detail).toContain("If it's a phone number, include the leading 0.");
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

  it("confirms the seller's own bank account", () => {
    const v = confirm("instagram.com/ada.fashion", "0123456789 GTB");
    expectStatus(v, "match");
    expect(v.headline).toBe("GTBank ····6789 is on adafashion.qie's pass");
    expect(v.via?.type).toBe("bankAccount");
    expect(v.detail).toContain("account name your bank shows");
  });

  it("confirms an account the seller shares with another seller", () => {
    expectStatus(confirm("kemikitchen.qie", SHARED_ACCOUNT), "match");
    expectStatus(confirm("@ada.fashion", SHARED_ACCOUNT), "match");
  });

  it("rejects another seller's bank account", () => {
    const v = confirm("@ada.fashion", KEMI_ZENITH);
    expectStatus(v, "no_match");
    expect(v.headline).toBe("That account is on a different seller's profile");
    expect(v.detail).toContain("kemikitchen.qie's profile, not adafashion.qie's");
  });

  it("rejects the seller's number at a different bank", () => {
    const v = confirm("@ada.fashion", `${ADA_GTBANK} UBA`);
    expectStatus(v, "no_match");
    expect(v.headline).toBe("adafashion.qie published this number at GTBank");
    expect(v.detail).toContain("Pay only GTBank ····6789");
  });

  it("calls out an account that copies the last four digits", () => {
    const v = confirm("@ada.fashion", "9990006789");
    expectStatus(v, "no_match");
    expect(v.headline).toBe("adafashion.qie hasn't published this account");
    expect(v.detail).toContain("same four digits as GTBank ····6789");
  });

  it("lists the seller's published accounts when the account isn't theirs", () => {
    const v = confirm("@ada.fashion", "1112223334");
    expectStatus(v, "no_match");
    expect(v.detail).toBe(
      `adafashion.qie's published bank accounts are: GTBank ····6789, Kuda ····${ADA_KUDA.slice(-4)}, Bank account ····1111.`,
    );
  });

  it("doesn't check a bank account against an unverified seller", () => {
    const v = confirm("instagram.com/ada_fashion", ADA_GTBANK);
    expect(v.status).not.toBe("match");
    expect(v.headline).toMatch(/^Can't confirm the payee/);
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
