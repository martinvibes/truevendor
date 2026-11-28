"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate, PLATFORM_INFO, shortenAddress, trueVendorRegistryAbi, type VendorProfile } from "@truevendor/core";
import { useCallback } from "react";
import type { Address } from "viem";
import { usePublicClient } from "wagmi";

import { WalletGate } from "@/components/wallet/WalletGate";
import { deployment } from "@/lib/config";
import { ui } from "@/lib/ui";
import { useReader } from "@/lib/useReader";

import { RequestCard, type Conflict } from "./RequestCard";

export function AttesterConsole() {
  return (
    <WalletGate intro={<p>Connect an attester wallet.</p>}>{(address) => <Gate address={address} />}</WalletGate>
  );
}

function Gate({ address }: { address: Address }) {
  const { reader } = useReader();
  const isAttester = useQuery({
    queryKey: ["is-attester", address],
    queryFn: () => reader!.isAttester(address),
    enabled: reader !== null,
  });

  if (!reader) return <p className={ui.error}>TrueVendor isn&apos;t deployed on this network yet.</p>;
  if (isAttester.isPending) return <p className="text-thread">Checking your wallet…</p>;
  if (isAttester.isError) return <p className={ui.error}>Couldn&apos;t read QIE Mainnet. Reload to try again.</p>;
  if (!isAttester.data) {
    return (
      <p className={ui.error}>
        <span className="font-mono">{shortenAddress(address)}</span> isn&apos;t an attester. The registry owner adds
        attesters on-chain.
      </p>
    );
  }
  return <Queue />;
}

function Queue() {
  const { reader } = useReader();
  const publicClient = usePublicClient();
  const queryClient = useQueryClient();

  const queue = useQuery({
    queryKey: ["attest-queue"],
    enabled: reader !== null && publicClient !== undefined && deployment !== null,
    queryFn: async () => {
      const requests = await reader!.loadRequests();
      const pending = requests.filter((r) => r.status === "pending").reverse();
      const decided = requests.filter((r) => r.status === "approved" || r.status === "rejected").slice(0, 8);

      const vendorAddresses = [...new Set([...pending, ...decided].map((r) => r.vendor))];
      const profiles = await Promise.all(vendorAddresses.map((a) => reader!.loadVendor(a)));
      const vendors = new Map<string, VendorProfile>();
      profiles.forEach((p) => p && vendors.set(p.address.toLowerCase(), p));

      const conflicts = await Promise.all(
        pending.map(async (r): Promise<Conflict> => {
          const [holder, active] = await publicClient!.readContract({
            address: deployment!.registry,
            abi: trueVendorRegistryAbi,
            functionName: "lookup",
            args: [PLATFORM_INFO[r.platform].index, r.subject],
          });
          return active && holder.toLowerCase() !== r.vendor.toLowerCase() ? { holder } : null;
        }),
      );
      return { pending, decided, vendors, conflicts };
    },
  });

  const refresh = useCallback(() => void queryClient.invalidateQueries({ queryKey: ["attest-queue"] }), [queryClient]);

  if (queue.isPending) return <p className="text-thread">Loading requests…</p>;
  if (queue.isError) return <p className={ui.error}>Couldn&apos;t read QIE Mainnet. Reload to try again.</p>;

  const { pending, decided, vendors, conflicts } = queue.data;
  const nameOf = (vendor: Address) => vendors.get(vendor.toLowerCase())?.qieName || shortenAddress(vendor);

  return (
    <div className="space-y-12">
      <section className="space-y-5" aria-labelledby="pending">
        <h2 id="pending" className={ui.sectionTitle}>
          {pending.length === 0 ? "No requests waiting" : `${pending.length} waiting for review`}
        </h2>
        {pending.map((request, i) => (
          <RequestCard
            key={request.id}
            request={request}
            vendor={vendors.get(request.vendor.toLowerCase()) ?? null}
            conflict={conflicts[i] ?? null}
            conflictName={conflicts[i] ? nameOf(conflicts[i].holder) : null}
            onDecided={refresh}
          />
        ))}
      </section>

      {decided.length > 0 && (
        <section className="space-y-3" aria-labelledby="decided">
          <h2 id="decided" className={ui.sectionTitle}>
            Recently decided
          </h2>
          <ul className="divide-y divide-rule border-y border-rule">
            {decided.map((r) => (
              <li key={r.id} className="flex flex-wrap justify-between gap-x-4 gap-y-1 py-3 text-sm">
                <span>
                  <span className="font-semibold text-ink-strong">
                    {PLATFORM_INFO[r.platform].label} {r.platform === "whatsapp" ? r.display : `@${r.display}`}
                  </span>{" "}
                  for {nameOf(r.vendor)}
                </span>
                <span className="text-thread">
                  {r.status === "approved" ? "Approved" : "Rejected"} {formatDate(r.decidedAt)} by{" "}
                  <span className="font-mono">{shortenAddress(r.decidedBy)}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
}
