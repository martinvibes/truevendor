import type { Hex } from "viem";

import { PAYOUT_CHAIN_LABEL, sameAddress, shortenAddress, type PayoutChain } from "./addresses";
import { bankName, couldBeMobileNumber, maskBankAccount } from "./bank";
import { candidatePlatforms, parseIdentifier, type Identifier } from "./identifiers";
import {
  describeLookalike,
  findLookalikes,
  isPoisonedLookalike,
  type LookalikeReason,
} from "./lookalike";
import { PLATFORM_INFO, type HandlePlatform, type Platform } from "./platforms";
import { formatDate } from "./format";
import { vendorSignals, type Signal } from "./standing";
import type { BindingView, PayeeAccountView, PayoutAddress, RegistrySnapshot, VendorProfile } from "./types";

/**
 * Confirmation-of-Payee outcomes, modelled on bank CoP schemes:
 * - `match`        the identifier belongs to a verified seller
 * - `close_match`  not verified, but it imitates a verified seller (likely impersonation)
 * - `no_match`     (payee mode) the payment destination does not belong to that seller
 * - `unverified`   nobody has proven control of this identifier — not an accusation
 * - `invalid`      the input could not be understood
 */
export type VerdictStatus = "match" | "close_match" | "no_match" | "unverified" | "invalid";

export type MatchedVia =
  | { type: "binding"; binding: BindingView }
  | { type: "payout"; payout: PayoutAddress }
  | { type: "wallet" }
  | { type: "name" }
  /** A bank account the seller published on their profile (self-declared, not attested). */
  | { type: "bankAccount"; account: PayeeAccountView };

export interface Suggestion {
  vendor: VendorProfile;
  /** The genuine value the input imitates. */
  value: string;
  platform?: Platform;
  chain?: PayoutChain;
  reason: LookalikeReason | "poisoning";
  explanation: string;
}

export interface Verdict {
  status: VerdictStatus;
  headline: string;
  detail: string;
  identifier: Identifier;
  vendor?: VendorProfile;
  via?: MatchedVia;
  /** Bank account checks: every verified seller that published the account. */
  listedBy?: VendorProfile[];
  suggestions: Suggestion[];
  signals: Signal[];
  /** Unix seconds the snapshot was read. */
  checkedAt: number;
}

export interface CheckOptions {
  /** Unix seconds; defaults to the snapshot time. */
  now?: number;
  /** Server-side keyed commitment for phone numbers. Phone checks are impossible without it. */
  phoneCommitment?: (e164: string) => Hex;
  /** Server-side keyed commitment for bank account numbers. Bank checks are impossible without it. */
  bankAccountCommitment?: (nuban: string) => Hex;
}

interface Located {
  vendor: VendorProfile;
  binding: BindingView;
}

const MAX_SUGGESTIONS = 3;

// =========================================================================================
// Single-identifier check: "who is this?"
// =========================================================================================

export function checkIdentifier(
  input: string | Identifier,
  snapshot: RegistrySnapshot,
  options: CheckOptions = {},
): Verdict {
  const identifier = typeof input === "string" ? parseIdentifier(input) : input;
  const ctx: Context = { snapshot, now: options.now ?? snapshot.fetchedAt, options };

  switch (identifier.kind) {
    case "unknown":
      return verdict(ctx, identifier, {
        status: "invalid",
        headline: "We couldn't read that",
        detail: identifier.reason,
      });
    case "handle":
      return checkHandle(ctx, identifier);
    case "phone":
      return checkPhone(ctx, identifier);
    case "bankAccount":
      return checkBankAccount(ctx, identifier);
    case "address":
      return checkAddress(ctx, identifier);
    case "qieName":
      return checkName(ctx, identifier);
  }
}

interface Context {
  snapshot: RegistrySnapshot;
  now: number;
  options: CheckOptions;
}

function verdict(
  ctx: Context,
  identifier: Identifier,
  fields: Pick<Verdict, "status" | "headline" | "detail"> & Partial<Verdict>,
): Verdict {
  return {
    suggestions: [],
    signals: fields.vendor ? vendorSignals(fields.vendor, ctx.now) : [],
    checkedAt: ctx.snapshot.fetchedAt,
    identifier,
    ...fields,
  };
}

function allBindings(snapshot: RegistrySnapshot): Located[] {
  return snapshot.vendors.flatMap((vendor) => vendor.bindings.map((binding) => ({ vendor, binding })));
}

function handleLabel(platform: Platform | null, handle: string): string {
  return platform ? `${PLATFORM_INFO[platform].label} @${handle}` : `@${handle}`;
}

