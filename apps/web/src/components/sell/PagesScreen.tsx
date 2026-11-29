"use client";

import {
  formatDate,
  PLATFORM_INFO,
  trueVendorRegistryAbi,
  type BindingRequestView,
  type BindingView,
  type Platform,
} from "@truevendor/core";
import { LoaderCircle } from "lucide-react";
import { useRef, useState } from "react";
import { encodeFunctionData, type Hex } from "viem";

import { CopyButton } from "@/components/CopyButton";
import { deployment } from "@/lib/config";
import { openRejections, renewsSoon } from "@/lib/sellerTasks";
import { ui } from "@/lib/ui";
import { describeError, useSponsoredWrite } from "@/lib/useSponsoredWrite";

import { AddChannelForm } from "./AddChannelForm";
import { bioCodeFor, handleText, PageHandle, ScreenHeader } from "./PageHandle";
import { useSeller } from "./SellerContext";

type Prefill = { platform: Platform; handle: string; nonce: number };

/** Verified pages with their renewal state, requests under review, and the bio-code flow. */
export function PagesScreen() {
  const { address, profile, requests, refresh } = useSeller();
  const send = useSponsoredWrite();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [confirming, setConfirming] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [prefill, setPrefill] = useState<Prefill | null>(null);
  const formRef = useRef<HTMLElement>(null);
  const now = Math.floor(Date.now() / 1000);

  async function act(key: string, data: Hex) {
    if (!deployment) return;
    setBusyKey(key);
    setError(null);
    try {
      await send(deployment.registry, data);
      setConfirming(null);
      refresh();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusyKey(null);
    }
  }

  function renew(page: { platform: Platform; display: string }) {
    setPrefill({ platform: page.platform, handle: page.display, nonce: Date.now() });
    formRef.current?.scrollIntoView({ behavior: "smooth", block: "start" });
  }

  const pending = requests.filter((r) => r.status === "pending");
  const rejected = openRejections(profile, requests, now);
  // Live pages first, then expired ones, then removed ones.
  const bindings = [...profile.bindings].sort((a, b) => rank(a) - rank(b) || b.boundAt - a.boundAt);
  const verifiedCount = profile.bindings.filter((b) => b.active).length;

  return (
    <div className="space-y-8">
      <ScreenHeader title="Pages">
        {verifiedCount > 0 && <span className="chip chip-ok num">{verifiedCount} verified</span>}
      </ScreenHeader>

      {bindings.length === 0 && pending.length === 0 ? (
        <p className="text-ink-soft">No pages yet. Verify the first one below.</p>
      ) : (
        <ul className="panel divide-y divide-line">
          {bindings.map((b) => (
            <BindingRow
              key={b.key}
              binding={b}
              now={now}
              busy={busyKey !== null}
              removing={busyKey === b.key}
              confirming={confirming === b.key}
              onAskRemove={() => setConfirming(b.key)}
              onCancelRemove={() => setConfirming(null)}
              onRemove={() => act(b.key, revokeData(b.key))}
              onRenew={() => renew(b)}
            />
          ))}
          {pending.map((r) => (
            <RequestRow
              key={`request-${r.id}`}
              request={r}
              code={bioCodeFor(address, r.platform, r.subject)}
              busy={busyKey !== null}
              cancelling={busyKey === `request-${r.id}`}
              onCancel={() => act(`request-${r.id}`, cancelData(r.id))}
            />
          ))}
        </ul>
      )}

      {rejected.length > 0 && (
        <div className="space-y-2">
          {rejected.map((r) => (
            <div key={r.id} className={`${ui.error} flex flex-wrap items-center gap-x-4 gap-y-2.5`}>
              <p className="min-w-0 flex-1 basis-60 text-sm">
                <span className="font-mono">{handleText(r.platform, r.display)}</span> on {PLATFORM_INFO[r.platform].label}{" "}
                wasn&apos;t approved. Check the code is in your bio, then send it again.
              </p>
              <button type="button" className={ui.secondarySm} onClick={() => renew(r)}>
                Verify again
              </button>
            </div>
          ))}
        </div>
      )}

      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}

      <section ref={formRef} id="verify" className="scroll-mt-24 space-y-4" aria-labelledby="verify-title">
        <h2 id="verify-title" className="display text-lg">
          Verify a page
        </h2>
        <div className="panel p-4 sm:p-6">
          <AddChannelForm
            key={prefill?.nonce ?? 0}
            vendor={address}
            qieName={profile.qieName}
            bindings={profile.bindings}
            pending={pending}
            initial={prefill ?? undefined}
            onSubmitted={refresh}
          />
        </div>
      </section>
    </div>
  );
}

