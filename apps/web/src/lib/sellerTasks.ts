import {
  formatDate,
  PLATFORM_INFO,
  type BindingRequestView,
  type BindingView,
  type TradeView,
  type VendorProfile,
} from "@truevendor/core";

/** Renewal reminders start this long before a page's verification ends. */
export const RENEW_WINDOW_DAYS = 30;

export type TaskTone = "urgent" | "todo" | "waiting";

/** One thing a seller should do next, or is waiting on, derived from their on-chain state. */
export interface SellerTask {
  id: string;
  tone: TaskTone;
  title: string;
  detail: string;
  href: string;
}

export type SetupStep = { id: "connect" | "claim" | "verify" | "share"; label: string; done: boolean };

export function channelLabel(platform: BindingView["platform"], display: string): string {
  return `${PLATFORM_INFO[platform].label} ${platform === "whatsapp" ? display : `@${display}`}`;
}

const TONE_ORDER: Record<TaskTone, number> = { urgent: 0, todo: 1, waiting: 2 };

/**
 * What the seller should do next, most urgent first. Everything here is read from the registry,
 * the trade log and the seller's QIE ID, so the list clears itself when the work is done.
 */
export function sellerTasks(
  vendor: VendorProfile,
  requests: readonly BindingRequestView[],
  trades: readonly TradeView[],
  now: number,
): SellerTask[] {
  const tasks: SellerTask[] = [];

  if (!vendor.nameCurrent) {
    tasks.push({
      id: "moved",
      tone: "urgent",
      title: "Point your QIE ID back to this wallet",
      detail: "Buyers see every page you verified as unverified until it resolves to this wallet again.",
      href: "/sell",
    });
  }

  const unanswered = trades.filter((t) => t.dispute === "open" && !t.response).length;
  if (unanswered > 0) {
    tasks.push({
      id: "reply",
      tone: "urgent",
      title: unanswered === 1 ? "Reply to 1 buyer" : `Reply to ${unanswered} buyers`,
      detail: "They reported a problem with a delivery. Buyers who check you will read your reply.",
      href: "/sell/deliveries",
    });
  }

  const pending = requests.filter((r) => r.status === "pending");
  const active = vendor.bindings.filter((b) => b.active);
  if (active.length === 0 && pending.length === 0) {
    tasks.push({
      id: "verify",
      tone: "todo",
      title: "Verify your first page",
      detail: "Buyers can't match you until you prove you control an Instagram, TikTok or WhatsApp.",
      href: "/sell/pages",
    });
  }

  const renewBy = now + RENEW_WINDOW_DAYS * 86_400;
  for (const binding of vendor.bindings) {
    if (binding.revoked) continue;
    const label = channelLabel(binding.platform, binding.display);
    if (binding.active && binding.expiresAt < renewBy) {
      tasks.push({
        id: `renew:${binding.key}`,
        tone: "todo",
        title: `Renew ${label}`,
        detail: `Its verification ends on ${formatDate(binding.expiresAt)}. Renewing takes a new bio code.`,
        href: "/sell/pages",
      });
    } else if (!binding.active && !hasLiveTwin(binding, vendor.bindings)) {
      tasks.push({
        id: `renew:${binding.key}`,
        tone: "todo",
        title: `Re-verify ${label}`,
        detail: `Its verification ended on ${formatDate(binding.expiresAt)}, so buyers see it as unverified.`,
        href: "/sell/pages",
      });
    }
  }

  if (vendor.nameCurrent && vendor.payouts.length === 0) {
    tasks.push({
      id: "payouts",
      tone: "todo",
      title: "Add a payout address to your QIE ID",
      detail: "Buyers can only confirm a payee you've published in your QIE ID records.",
      href: "/sell/payouts",
    });
  }

  if (active.length > 0 && vendor.record.trades === 0) {
    tasks.push({
      id: "receipt",
      tone: "todo",
      title: "Send your first receipt",
      detail: "After a sale, send the buyer a receipt link. Each co-signed delivery adds to your record.",
      href: "/sell/receipts",
    });
  }

  for (const request of pending) {
    tasks.push({
      id: `review:${request.id}`,
      tone: "waiting",
      title: `${channelLabel(request.platform, request.display)} is under review`,
      detail: "An attester will look for your bio code. You don't need to do anything.",
      href: "/sell/pages",
    });
  }

  return tasks.sort((a, b) => TONE_ORDER[a.tone] - TONE_ORDER[b.tone]);
}

/** An expired binding that was since re-verified needs no reminder. */
function hasLiveTwin(binding: BindingView, all: readonly BindingView[]): boolean {
  return all.some((b) => b.active && b.platform === binding.platform && b.display === binding.display);
}

/** First-run progress: connect, claim a QIE ID, verify a page, share the pass. */
export function setupSteps(vendor: VendorProfile | null, requests: readonly BindingRequestView[]): SetupStep[] {
  const verified = Boolean(vendor?.bindings.some((b) => b.active));
  return [
    { id: "connect", label: "Connect your wallet", done: true },
    { id: "claim", label: "Claim your QIE ID", done: Boolean(vendor) },
    {
      id: "verify",
      label: requests.some((r) => r.status === "pending") && !verified ? "Page under review" : "Verify your first page",
      done: verified,
    },
    { id: "share", label: "Share your pass", done: Boolean(vendor && vendor.record.trades > 0) },
  ];
}
