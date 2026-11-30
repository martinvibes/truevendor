import { EMPTY_TRACK_RECORD, type BindingRequestView, type BindingView, type TradeView, type VendorProfile } from "@truevendor/core";
import { describe, expect, it } from "vitest";

import { isClaimable, sellerTasks, setupSteps, type SellerEscrow } from "@/lib/sellerTasks";

const NOW = 1_767_225_600;
const DAY = 86_400;
const WALLET = "0x3C44CdDdB6a900fa2b585dd299e03d12FA4293BC" as const;

let keys = 0;
function binding(display: string, overrides: Partial<BindingView> = {}): BindingView {
  keys += 1;
  const expiresAt = overrides.expiresAt ?? NOW + 150 * DAY;
  const revoked = overrides.revoked ?? false;
  return {
    key: `0x${keys.toString(16).padStart(64, "0")}`,
    vendor: WALLET,
    platform: "instagram",
    display,
    subject: "0x00",
    boundAt: NOW - 30 * DAY,
    expiresAt,
    attester: WALLET,
    attesterLabel: "TrueVendor Verify",
    revoked,
    active: !revoked && expiresAt > NOW,
    ...overrides,
  };
}

function vendor(overrides: Partial<VendorProfile> = {}): VendorProfile {
  return {
    address: WALLET,
    qieName: "ada.qie",
    nameCurrent: true,
    registeredAt: NOW - 60 * DAY,
    bindings: [binding("ada.fashion")],
    payouts: [{ chain: "tron", address: "TUNGxJisrxezhZaHcJCQn4mmnaE6vZnQ6g", source: "qie-id" }],
    record: { ...EMPTY_TRACK_RECORD, trades: 38, distinctBuyers: 31 },
    ...overrides,
  };
}

function trade(overrides: Partial<TradeView>): TradeView {
  return {
    id: 1,
    vendor: WALLET,
    buyer: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
    orderHash: "0x00",
    amount: 0n,
    currency: "",
    recordedAt: NOW - DAY,
    dispute: "none",
    disputeClosesAt: NOW + 59 * DAY,
    reason: "",
    response: "",
    ...overrides,
  };
}

const request = (
  status: BindingRequestView["status"],
  overrides: Partial<BindingRequestView> = {},
): BindingRequestView => ({
  id: 7,
  vendor: WALLET,
  platform: "tiktok",
  status,
  createdAt: NOW - DAY,
  decidedAt: status === "pending" ? 0 : NOW - DAY / 2,
  decidedBy: "0x0000000000000000000000000000000000000000",
  subject: "0x00",
  display: "ada.fashion",
  ...overrides,
});

function escrow(status: SellerEscrow["status"], overrides: Partial<SellerEscrow> = {}): SellerEscrow {
  const releaseAfter = overrides.releaseAfter ?? NOW + 13 * DAY;
  return {
    id: "0x01",
    vendor: WALLET,
    buyer: "0x90F79bf6EB2c4f870365E785982E1f101E93b906",
    orderHash: "0x02",
    amount: "25000000",
    amountLabel: "QUSDC 25",
    status,
    statusLabel: "",
    fundedAt: NOW - DAY,
    releaseAfter,
    deadline: NOW + 13 * DAY,
    closedAt: 0,
    refunded: "0",
    qieSpent: "0",
    reason: status === "disputed" ? "It never arrived" : "",
    response: "",
    resolution: "",
    actions: { confirm: false, dispute: false, respond: false, refund: false, claim: false, resolve: false, confirmRecords: false },
    checkedAt: NOW,
    claimable: isClaimable({ status, releaseAfter }, NOW),
    ...overrides,
  };
}

const ids = (tasks: ReturnType<typeof sellerTasks>) => tasks.map((t) => t.id);