const revokeData = (key: Hex) =>
  encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "revokeBinding", args: [key, "Removed by seller"] });
const cancelData = (id: number) =>
  encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "cancelRequest", args: [BigInt(id)] });

const ROW_GRID =
  "grid grid-cols-[minmax(0,1fr)_auto] items-center gap-x-3 gap-y-1.5 sm:grid-cols-[minmax(0,1fr)_auto_auto] sm:gap-x-4";

function rank(b: BindingView): number {
  return b.active ? 0 : b.revoked ? 2 : 1;
}

function BindingRow({
  binding: b,
  now,
  busy,
  removing,
  confirming,
  onAskRemove,
  onCancelRemove,
  onRemove,
  onRenew,
}: {
  binding: BindingView;
  now: number;
  busy: boolean;
  removing: boolean;
  confirming: boolean;
  onAskRemove: () => void;
  onCancelRemove: () => void;
  onRemove: () => void;
  onRenew: () => void;
}) {
  const soon = renewsSoon(b, now);
  const status = b.active
    ? soon
      ? { chip: "chip-wait", label: "Renew soon" }
      : { chip: "chip-ok", label: "Verified" }
    : b.revoked
      ? { chip: "", label: "Removed" }
      : { chip: "chip-bad", label: "Expired" };

  const actions = !b.revoked && !confirming;

  // Phones: handle and status on top, the date and buttons under them. Wider: one row.
  return (
    <li className="px-4 py-3.5 sm:px-5">
      <div className={ROW_GRID}>
        <PageHandle
          platform={b.platform}
          display={b.display}
          size={20}
          className={`text-[0.98rem] font-medium ${b.revoked ? "text-ink-mute line-through" : ""}`}
        />
        <span className={`chip ${status.chip} justify-self-end sm:row-span-2`}>{status.label}</span>
        <p className={`col-start-1 row-start-2 text-sm text-ink-mute ${actions ? "" : "col-span-2 sm:col-span-1"}`}>
          {b.active
            ? `Verified until ${formatDate(b.expiresAt)}`
            : b.revoked
              ? `Removed. It was verified until ${formatDate(b.expiresAt)}`
              : `Expired on ${formatDate(b.expiresAt)}`}
        </p>
        {actions && (
          <div className="col-start-2 row-start-2 flex gap-2 justify-self-end sm:col-start-3 sm:row-span-2 sm:row-start-1">
            {(soon || !b.active) && (
              <button type="button" className={ui.secondarySm} disabled={busy} onClick={onRenew}>
                {b.active ? "Renew" : "Verify again"}
              </button>
            )}
            {b.active && (
              <button type="button" className={`${ui.secondarySm} text-ink-soft`} disabled={busy} onClick={onAskRemove}>
                Remove
              </button>
            )}
          </div>
        )}
      </div>
      {confirming && (
        <div
          role="group"
          aria-label="Confirm removal"
          className="mt-3 flex flex-wrap items-center gap-3 rounded-[12px] border border-line bg-surface-2 px-4 py-3"
        >
          <p className="min-w-0 flex-1 text-sm font-medium">Buyers will see this page as unverified.</p>
          <div className="flex gap-2">
            <button type="button" className={`${ui.danger} btn-sm`} disabled={busy} onClick={onRemove}>
              {removing && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              {removing ? "Removing" : "Remove page"}
            </button>
            <button type="button" className={ui.secondarySm} disabled={removing} onClick={onCancelRemove}>
              Keep
            </button>
          </div>
        </div>
      )}
    </li>
  );
}

function RequestRow({
  request: r,
  code,
  busy,
  cancelling,
  onCancel,
}: {
  request: BindingRequestView;
  code: string;
  busy: boolean;
  cancelling: boolean;
  onCancel: () => void;
}) {
  return (
    <li className="px-4 py-3.5 sm:px-5">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <div className="min-w-0 flex-1">
          <PageHandle platform={r.platform} display={r.display} size={20} className="text-[0.98rem] font-medium" />
          <p className="mt-1 flex flex-wrap items-center gap-x-2 text-sm text-ink-mute">
            {r.platform === "whatsapp" ? "Code sent:" : "Keep in your bio:"}
            <span className="font-mono font-semibold tracking-wider text-ink">{code}</span>
          </p>
        </div>
        <span className="chip chip-wait">Under review</span>
        <div className="flex gap-2">
          {code && <CopyButton value={code} label="Copy code" />}
          <button type="button" className={`${ui.secondarySm} text-ink-soft`} disabled={busy} onClick={onCancel}>
            {cancelling && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            {cancelling ? "Cancelling" : "Cancel"}
          </button>
        </div>
      </div>
    </li>
  );
}
