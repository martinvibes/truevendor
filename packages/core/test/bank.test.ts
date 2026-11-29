import { describe, expect, it } from "vitest";
import { stringToBytes } from "viem";

import {
  bankName,
  couldBeMobileNumber,
  maskBankAccount,
  NIGERIAN_BANKS,
  parseBank,
  parseBankAccount,
  parseBankDisplay,
  type BankId,
} from "../src/bank";
import { createBankAccountCommitter } from "../src/server";
import { commitBankAccount, commitPhone, PEPPER } from "./fixtures";

const BANKS = Object.keys(NIGERIAN_BANKS) as BankId[];

describe("parseBank", () => {
  it.each([
    ["GTB", "gtbank"],
    ["GT Bank", "gtbank"],
    ["Guaranty Trust Bank PLC", "gtbank"],
    ["Zenith Bank Plc", "zenith"],
    ["First Bank of Nigeria", "firstbank"],
    ["FBN", "firstbank"],
    ["Kuda Microfinance Bank", "kuda"],
    ["Kuda MFB", "kuda"],
    ["OPay", "opay"],
    ["Moniepoint MFB", "moniepoint"],
    ["Stanbic IBTC Bank", "stanbic"],
    ["United Bank for Africa", "uba"],
  ])("reads %j as %s", (input, bank) => {
    expect(parseBank(input)).toBe(bank);
  });

  it("recognises every bank by its own name and aliases, with no alias shared", () => {
    for (const bank of BANKS) {
      for (const alias of [bankName(bank), ...NIGERIAN_BANKS[bank].aliases]) {
        expect(parseBank(alias), alias).toBe(bank);
      }
    }
  });

  it("accepts its own bank ids, so clients can send them back", () => {
    for (const bank of BANKS) expect(parseBank(bank)).toBe(bank);
  });

  it.each(["", "Bank", "Some Unknown Bank", "PLC"])("doesn't guess for %j", (input) => {
    expect(parseBank(input)).toBeNull();
  });
});

describe("parseBankAccount", () => {
  it("keeps only the 10 digits and the bank", () => {
    expect(parseBankAccount("Account number: 012-345-6789, GTBank (Ada Okafor)")).toEqual({
      nuban: "0123456789",
      bank: "gtbank",
    });
  });

  it.each(["012345678", "01234567890", "+2340123456789", "ada0123456789", "0123456789x", "@0123456789"])(
    "rejects %j",
    (input) => {
      expect(parseBankAccount(input)).toBeNull();
    },
  );
});

describe("masked labels", () => {
  it("shows the bank and the last four digits", () => {
    expect(maskBankAccount("0123456789", "gtbank")).toBe("GTBank ····6789");
    expect(maskBankAccount("0123456789", null)).toBe("Bank account ····6789");
  });

  it("fit the registry's 48-byte limit and read back the same", () => {
    for (const bank of [...BANKS, null]) {
      const display = maskBankAccount("0123456789", bank);
      expect(stringToBytes(display).length).toBeLessThanOrEqual(48);
      expect(parseBankDisplay(display)).toEqual({ bank, last4: "6789" });
    }
  });

  it("tolerates labels other clients wrote", () => {
    expect(parseBankDisplay("Zenith **** 1234")).toEqual({ bank: "zenith", last4: "1234" });
    expect(parseBankDisplay("Savings")).toEqual({ bank: null, last4: null });
  });
});

describe("createBankAccountCommitter", () => {
  it("is deterministic, keyed, and distinct from phone commitments", () => {
    const subject = commitBankAccount("0123456789");
    expect(subject).toMatch(/^0x[0-9a-f]{64}$/);
    expect(commitBankAccount("0123456789")).toBe(subject);
    expect(commitBankAccount("0123456780")).not.toBe(subject);
    expect(createBankAccountCommitter(`${PEPPER}x`)("0123456789")).not.toBe(subject);
    expect(commitPhone("+2340123456789")).not.toBe(subject);
  });

  it("only takes a 10-digit account number and a strong pepper", () => {
    expect(() => commitBankAccount("012345678")).toThrow("10-digit");
    expect(() => commitBankAccount("012 345 6789")).toThrow("10-digit");
    expect(() => createBankAccountCommitter("short")).toThrow("at least 32 bytes");
  });
});

it("spots account numbers that may be a mobile number missing its 0", () => {
  expect(couldBeMobileNumber("8031234567")).toBe(true);
  expect(couldBeMobileNumber("0123456789")).toBe(false);
});
