"use client";

import { useQuery, useQueryClient } from "@tanstack/react-query";
import { explorerAddressUrl } from "@truevendor/core";
import Link from "next/link";
import { useCallback } from "react";
import type { Address } from "viem";

import { PayoutList } from "@/components/PayoutList";
import { WalletGate } from "@/components/wallet/WalletGate";
import { profilePath, toApiVendor } from "@/lib/api";
import { ui } from "@/lib/ui";
import { useReader } from "@/lib/useReader";

import { ChannelsPanel } from "./ChannelsPanel";
import { DeliveriesPanel } from "./DeliveriesPanel";
import { ReceiptPanel } from "./ReceiptPanel";
import { RegisterPanel } from "./RegisterPanel";

export function SellerDashboard() {
  return (
    <WalletGate
      intro={
        <p className="measure">
          Connect the wallet that owns your QIE ID. You&apos;ll sign a few messages to set up. TrueVendor pays the network
          fees.
        </p>
      }
    >
      {(address) => <Dashboard address={address} />}
    </WalletGate>
  );
}

function Dashboard({ address }: { address: Address }) {
  const { reader } = useReader();
  const queryClient = useQueryClient();

  const vendor = useQuery({
    queryKey: ["vendor", address],
    queryFn: () => reader!.loadVendor(address),
    enabled: reader !== null,
  });
  const requests = useQuery({
    queryKey: ["requests", address],
    queryFn: async () => (await reader!.loadRequests()).filter((r) => r.vendor.toLowerCase() === address.toLowerCase()),
    enabled: reader !== null && Boolean(vendor.data),
  });

  const refresh = useCallback(() => {
    void queryClient.invalidateQueries({ queryKey: ["vendor", address] });
    void queryClient.invalidateQueries({ queryKey: ["requests", address] });
  }, [queryClient, address]);

  if (!reader) return <p className={ui.error}>TrueVendor isn&apos;t deployed on this network yet.</p>;
  if (vendor.isPending) return <p className="text-thread">Loading your seller account…</p>;
  if (vendor.isError) {
    return (
      <div className={`${ui.error} space-y-2`}>
        <p>Couldn&apos;t read QIE Mainnet just now.</p>
        <button type="button" className={ui.link} onClick={() => vendor.refetch()}>
          Try again
        </button>
      </div>
    );
  }
  if (!vendor.data) return <RegisterPanel address={address} onRegistered={refresh} />;

  const profile = vendor.data;
  const origin = typeof window === "undefined" ? "" : window.location.origin;
  const api = toApiVendor(profile, origin);

  return (
    <div className="space-y-12">
      <header className="space-y-3">
        <h2 className="wide text-2xl font-extrabold break-all text-ink-strong sm:text-3xl">{profile.qieName || "Your seller account"}</h2>
        {profile.record.openDisputes > 0 && (
          <p role="status" className={ui.error}>
            {profile.record.openDisputes === 1
              ? "A buyer reported a problem with a delivery."
              : `${profile.record.openDisputes} buyers reported problems with deliveries.`}{" "}
            <a href="#deliveries" className={ui.link}>
              Read and reply
            </a>
          </p>
        )}
        {!profile.nameCurrent && (
          <p className={ui.error}>
            Your QIE ID no longer points to this wallet, so buyers see your pages as unverified. Point it back to{" "}
            <span className="font-mono">{address}</span> or register a QIE ID you own.
          </p>
        )}
        {profile.qieName && (
          <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
            <Link href={profilePath(profile.qieName)} className={ui.link}>
              View your public page
            </Link>
            <a href={explorerAddressUrl(address)} target="_blank" rel="noopener noreferrer" className="text-sm text-thread underline underline-offset-4">
              Wallet on QIE explorer
            </a>
          </div>
        )}
      </header>

      <ChannelsPanel
        address={address}
        qieName={profile.qieName}
        bindings={profile.bindings}
        requests={requests.data ?? []}
        onChanged={refresh}
      />

      <section className="space-y-4" aria-labelledby="payouts">
        <h2 id="payouts" className={ui.sectionTitle}>
          Where buyers can pay you
        </h2>
        <p className="measure">
          These come straight from your QIE ID records. Buyers who check a wallet address against your page get a
          match only for these.
        </p>
        <PayoutList payouts={api.payouts} qieName={profile.qieName} />
      </section>

      <ReceiptPanel vendor={address} qieName={profile.qieName} />

      <DeliveriesPanel address={address} onChanged={refresh} />
    </div>
  );
}