function inactiveDetail(binding: BindingView): string {
  return binding.revoked
    ? `It was verified for a seller, but that verification was revoked. Treat it as unverified.`
    : `Its verification expired on ${formatDate(binding.expiresAt)} and hasn't been renewed.`;
}

/** Turns an exact binding hit into a verdict, downgrading anything stale. */
function fromExactBinding(ctx: Context, identifier: Identifier, hit: Located, label: string): Verdict {
  const { vendor, binding } = hit;
  if (!binding.active) {
    return verdict(ctx, identifier, {
      status: "unverified",
      headline: `${label} is no longer verified`,
      detail: inactiveDetail(binding),
      vendor,
    });
  }
  if (!vendor.nameCurrent) {
    return verdict(ctx, identifier, {
      status: "unverified",
      headline: `${label} needs re-verification`,
      detail:
        "This account was verified, but the seller's QIE ID has since moved to a different wallet. Don't pay until it is re-verified.",
      vendor,
    });
  }
  return verdict(ctx, identifier, {
    status: "match",
    headline: `${label} is ${vendor.qieName}`,
    detail: `Verified by ${binding.attesterLabel || "a TrueVendor attester"} on ${formatDate(binding.boundAt)}. Pay only to the addresses listed on this profile.`,
    vendor,
    via: { type: "binding", binding },
  });
}

function checkHandle(ctx: Context, identifier: Extract<Identifier, { kind: "handle" }>): Verdict {
  const { handle, platform } = identifier;
  const platforms: HandlePlatform[] = platform ? [platform] : candidatePlatforms(handle);
  const label = handleLabel(platform, handle);
  const onPlatform = allBindings(ctx.snapshot).filter((l) =>
    (platforms as Platform[]).includes(l.binding.platform),
  );

  const exact =
    onPlatform.find((l) => l.binding.display === handle && l.binding.active) ??
    onPlatform.find((l) => l.binding.display === handle);
  if (exact) {
    return fromExactBinding(ctx, identifier, exact, handleLabel(exact.binding.platform, handle));
  }

  const lookalikes = findLookalikes(
    handle,
    onPlatform.filter((l) => l.binding.active && l.vendor.nameCurrent),
    (l) => l.binding.display,
  ).slice(0, MAX_SUGGESTIONS);

  if (lookalikes.length > 0) {
    const best = lookalikes[0]!;
    return verdict(ctx, identifier, {
      status: "close_match",
      headline: `This isn't @${best.value}. It's a look-alike.`,
      detail: `Did you mean ${handleLabel(best.candidate.binding.platform, best.value)}, verified for ${best.candidate.vendor.qieName}? ${describeLookalike(best.reason)}. Copycat pages often copy a real seller's photos and change one character.`,
      suggestions: lookalikes.map((m) => ({
        vendor: m.candidate.vendor,
        value: m.value,
        platform: m.candidate.binding.platform,
        reason: m.reason,
        explanation: describeLookalike(m.reason),
      })),
    });
  }

  return verdict(ctx, identifier, {
    status: "unverified",
    headline: `No verified seller uses ${label}`,
    detail:
      "Not on TrueVendor: nobody has proven they control this account. Don't pay until they verify. Ask the seller for their TrueVendor link, or pay with buyer protection.",
  });
}

function checkPhone(ctx: Context, identifier: Extract<Identifier, { kind: "phone" }>): Verdict {
  const commit = ctx.options.phoneCommitment;
  if (!commit) {
    return verdict(ctx, identifier, {
      status: "invalid",
      headline: "Phone checks are unavailable here",
      detail: "Phone numbers are matched privately on the TrueVendor server. Try the website or the API.",
    });
  }
  const subject = commit(identifier.e164).toLowerCase();
  const hits = allBindings(ctx.snapshot).filter(
    (l) => l.binding.platform === "whatsapp" && l.binding.subject.toLowerCase() === subject,
  );
  const hit = hits.find((l) => l.binding.active) ?? hits[0];
  if (hit) return fromExactBinding(ctx, identifier, hit, `WhatsApp ${hit.binding.display}`);

  return verdict(ctx, identifier, {
    status: "unverified",
    headline: "No verified seller uses this WhatsApp number",
    detail:
      "Nobody has proven they control this number. Ask the seller for their TrueVendor link, and never pay a number you were sent after the chat started.",
  });
}

type BankAccountId = Extract<Identifier, { kind: "bankAccount" }>;

interface Listing {
  vendor: VendorProfile;
  account: PayeeAccountView;
}

const SELF_PUBLISHED =
  "Sellers add their own accounts and no attester checks them, so when you pay, make sure the account name your bank shows is the seller's.";

