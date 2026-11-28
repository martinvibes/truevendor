"use client";

import {
  bioCode,
  formatDate,
  PLATFORM_INFO,
  trueVendorRegistryAbi,
  type BindingRequestView,
  type BindingView,
} from "@truevendor/core";
import { useState } from "react";
import { encodeFunctionData, type Address, type Hex } from "viem";

import { deployment } from "@/lib/config";
import { ui } from "@/lib/ui";
import { describeError, useSponsoredWrite } from "@/lib/useSponsoredWrite";

import { AddChannelForm } from "./AddChannelForm";

const label = (platform: BindingView["platform"], display: string) =>
  `${PLATFORM_INFO[platform].label} ${platform === "whatsapp" ? display : `@${display}`}`;

export function ChannelsPanel({
  address,
  qieName,
  bindings,
  requests,
  onChanged,
}: {
  address: Address;
  qieName: string;
  bindings: BindingView[];
  requests: BindingRequestView[];
  onChanged: () => void;
}) {
  const send = useSponsoredWrite();
  const [busyKey, setBusyKey] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  async function act(key: string, data: Hex) {
    if (!deployment) return;
    setBusyKey(key);
    setError(null);
    try {
      await send(deployment.registry, data);
      onChanged();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusyKey(null);
    }
  }

  const pending = requests.filter((r) => r.status === "pending");
  const rejected = requests.filter((r) => r.status === "rejected").slice(0, 3);

  return (
    <section className="space-y-5" aria-labelledby="channels">
      <h2 id="channels" className={ui.sectionTitle}>
        Your verified pages
      </h2>

      {bindings.length === 0 && pending.length === 0 && (
        <p className="measure">
          Verify the pages buyers find you on. Once verified, anyone who checks them sees your QIE ID and your real
          payout addresses, and copycat pages get flagged.
        </p>
      )}

      {(bindings.length > 0 || pending.length > 0) && (
        <ul className="divide-y divide-rule border-y border-rule">
          {bindings.map((b) => (
            <li key={b.key} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <div>
                <p className={`font-semibold ${b.active ? "text-ink-strong" : "text-thread line-through"}`}>
                  {label(b.platform, b.display)}
                </p>
                <p className={ui.hint}>
                  {b.active ? `Verified until ${formatDate(b.expiresAt)}` : b.revoked ? "Removed" : `Expired ${formatDate(b.expiresAt)}. Verify it again.`}
                </p>
              </div>
              {b.active && (
                <button
                  type="button"
                  className="text-sm text-thread underline underline-offset-4 hover:text-danger"
                  disabled={busyKey !== null}
                  onClick={() => {
                    if (window.confirm(`Remove ${label(b.platform, b.display)}? Buyers will see it as unverified.`)) {
                      void act(b.key, encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "revokeBinding", args: [b.key, "Removed by seller"] }));
                    }
                  }}
                >
                  {busyKey === b.key ? "Removing…" : "Remove"}
                </button>
              )}
            </li>
          ))}
          {pending.map((r) => (
            <li key={`request-${r.id}`} className="flex flex-wrap items-center justify-between gap-3 py-3.5">
              <div>
                <p className="font-semibold text-ink-strong">{label(r.platform, r.display)}</p>
                <p className={ui.hint}>
                  Waiting for review. Keep{" "}
                  <span className="font-mono text-ink-strong">
                    {deployment && bioCode({ chainId: deployment.chainId, registry: deployment.registry, vendor: address, platform: r.platform, subject: r.subject })}
                  </span>{" "}
                  {r.platform === "whatsapp" ? "in your message to TrueVendor Verify." : "in your bio."}
                </p>
              </div>
              <button
                type="button"
                className="text-sm text-thread underline underline-offset-4 hover:text-danger"
                disabled={busyKey !== null}
                onClick={() => act(`request-${r.id}`, encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "cancelRequest", args: [BigInt(r.id)] }))}
              >
                {busyKey === `request-${r.id}` ? "Cancelling…" : "Cancel"}
              </button>
            </li>
          ))}
        </ul>
      )}

      {rejected.length > 0 && (
        <div className="space-y-1 text-sm text-thread">
          {rejected.map((r) => (
            <p key={r.id}>
              {label(r.platform, r.display)} wasn&apos;t approved. Check the code is in your bio and submit it again.
            </p>
          ))}
        </div>
      )}

      {error && <p className={ui.error}>{error}</p>}

      <AddChannelForm vendor={address} qieName={qieName} bindings={bindings} pending={pending} onSubmitted={onChanged} />
    </section>
  );
}
