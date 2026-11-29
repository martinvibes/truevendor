"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { formatDate, PLATFORM_INFO, shortenAddress, trueVendorRegistryAbi, type VendorProfile } from "@truevendor/core";
import { CheckCheck } from "lucide-react";
import { useCallback } from "react";
import type { Address } from "viem";
import { usePublicClient } from "wagmi";

import { BrandIcon } from "@/components/BrandIcon";
import { WalletGate } from "@/components/wallet/WalletGate";
import { deployment } from "@/lib/config";
import { ui } from "@/lib/ui";
import { useReader } from "@/lib/useReader";

import { EscrowDisputes } from "./EscrowDisputes";
import { RequestCard, type Conflict } from "./RequestCard";

export function AttesterConsole() {
  return (
    <WalletGate intro={<p className="text-ink-soft">Connect an attester wallet.</p>}>
      {(address) => <Gate address={address} />}
    </WalletGate>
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
  if (isAttester.isPending) return <QueueSkeleton />;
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

function QueueSkeleton() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading requests">
      <span className="skeleton block h-6 w-48" />
      <span className="skeleton block h-56 w-full rounded-panel" />
      <span className="skeleton block h-40 w-full rounded-panel" />
    </div>
  );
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

  if (queue.isPending) return <QueueSkeleton />;
  if (queue.isError) return <p className={ui.error}>Couldn&apos;t read QIE Mainnet. Reload to try again.</p>;

  const { pending, decided, vendors, conflicts } = queue.data;
  const nameOf = (vendor: Address) => vendors.get(vendor.toLowerCase())?.qieName || shortenAddress(vendor);

  return (
    <div className="space-y-12">
      <section className="space-y-4" aria-labelledby="pending">
        <div className="flex items-center gap-3">
          <h2 id="pending" className="display text-xl">
            Waiting for review
          </h2>
          {pending.length > 0 && <span className="chip chip-wait num">{pending.length}</span>}
        </div>
        {pending.length === 0 ? (
          <div className="panel flex items-center gap-3 px-5 py-6 text-ink-soft">
            <CheckCheck className="size-5 text-tick" aria-hidden />
            Nothing waiting. New requests show here.
          </div>
        ) : (
          pending.map((request, i) => (
            <RequestCard
              key={request.id}
              request={request}
              vendor={vendors.get(request.vendor.toLowerCase()) ?? null}
              conflict={conflicts[i] ?? null}
              conflictName={conflicts[i] ? nameOf(conflicts[i].holder) : null}
              onDecided={refresh}
            />
          ))
        )}
      </section>

      <EscrowDisputes />

      {decided.length > 0 && (
        <section className="space-y-4" aria-labelledby="decided">
          <h2 id="decided" className="display text-xl">
            Recently decided
          </h2>
          <div className="panel overflow-hidden px-1 sm:px-2">
            <table className="table">
              <thead>
                <tr>
                  <th scope="col">Page</th>
                  <th scope="col" className="hidden sm:table-cell">
                    Seller
                  </th>
                  <th scope="col">Decision</th>
                  <th scope="col" className="hidden md:table-cell">
                    By
                  </th>
                </tr>
              </thead>
              <tbody>
                {decided.map((r) => (
                  <tr key={r.id}>
                    <td>
                      <span className="flex min-w-0 items-center gap-2.5">
                        <BrandIcon name={r.platform} size={18} label />
                        <span className="min-w-0">
                          <span className="block font-mono break-words text-ink">
                            {r.platform === "whatsapp" ? r.display : `@${r.display}`}
                          </span>
                          <span className="block text-[0.8rem] break-all text-ink-mute sm:hidden">{nameOf(r.vendor)}</span>
                        </span>
                      </span>
                    </td>
                    <td className="hidden break-all text-ink-soft sm:table-cell">{nameOf(r.vendor)}</td>
                    <td>
                      <span className={r.status === "approved" ? "chip chip-ok" : "chip chip-bad"}>
                        {r.status === "approved" ? "Approved" : "Rejected"}
                      </span>
                      <span className="num mt-1 block text-[0.78rem] text-ink-mute">{formatDate(r.decidedAt)}</span>
                    </td>
                    <td className="hidden font-mono text-[0.8rem] text-ink-soft md:table-cell">{shortenAddress(r.decidedBy)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
}