/** The verified sellers that published this account number, or null when it can't be matched here. */
function bankListings(ctx: Context, identifier: BankAccountId): Listing[] | null {
  const commit = ctx.options.bankAccountCommitment;
  if (!commit) return null;
  const subject = commit(identifier.nuban).toLowerCase();
  return verifiedVendors(ctx.snapshot).flatMap((vendor) =>
    (vendor.payeeAccounts ?? [])
      .filter((account) => account.subject.toLowerCase() === subject)
      .map((account) => ({ vendor, account })),
  );
}

/** The input names a different bank than the seller published for the same number. */
function otherBank(identifier: BankAccountId, account: PayeeAccountView): boolean {
  return !!identifier.bank && !!account.bank && identifier.bank !== account.bank;
}

function bankUnavailable(ctx: Context, identifier: BankAccountId, vendor?: VendorProfile): Verdict {
  return verdict(ctx, identifier, {
    status: "invalid",
    headline: "Bank account checks are unavailable here",
    detail: "Account numbers are matched privately on the TrueVendor server. Try the website or the API.",
    vendor,
  });
}

function checkBankAccount(ctx: Context, identifier: BankAccountId): Verdict {
  const listings = bankListings(ctx, identifier);
  if (!listings) return bankUnavailable(ctx, identifier);
  const label = maskBankAccount(identifier.nuban, identifier.bank);
  const listedBy = [...new Set(listings.map((l) => l.vendor))];

  if (listedBy.length === 1) {
    const { vendor, account } = listings[0]!;
    if (otherBank(identifier, account)) {
      return verdict(ctx, identifier, {
        status: "unverified",
        headline: `No verified seller lists ${label}`,
        detail: `${vendor.qieName} published this number at ${bankName(account.bank!)}, not ${bankName(identifier.bank!)}. The same number at another bank is someone else's account. Check the bank you were given.`,
        listedBy,
      });
    }
    return verdict(ctx, identifier, {
      status: "match",
      headline: `${account.display} is on ${vendor.qieName}'s profile`,
      detail: `${vendor.qieName} published this account on TrueVendor on ${formatDate(account.addedAt)}. ${SELF_PUBLISHED}`,
      vendor,
      via: { type: "bankAccount", account },
      listedBy,
    });
  }

  if (listedBy.length > 1) {
    return verdict(ctx, identifier, {
      status: "unverified",
      headline: "More than one seller lists this account",
      detail: `${listedBy.map((v) => v.qieName).join(", ")} all published it, so it can't tell you who you're paying. Ask the seller for their TrueVendor link and check the account against their profile.`,
      listedBy,
    });
  }

  const asPhone = couldBeMobileNumber(identifier.nuban) ? " If it's a phone number, include the leading 0." : "";
  return verdict(ctx, identifier, {
    status: "unverified",
    headline: `No verified seller lists ${label}`,
    detail: `Not on TrueVendor: no seller has published this account. Don't pay until they verify. Ask the seller for their TrueVendor link, and be wary of an account you were sent after the chat started.${asPhone}`,
    listedBy: [],
  });
}

/** Payee mode for bank accounts: is this account on that seller's own list? */
function confirmBankAccount(ctx: Context, vendor: VendorProfile, identifier: BankAccountId): Verdict {
  const listings = bankListings(ctx, identifier);
  if (!listings) return bankUnavailable(ctx, identifier, vendor);
  const label = maskBankAccount(identifier.nuban, identifier.bank);
  const listedBy = [...new Set(listings.map((l) => l.vendor))];
  const own = listings.find((l) => l.vendor.address === vendor.address)?.account;
  const published = vendor.payeeAccounts ?? [];

  if (own && otherBank(identifier, own)) {
    return verdict(ctx, identifier, {
      status: "no_match",
      headline: `${vendor.qieName} published this number at ${bankName(own.bank!)}`,
      detail: `You were given ${bankName(identifier.bank!)}. The same number at another bank is someone else's account. Pay only ${own.display}.`,
      vendor,
      listedBy,
    });
  }
  if (own) {
    return verdict(ctx, identifier, {
      status: "match",
      headline: `${own.display} is on ${vendor.qieName}'s pass`,
      detail: `${vendor.qieName} published this account on their TrueVendor profile on ${formatDate(own.addedAt)}. ${SELF_PUBLISHED}`,
      vendor,
      via: { type: "bankAccount", account: own },
      listedBy,
    });
  }

  const other = listedBy.length === 1 ? listedBy[0] : undefined;
  if (other) {
    return verdict(ctx, identifier, {
      status: "no_match",
      headline: "That account is on a different seller's profile",
      detail: `${label} is on ${other.qieName}'s profile, not ${vendor.qieName}'s. Don't pay until the seller explains why.`,
      vendor,
      listedBy,
    });
  }

  const last4 = identifier.nuban.slice(-4);
  const decoy = published.find((a) => a.last4 === last4);
  return verdict(ctx, identifier, {
    status: "no_match",
    headline: `${vendor.qieName} hasn't published this account`,
    detail: decoy
      ? `It ends in the same four digits as ${decoy.display}, but it's a different account. Copying the last digits makes a different account look right at a glance. Pay only ${decoy.display}.`
      : published.length
        ? `${vendor.qieName}'s published bank accounts are: ${published.map((a) => a.display).join(", ")}.`
        : `${vendor.qieName} hasn't published any bank accounts on TrueVendor. Ask them to add this one to their profile, or pay with buyer protection.`,
    vendor,
    listedBy,
  });
}

