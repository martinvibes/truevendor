import { describe, expect, it } from "vitest";

import { payeeStep, traceOf } from "../src/trace";
import { checkIdentifier, confirmPayee } from "../src/verdict";
import {
  ADA_GTBANK,
  ADA_PHONE,
  ADA_TRON,
  ADA_WALLET,
  KEMI_ZENITH,
  SHARED_ACCOUNT,
  commitBankAccount,
  commitPhone,
  snapshot,
} from "./fixtures";

const options = { phoneCommitment: commitPhone, bankAccountCommitment: commitBankAccount };
const trace = (input: string) => traceOf(checkIdentifier(input, snapshot, options), snapshot);
const texts = (input: string) => trace(input).map((s) => s.text);

/** Same first and last characters as ada's addresses, different in between. */
const POISONED_EVM = "0x1234ffff99999999999999999999999999995678";
const POISONED_TRON = `${ADA_TRON.slice(0, 5)}${"z".repeat(24)}${ADA_TRON.slice(-5)}`;

describe("traceOf", () => {
  it("walks a copycat handle through read, search, compare and the genuine seller's payouts", () => {
    const steps = trace("instagram.com/ada_fashion");
    expect(steps.map((s) => [s.step, s.result])).toEqual([
      ["read", "info"],
      ["search", "info"],
      ["compare", "warn"],
      ["payouts", "pass"],
    ]);
    expect(steps[0]?.text).toBe("Read @ada_fashion as a handle on Instagram");
    // ada.fashion and kemi_kitchen are live; kemi.cakes expired and tunde's name moved.
    expect(steps[1]?.text).toBe("Searched 2 verified pages on QIE Mainnet at block 1,000,000");
    expect(steps[2]?.text).toBe(
      "No exact match. It looks like @ada.fashion (adafashion.qie): same letters with a different dot or underscore",
    );
    expect(steps[3]?.text).toBe("Read 3 payout addresses from adafashion.qie's QIE ID");
  });

  it("confirms an exact match with the date it was verified", () => {
    const [, , compare] = trace("@ada.fashion");
    expect(compare).toMatchObject({ result: "pass" });
    expect(compare?.text).toMatch(/^Exact match: verified for adafashion\.qie on \d+ \w+ \d{4}$/);
  });

  it("lists every platform a bare handle is valid on", () => {
    expect(texts("nobody.here")[0]).toBe("Read @nobody.here as a handle on Instagram, TikTok and Facebook");
  });

  it("says plainly when nothing vouches for a handle, without payouts", () => {
    const steps = trace("instagram.com/somebody_else");
    expect(steps).toHaveLength(3);
    expect(steps[2]).toEqual({
      step: "compare",
      result: "info",
      text: "No exact match, and it doesn't imitate a verified seller",
    });
  });

  it("warns, without payouts, when a seller's verification is no longer active", () => {
    const steps = trace("instagram.com/tunde.gadgets");
    expect(steps.at(-1)).toMatchObject({ step: "compare", result: "warn" });
    expect(steps.some((s) => s.step === "payouts")).toBe(false);
  });

  it("explains address poisoning by the characters it copies", () => {
    const verdict = checkIdentifier({ kind: "address", chain: "tron", address: POISONED_TRON, raw: POISONED_TRON }, snapshot);
    const steps = traceOf(verdict, snapshot);
    expect(steps[0]?.text).toBe("Read a TRON (USDT-TRC20) address");
    expect(steps[1]?.text).toBe("Compared it with the payout addresses of 2 verified sellers at block 1,000,000");
    expect(steps[2]).toMatchObject({ result: "warn" });
    expect(steps[2]?.text).toContain("Starts and ends like adafashion.qie's address");
  });

  it("matches a published payout address", () => {
    expect(texts(ADA_TRON)[2]).toBe("Published in adafashion.qie's QIE ID records");
    expect(texts(ADA_WALLET)[2]).toBe("Published in adafashion.qie's QIE ID records");
  });

  it("says phone numbers are matched privately", () => {
    const steps = trace(ADA_PHONE);
    expect(steps[0]?.text).toContain("matched privately and never stored");
    expect(steps[1]?.text).toContain("1 verified WhatsApp number at");
    expect(steps[2]).toMatchObject({ result: "pass" });
  });

  it("says bank accounts are matched privately and self-published", () => {
    const steps = trace(ADA_GTBANK);
    expect(steps[0]?.text).toBe("Read a bank account number. It is matched privately and never stored");
    expect(steps[1]?.text).toContain("5 bank accounts sellers published on TrueVendor at block");
    expect(steps[2]).toMatchObject({ result: "pass" });
    expect(steps[2]?.text).toContain("adafashion.qie published it on their profile");
    expect(texts(`${ADA_GTBANK} GTBank`)[0]).toBe(
      "Read a GTBank account number. It is matched privately and never stored",
    );
  });

  it("warns when several sellers published the same account", () => {
    expect(trace(SHARED_ACCOUNT)[2]).toEqual({
      step: "compare",
      result: "warn",
      text: "2 sellers published it (adafashion.qie, kemikitchen.qie), so it doesn't identify one",
    });
  });

  it("says plainly when nobody published an account", () => {
    expect(texts("1112223334")).toHaveLength(3);
    expect(texts("1112223334")[2]).toBe("No verified seller has published this account");
  });

  it("stops at the first step when the input can't be read", () => {
    const steps = trace("???");
    expect(steps).toEqual([{ step: "read", result: "fail", text: "We couldn't read that" }]);
  });

  it("never says scam", () => {
    const inputs = ["instagram.com/ada_fashion", "@ada.fashion", "instagram.com/somebody_else", ADA_TRON, ADA_GTBANK];
    for (const input of [...inputs, SHARED_ACCOUNT, "1112223334"]) {
      for (const text of texts(input)) expect(text.toLowerCase()).not.toContain("scam");
    }
  });
});

