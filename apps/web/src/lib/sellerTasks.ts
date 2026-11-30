import {
  formatDate,
  PLATFORM_INFO,
  type BindingRequestView,
  type BindingView,
  type Platform,
  type TradeView,
  type VendorProfile,
} from "@truevendor/core";

import type { ApiEscrow } from "@/lib/api";

/** Renewal reminders start this long before a page's verification ends. */
export const RENEW_WINDOW_DAYS = 30;

/** A rejected request stays on the to-do list this long, unless the page is verified or sent again first. */
export const REJECTION_SHOWN_DAYS = 14;

/** Where sellers edit their QIE ID records: the payout addresses and the wallet it points to. */
export const QIE_WALLET_URL = "https://qiewallet.me";

export type TaskTone = "urgent" | "todo" | "waiting";

/** One thing a seller should do next, or is waiting on, derived from their on-chain state. */
export interface SellerTask {
  id: string;
  tone: TaskTone;
  title: string;
  detail: string;
  /** What the button says. */
  action: string;
  /** An app route, or the QIE Wallet site for changes made in the QIE app. */
  href: string;
  /** The platform the task is about, so its mark can sit beside the title. */
  platform?: Platform;
  /** Set when the task is about a ProtectedPay payment, so the QUSDC mark can sit beside the title. */
  token?: "qusdc";
}

/** A ProtectedPay escrow as the seller app reads it. */
export interface SellerEscrow extends ApiEscrow {
  /** Held past its release time, judged by the chain's clock, so `claim` would go through now. */
  claimable: boolean;
}

/** Whether the contract accepts `claim` at `chainNow`, the latest block's timestamp. */
export function isClaimable(escrow: Pick<ApiEscrow, "status" | "releaseAfter">, chainNow: number): boolean {
  return escrow.status === "funded" && chainNow >= escrow.releaseAfter;
}

export type SetupStep = { id: "connect" | "claim" | "verify" | "share"; label: string; done: boolean };

/** Whether a page's verification ends within the renewal window. */
export function renewsSoon(binding: BindingView, now: number): boolean {
  return binding.active && binding.expiresAt < now + RENEW_WINDOW_DAYS * 86_400;
}

export function channelLabel(platform: BindingView["platform"], display: string): string {
  return `${PLATFORM_INFO[platform].label} ${platform === "whatsapp" ? display : `@${display}`}`;
}

const TONE_ORDER: Record<TaskTone, number> = { urgent: 0, todo: 1, waiting: 2 };

/**
 * What the seller should do next, most urgent first. Everything here is read from the registry,
 * the trade log, ProtectedPay and the seller's QIE ID, so the list clears itself when the work is done.
 */