function verifiedVendors(snapshot: RegistrySnapshot): VendorProfile[] {
  return snapshot.vendors.filter((v) => v.nameCurrent);
}

function checkAddress(ctx: Context, identifier: Extract<Identifier, { kind: "address" }>): Verdict {
  const { chain, address } = identifier;
  const chainLabel = PAYOUT_CHAIN_LABEL[chain];
  const vendors = verifiedVendors(ctx.snapshot);

  for (const vendor of vendors) {
    const payout = vendor.payouts.find((p) => p.chain === chain && sameAddress(chain, p.address, address));
    if (payout) {
      return verdict(ctx, identifier, {
        status: "match",
        headline: `This ${chainLabel} address belongs to ${vendor.qieName}`,
        detail: `Read live from ${vendor.qieName}'s QIE ID record on QIE Mainnet. Only the name's owner can set it.`,
        vendor,
        via: { type: "payout", payout },
      });
    }
    if (chain === "evm" && sameAddress("evm", vendor.address, address)) {
      return verdict(ctx, identifier, {
        status: "match",
        headline: `This is ${vendor.qieName}'s QIE wallet`,
        detail: "The wallet this verified seller registered with.",
        vendor,
        via: { type: "wallet" },
      });
    }
  }

  const poisoned = poisoningSuggestions(vendors, chain, address);
  if (poisoned.length > 0) {
    const best = poisoned[0]!;
    return verdict(ctx, identifier, {
      status: "close_match",
      headline: "This address is a look-alike. Do not pay it.",
      detail: `It starts and ends like ${best.vendor.qieName}'s ${chainLabel} address (${shortenAddress(best.value)}), but it's a different address. Look-alike addresses are made to catch payments meant for someone else.`,
      suggestions: poisoned,
    });
  }

  return verdict(ctx, identifier, {
    status: "unverified",
    headline: `This ${chainLabel} address isn't linked to any verified seller`,
    detail:
      "No seller has published it on their QIE ID. Ask the seller to send their TrueVendor link and compare the address there.",
  });
}

function poisoningSuggestions(vendors: VendorProfile[], chain: PayoutChain, address: string): Suggestion[] {
  const out: Suggestion[] = [];
  for (const vendor of vendors) {
    const candidates = vendor.payouts.filter((p) => p.chain === chain).map((p) => p.address);
    if (chain === "evm") candidates.push(vendor.address);
    for (const value of candidates) {
      if (isPoisonedLookalike(address, value)) {
        out.push({
          vendor,
          value,
          chain,
          reason: "poisoning",
          explanation: "Same first and last characters, different address",
        });
      }
    }
  }
  return out.slice(0, MAX_SUGGESTIONS);
}