describe("payeeStep", () => {
  const step = (seller: string, payee: string) =>
    payeeStep(checkIdentifier(seller, snapshot, options), confirmPayee(seller, payee, snapshot, options));

  it("passes the seller's own payout address", () => {
    expect(step("@ada.fashion", ADA_TRON)).toEqual({
      step: "payee",
      result: "pass",
      text: "The payment details are on adafashion.qie's QIE ID",
    });
  });

  it("fails a poisoned copy and names the address it imitates", () => {
    const result = step("@ada.fashion", POISONED_EVM);
    expect(result.result).toBe("fail");
    expect(result.text).toContain("copy the first and last characters of adafashion.qie's");
  });

  it("fails an address the seller never published", () => {
    expect(step("@ada.fashion", "0x9999999999999999999999999999999999999999")).toMatchObject({
      result: "fail",
      text: "The payment details aren't on adafashion.qie's QIE ID",
    });
  });

  it("passes the seller's own bank account, saying who added it", () => {
    expect(step("@ada.fashion", ADA_GTBANK)).toEqual({
      step: "payee",
      result: "pass",
      text: "The bank account is on adafashion.qie's TrueVendor profile. adafashion.qie added it themselves",
    });
  });

  it("fails a bank account on another seller's profile", () => {
    expect(step("@ada.fashion", KEMI_ZENITH)).toMatchObject({
      result: "fail",
      text: "The bank account is on kemikitchen.qie's profile, not adafashion.qie's",
    });
  });

  it("fails the seller's number at another bank", () => {
    expect(step("@ada.fashion", `${ADA_GTBANK} UBA`).text).toBe(
      "adafashion.qie published this number at a different bank",
    );
  });

  it("fails a bank account the seller never published", () => {
    expect(step("@ada.fashion", "1112223334").text).toBe(
      "The bank account isn't on adafashion.qie's TrueVendor profile",
    );
  });

  it("skips the payment details when the seller isn't verified", () => {
    expect(step("instagram.com/ada_fashion", ADA_TRON).result).toBe("info");
  });
});
