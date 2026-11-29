"use client";

import { useState, type ReactNode } from "react";
import type { Address } from "viem";

import { WalletGate } from "@/components/wallet/WalletGate";
import { ui } from "@/lib/ui";

import { readSetupFlag, writeSetupFlag, type SetupFlag } from "./localStore";
import { Onboarding } from "./Onboarding";
import { SellerProvider, useSellerQueries } from "./SellerContext";
import { SellerLanding } from "./SellerLanding";
import { SellerShell } from "./SellerShell";

/**
 * Everything under /sell: the landing until a wallet connects, first-run setup until the seller
 * is ready, then the app shell around the route's screen.
 */
export function SellerApp({ children }: { children: ReactNode }) {
  return (
    <div className="wrap py-8 sm:py-10">
      <WalletGate landing={<SellerLanding />} loading={<Loading />} showAccount={false}>
        {(address) => (
          <SellerGate key={address} address={address}>
            {children}
          </SellerGate>
        )}
      </WalletGate>
    </div>
  );
}

function SellerGate({ address, children }: { address: Address; children: ReactNode }) {
  const { reader, vendor, requests, data, refresh } = useSellerQueries(address);
  // The gate renders only after mount, so reading storage here can't break hydration.
  const [flag, setFlag] = useState<SetupFlag | null>(() => readSetupFlag(address));

  if (!reader) return <p className={ui.error}>TrueVendor isn&apos;t deployed on this network yet.</p>;
  if (vendor.isPending || (vendor.data && requests.isPending)) return <Loading />;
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

  const finish = (next: SetupFlag) => {
    writeSetupFlag(address, next);
    setFlag(next);
  };

  // A seller with no co-signed delivery who hasn't finished or skipped setup is still on first run.
  if (!data || (!flag && data.profile.record.trades === 0)) {
    return (
      <Onboarding
        address={address}
        profile={data?.profile ?? null}
        requests={data?.requests ?? []}
        onChanged={refresh}
        onFinish={finish}
      />
    );
  }

  return (
    <SellerProvider value={data}>
      <SellerShell>{children}</SellerShell>
    </SellerProvider>
  );
}

function Loading() {
  return (
    <div className="space-y-4" aria-busy="true" aria-label="Loading your seller account">
      <div className="flex items-center gap-4">
        <div className="skeleton size-14 rounded-full" />
        <div className="space-y-2">
          <div className="skeleton h-6 w-44" />
          <div className="skeleton h-4 w-32" />
        </div>
      </div>
      <div className="skeleton h-28 rounded-panel" />
      <div className="grid grid-cols-3 gap-3">
        <div className="skeleton h-20 rounded-panel" />
        <div className="skeleton h-20 rounded-panel" />
        <div className="skeleton h-20 rounded-panel" />
      </div>
    </div>
  );
}