export function sellerTasks(
  vendor: VendorProfile,
  requests: readonly BindingRequestView[],
  trades: readonly TradeView[],
  now: number,
  escrows: readonly SellerEscrow[] = [],
): SellerTask[] {
  const tasks: SellerTask[] = [];

  if (!vendor.nameCurrent) {
    tasks.push({
      id: "moved",
      tone: "urgent",
      title: "Point your QIE ID back to this wallet",
      detail: "Until then, buyers see your pages as unverified.",
      action: "Open QIE Wallet",
      href: QIE_WALLET_URL,
    });
  }

  const unanswered = trades.filter((t) => t.dispute === "open" && !t.response).length;
  if (unanswered > 0) {
    tasks.push({
      id: "reply",
      tone: "urgent",
      title: unanswered === 1 ? "Reply to 1 buyer" : `Reply to ${unanswered} buyers`,
      detail: "A problem with a delivery. Your reply is public.",
      action: "Reply",
      href: "/sell/deliveries",
    });
  }

  const frozen = escrows.filter((e) => e.status === "disputed");
  const frozenUnanswered = frozen.filter((e) => !e.response).length;
  if (frozenUnanswered > 0) {
    tasks.push({
      id: "escrow-reply",
      tone: "urgent",
      title: frozenUnanswered === 1 ? "A buyer froze a payment" : `Buyers froze ${frozenUnanswered} payments`,
      detail: "Reply, or refund them in full.",
      action: "Reply",
      href: "/sell/deliveries",
      token: "qusdc",
    });
  }

  const claimable = escrows.filter((e) => e.claimable);
  if (claimable.length > 0) {
    tasks.push({
      id: "escrow-claim",
      tone: "todo",
      title: claimable.length === 1 ? `Claim ${claimable[0]!.amountLabel}` : `Claim ${claimable.length} payments`,
      detail: "The protection window has closed.",
      action: "Claim payment",
      href: "/sell/deliveries",
      token: "qusdc",
    });
  }

  const pending = requests.filter((r) => r.status === "pending");
  const active = vendor.bindings.filter((b) => b.active);
  const rejected = openRejections(vendor, requests, now);
  if (active.length === 0 && pending.length === 0 && rejected.length === 0) {
    tasks.push({
      id: "verify",
      tone: "todo",
      title: "Verify your first page",
      detail: "Buyers can't match you until a page is verified.",
      action: "Verify a page",
      href: "/sell/pages",
    });
  }

  for (const request of rejected) {
    tasks.push({
      id: `rejected:${request.id}`,
      tone: "todo",
      title: `${channelLabel(request.platform, request.display)} wasn't approved`,
      detail: "Check the code is in your bio, then send it again.",
      action: "Verify again",
      href: "/sell/pages",
      platform: request.platform,
    });
  }

  for (const binding of vendor.bindings) {
    if (binding.revoked) continue;
    const label = channelLabel(binding.platform, binding.display);
    if (renewsSoon(binding, now)) {
      tasks.push({
        id: `renew:${binding.key}`,
        tone: "todo",
        title: `Renew ${label}`,
        detail: `Verified until ${formatDate(binding.expiresAt)}.`,
        action: "Renew",
        href: "/sell/pages",
        platform: binding.platform,
      });
    } else if (!binding.active && !hasLiveTwin(binding, vendor.bindings)) {
      tasks.push({
        id: `renew:${binding.key}`,
        tone: "todo",
        title: `Re-verify ${label}`,
        detail: `Expired on ${formatDate(binding.expiresAt)}. Buyers see it as unverified.`,
        action: "Verify again",
        href: "/sell/pages",
        platform: binding.platform,
      });
    }
  }

  if (vendor.nameCurrent && vendor.payouts.length === 0) {
    tasks.push({
      id: "payouts",
      tone: "todo",
      title: "Add a payout address to your QIE ID",
      detail: "Buyers can only confirm wallets listed on your QIE ID.",
      action: "See payouts",
      href: "/sell/payouts",
    });
  }

  if (active.length > 0 && vendor.record.trades === 0) {
    tasks.push({
      id: "receipt",
      tone: "todo",
      title: "Send your first receipt",
      detail: "Each co-signed delivery adds to your record.",
      action: "Send a receipt",
      href: "/sell/receipts",
    });
  }

  for (const request of pending) {
    tasks.push({
      id: `review:${request.id}`,
      tone: "waiting",
      title: `${channelLabel(request.platform, request.display)} is under review`,
      detail: "An attester is looking for your bio code.",
      action: "View",
      href: "/sell/pages",
      platform: request.platform,
    });
  }

  const frozenAnswered = frozen.length - frozenUnanswered;
  if (frozenAnswered > 0) {
    tasks.push({
      id: "escrow-frozen",
      tone: "waiting",
      title: frozenAnswered === 1 ? "A payment is frozen" : `${frozenAnswered} payments are frozen`,
      detail: "You replied. Waiting on the buyer or a reviewer.",
      action: "View",
      href: "/sell/deliveries",
      token: "qusdc",
    });
  }

  return tasks.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
}

/**
 * Recent rejections the seller hasn't followed up: no live page for that handle and no newer
 * request for it. Older ones drop off after `REJECTION_SHOWN_DAYS`.
 */
export function openRejections(
  vendor: VendorProfile,
  requests: readonly BindingRequestView[],
  now: number,
): BindingRequestView[] {
  const same = (a: { platform: Platform; subject: string }, b: { platform: Platform; subject: string }) =>
    a.platform === b.platform && a.subject === b.subject;
  return requests.filter(
    (r) =>
      r.status === "rejected" &&
      r.decidedAt > now - REJECTION_SHOWN_DAYS * 86_400 &&
      !vendor.bindings.some((b) => b.active && same(b, r)) &&
      !requests.some((o) => o.id > r.id && same(o, r)),
  );
}

/** An expired binding that was since re-verified needs no reminder. */
function hasLiveTwin(binding: BindingView, all: readonly BindingView[]): boolean {
  return all.some((b) => b.active && b.platform === binding.platform && b.display === binding.display);
}

/**
 * First-run progress: connect, link a QIE ID, verify a page, share the pass. Sharing counts as
 * done once the seller has shared their pass link (`shared`) or a buyer has co-signed a delivery.
 */
export function setupSteps(
  vendor: VendorProfile | null,
  requests: readonly BindingRequestView[],
  shared = false,
): SetupStep[] {
  const verified = Boolean(vendor?.bindings.some((b) => b.active));
  return [
    { id: "connect", label: "Connect wallet", done: true },
    { id: "claim", label: "Link your QIE ID", done: Boolean(vendor) },
    {
      id: "verify",
      label: requests.some((r) => r.status === "pending") && !verified ? "Page under review" : "Verify a page",
      done: verified,
    },
    { id: "share", label: "Share your pass", done: Boolean(vendor && (shared || vendor.record.trades > 0)) },
  ];
}
