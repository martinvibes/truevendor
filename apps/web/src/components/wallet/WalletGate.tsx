"use client";

import { qieMainnet, shortenAddress } from "@truevendor/core";
import { LoaderCircle, Wallet } from "lucide-react";
import { useEffect, useState, type ReactNode } from "react";
import { useAccount, useConnect, useDisconnect, useSwitchChain, type Connector } from "wagmi";

import { ui } from "@/lib/ui";

const QIE_WALLET_RDNS = "me.qiewallet";

/** EIP-6963 wallets by name, QIE Wallet first; the generic injected fallback only if alone. */
function usableConnectors(connectors: readonly Connector[]): Connector[] {
  const announced = connectors.filter((c) => c.id !== "injected");
  const list = announced.length > 0 ? announced : connectors.filter((c) => c.id === "injected");
  return [...list].sort((a, b) => Number(b.id === QIE_WALLET_RDNS) - Number(a.id === QIE_WALLET_RDNS));
}

/**
 * Renders `children` with a connected address on QIE Mainnet, or walks the user there:
 * connect, then switch network.
 */
export function WalletGate({ intro, children }: { intro: ReactNode; children: (address: `0x${string}`) => ReactNode }) {
  const [mounted, setMounted] = useState(false);
  const { address, chainId, status } = useAccount();
  const { connectors, connect, isPending, error } = useConnect();
  const { switchChain, isPending: switching } = useSwitchChain();
  const { disconnect } = useDisconnect();

  useEffect(() => setMounted(true), []);
  if (!mounted || status === "reconnecting") {
    return <LoaderCircle className="size-6 animate-spin text-thread" aria-label="Loading wallet" />;
  }

  if (!address) {
    const options = usableConnectors(connectors);
    return (
      <div className="space-y-5">
        {intro}
        {options.length === 0 ? (
          <p className={ui.error}>
            No wallet found. Install QIE Wallet, or on a phone open this page inside your wallet app&apos;s browser.
          </p>
        ) : (
          <div className="flex flex-wrap gap-3">
            {options.map((connector) => (
              <button
                key={connector.uid}
                type="button"
                disabled={isPending}
                onClick={() => connect({ connector, chainId: qieMainnet.id })}
                className={ui.primary}
              >
                {connector.icon ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={connector.icon} alt="" className="size-5 rounded" />
                ) : (
                  <Wallet className="size-5" aria-hidden />
                )}
                Connect {connector.id === "injected" ? "wallet" : connector.name}
              </button>
            ))}
          </div>
        )}
        {error && <p className={ui.error}>{error.message.split("\n")[0]}</p>}
      </div>
    );
  }

  return (
    <div className="space-y-10">
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-rule pb-4 text-sm">
        <span className="text-thread">
          Connected as <span className="font-mono text-ink-strong">{shortenAddress(address)}</span>
        </span>
        <button type="button" onClick={() => disconnect()} className="text-thread underline underline-offset-4 hover:text-ink">
          Disconnect
        </button>
      </div>
      {chainId !== qieMainnet.id ? (
        <div className="space-y-4">
          <p>Your wallet is on another network. TrueVendor runs on QIE Mainnet.</p>
          <button type="button" className={ui.primary} disabled={switching} onClick={() => switchChain({ chainId: qieMainnet.id })}>
            Switch to QIE Mainnet
          </button>
        </div>
      ) : (
        children(address)
      )}
    </div>
  );
}