function checkName(ctx: Context, identifier: Extract<Identifier, { kind: "qieName" }>): Verdict {
  const vendor = ctx.snapshot.vendors.find((v) => v.qieName === identifier.name);
  if (vendor) {
    return vendor.nameCurrent
      ? verdict(ctx, identifier, {
          status: "match",
          headline: `${identifier.name} is a verified seller`,
          detail: "Their QIE ID resolves to the wallet that registered on TrueVendor.",
          vendor,
          via: { type: "name" },
        })
      : verdict(ctx, identifier, {
          status: "unverified",
          headline: `${identifier.name} needs re-verification`,
          detail: "The QIE ID now resolves to a different wallet than the one that registered.",
          vendor,
        });
  }

  const label = (name: string) => name.replace(/\.qie$/, "");
  const lookalikes = findLookalikes(
    label(identifier.name),
    verifiedVendors(ctx.snapshot).filter((v) => v.qieName),
    (v) => label(v.qieName),
  ).slice(0, MAX_SUGGESTIONS);
  if (lookalikes.length > 0) {
    const best = lookalikes[0]!;
    return verdict(ctx, identifier, {
      status: "close_match",
      headline: `${identifier.name} isn't verified. It looks like ${best.candidate.qieName}.`,
      detail: `Did you mean ${best.candidate.qieName}? ${describeLookalike(best.reason)}.`,
      suggestions: lookalikes.map((m) => ({
        vendor: m.candidate,
        value: m.candidate.qieName,
        reason: m.reason,
        explanation: describeLookalike(m.reason),
      })),
    });
  }

  return verdict(ctx, identifier, {
    status: "unverified",
    headline: `${identifier.name} isn't a verified seller`,
    detail: "This QIE ID hasn't registered on TrueVendor or proven control of any sales channel.",
  });
}

// =========================================================================================
// Payee confirmation: "I'm about to pay <seller> at <destination> — is that theirs?"
// =========================================================================================

/**
 * Confirms that a payment destination belongs to a specific seller. `seller` is how the buyer
 * knows them (handle, profile link, .qie name); `payee` is where they were asked to pay.
 */
export function confirmPayee(
  seller: string | Identifier,
  payee: string | Identifier,
  snapshot: RegistrySnapshot,
  options: CheckOptions = {},
): Verdict {
  const sellerVerdict = checkIdentifier(seller, snapshot, options);
  const payeeId = typeof payee === "string" ? parseIdentifier(payee) : payee;
  const ctx: Context = { snapshot, now: options.now ?? snapshot.fetchedAt, options };

  if (sellerVerdict.status !== "match" || !sellerVerdict.vendor) {
    return {
      ...sellerVerdict,
      headline: `Can't confirm the payee: ${lowerFirst(sellerVerdict.headline)}`,
    };
  }
  const vendor = sellerVerdict.vendor;
  if (payeeId.kind === "unknown") {
    return verdict(ctx, payeeId, {
      status: "invalid",
      headline: "We couldn't read the payment details",
      detail: payeeId.reason,
      vendor,
    });
  }
  if (payeeId.kind === "bankAccount") return confirmBankAccount(ctx, vendor, payeeId);

  const payeeVerdict = checkIdentifier(payeeId, snapshot, options);
  if (payeeVerdict.status === "match" && payeeVerdict.vendor?.address === vendor.address) {
    return {
      ...payeeVerdict,
      headline: `${describeIdentifier(payeeId)} belongs to ${vendor.qieName}`,
    };
  }

  if (payeeVerdict.status === "match" && payeeVerdict.vendor) {
    return verdict(ctx, payeeId, {
      status: "no_match",
      headline: "That belongs to a different seller",
      detail: `${describeIdentifier(payeeId)} belongs to ${payeeVerdict.vendor.qieName}, not ${vendor.qieName}. Don't pay until the seller explains why.`,
      vendor,
      suggestions: [],
    });
  }

  const poisoned =
    payeeId.kind === "address" ? poisoningSuggestions([vendor], payeeId.chain, payeeId.address) : [];
  const published = vendor.payouts
    .map((p) => `${PAYOUT_CHAIN_LABEL[p.chain]} ${shortenAddress(p.address)}`)
    .join(", ");

  return verdict(ctx, payeeId, {
    status: "no_match",
    headline: poisoned.length
      ? `This is a look-alike of ${vendor.qieName}'s address. Do not pay it.`
      : `${vendor.qieName} hasn't published this`,
    detail: poisoned.length
      ? `It copies the first and last characters of the seller's real address. Pay only ${shortenAddress(poisoned[0]!.value)}.`
      : published
        ? `${vendor.qieName}'s verified payout addresses are: ${published}.`
        : `${vendor.qieName} hasn't published any payout addresses on their QIE ID yet.`,
    vendor,
    suggestions: poisoned,
  });
}

function describeIdentifier(identifier: Identifier): string {
  switch (identifier.kind) {
    case "address":
      return `${PAYOUT_CHAIN_LABEL[identifier.chain]} address ${shortenAddress(identifier.address)}`;
    case "phone":
      return "this WhatsApp number";
    case "bankAccount":
      return maskBankAccount(identifier.nuban, identifier.bank);
    case "handle":
      return handleLabel(identifier.platform, identifier.handle);
    case "qieName":
      return identifier.name;
    case "unknown":
      return "this";
  }
}

function lowerFirst(text: string): string {
  return text.charAt(0).toLowerCase() + text.slice(1);
}