describe("sellerTasks", () => {
  it("has nothing to do for a healthy seller", () => {
    expect(sellerTasks(vendor(), [], [], NOW)).toEqual([]);
  });

  it("puts unanswered disputes first and stops asking once the seller replies", () => {
    const open = trade({ dispute: "open", reason: "Wrong size" });
    const tasks = sellerTasks(vendor(), [request("pending")], [open, { ...open, id: 2 }], NOW);
    expect(tasks[0]).toMatchObject({ id: "reply", tone: "urgent", title: "Reply to 2 buyers", action: "Reply" });
    expect(tasks.at(-1)).toMatchObject({ tone: "waiting", title: "TikTok @ada.fashion is under review" });

    const answered = sellerTasks(vendor(), [], [{ ...open, response: "Sent the right size today" }], NOW);
    expect(ids(answered)).not.toContain("reply");
  });

  it("asks a seller with no pages to verify one, unless a request is already under review", () => {
    const none = vendor({ bindings: [] });
    expect(ids(sellerTasks(none, [], [], NOW))).toContain("verify");
    expect(ids(sellerTasks(none, [request("pending")], [], NOW))).not.toContain("verify");
  });

  it("reminds a seller to renew before a page expires, and to re-verify after", () => {
    const soon = binding("ada.fashion", { expiresAt: NOW + 10 * DAY });
    const gone = binding("ada.styles", { expiresAt: NOW - DAY });
    const titles = sellerTasks(vendor({ bindings: [soon, gone] }), [], [], NOW).map((t) => t.title);
    expect(titles).toContain("Renew Instagram @ada.fashion");
    expect(titles).toContain("Re-verify Instagram @ada.styles");
  });

  it("doesn't nag about an expired page that was verified again, or one that was revoked", () => {
    const bindings = [
      binding("ada.fashion", { expiresAt: NOW - DAY }),
      binding("ada.fashion"),
      binding("ada.old", { revoked: true }),
    ];
    expect(sellerTasks(vendor({ bindings }), [], [], NOW)).toEqual([]);
  });

  it("asks to verify again after a rejection, until the page is sent again, verified, or the rejection is old", () => {
    const rejected = request("rejected");
    expect(sellerTasks(vendor(), [rejected], [], NOW)[0]).toMatchObject({
      id: "rejected:7",
      title: "TikTok @ada.fashion wasn't approved",
      action: "Verify again",
      platform: "tiktok",
    });
    expect(sellerTasks(vendor(), [rejected, request("pending", { id: 8 })], [], NOW).map((t) => t.id)).toEqual([
      "review:8",
    ]);
    const live = binding("ada.fashion", { platform: "tiktok" });
    expect(sellerTasks(vendor({ bindings: [live] }), [rejected], [], NOW)).toEqual([]);
    expect(sellerTasks(vendor(), [request("rejected", { decidedAt: NOW - 30 * DAY })], [], NOW)).toEqual([]);
  });

  it("asks the seller to answer a frozen payment, then waits on the buyer or a reviewer", () => {
    const frozen = escrow("disputed");
    expect(sellerTasks(vendor(), [], [], NOW, [frozen])).toMatchObject([
      { id: "escrow-reply", tone: "urgent", title: "A buyer froze a payment", action: "Reply", token: "qusdc" },
    ]);
    const answered = sellerTasks(vendor(), [], [], NOW, [{ ...frozen, response: "Refunding you now" }]);
    expect(answered).toMatchObject([{ id: "escrow-frozen", tone: "waiting" }]);
  });

  it("offers to claim a held payment only once its release time has passed", () => {
    expect(sellerTasks(vendor(), [], [], NOW, [escrow("funded")])).toEqual([]);
    const due = escrow("funded", { releaseAfter: NOW - 60 });
    expect(due.claimable).toBe(true);
    expect(sellerTasks(vendor(), [], [], NOW, [due])).toMatchObject([
      { id: "escrow-claim", tone: "todo", title: "Claim QUSDC 25", action: "Claim payment" },
    ]);
    expect(isClaimable({ status: "disputed", releaseAfter: NOW - 60 }, NOW)).toBe(false);
    expect(sellerTasks(vendor(), [], [], NOW, [escrow("claimed", { releaseAfter: NOW - 60 })])).toEqual([]);
  });

  it("flags a QIE ID that moved, missing payout addresses and a first receipt", () => {
    expect(ids(sellerTasks(vendor({ nameCurrent: false }), [], [], NOW))[0]).toBe("moved");
    expect(ids(sellerTasks(vendor({ payouts: [] }), [], [], NOW))).toContain("payouts");
    expect(ids(sellerTasks(vendor({ record: EMPTY_TRACK_RECORD }), [], [], NOW))).toContain("receipt");
  });
});

describe("setupSteps", () => {
  it("tracks first-run progress", () => {
    const done = (steps: ReturnType<typeof setupSteps>) => steps.map((s) => s.done);
    expect(done(setupSteps(null, []))).toEqual([true, false, false, false]);
    expect(setupSteps(vendor({ bindings: [] }), [request("pending")])[2]?.label).toBe("Page under review");
    expect(done(setupSteps(vendor(), []))).toEqual([true, true, true, true]);
  });

  it("counts the pass as shared once the seller shares it, before any delivery", () => {
    const fresh = vendor({ record: EMPTY_TRACK_RECORD });
    expect(setupSteps(fresh, [])[3]?.done).toBe(false);
    expect(setupSteps(fresh, [], true)[3]?.done).toBe(true);
    expect(setupSteps(null, [], true)[3]?.done).toBe(false);
  });
});
