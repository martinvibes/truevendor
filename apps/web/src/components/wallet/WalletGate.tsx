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

function ConnectorIcon({ connector }: { connector: Connector }) {
  return connector.icon ? (
    // eslint-disable-next-line @next/next/no-img-element
    <img src={connector.icon} alt="" className="size-5 rounded" />
  ) : (
    <Wallet className="size-5" aria-hidden />
  );
}

/**
 * The connect buttons: the preferred wallet as the one primary button, any others as quiet
 * alternatives, and the wallet's own error if connecting fails.
 */
export function ConnectButtons({ block = false }: { block?: boolean }) {
  const { connectors, connect, isPending, error } = useConnect();
  const options = usableConnectors(connectors);
  const [first, ...others] = options;

  if (!first) {
    return (
      <p className={ui.error}>
        No wallet found. Install QIE Wallet, or on a phone open this page inside your wallet app&apos;s browser.
      </p>
    );
  }
  return (
    <div className="space-y-3">
      <button
        type="button"
        disabled={isPending}
        onClick={() => connect({ connector: first, chainId: qieMainnet.id })}
        className={`${ui.primary} ${block ? "btn-block" : ""}`}
      >
        {isPending ? <LoaderCircle className="size-5 animate-spin" aria-hidden /> : <ConnectorIcon connector={first} />}
        Connect wallet
      </button>
      {others.length > 0 && (
        <div className="flex flex-wrap items-center gap-2 text-sm text-ink-mute">
          <span>Or use</span>
          {others.map((connector) => (
            <button
              key={connector.uid}
              type="button"
              disabled={isPending}
              onClick={() => connect({ connector, chainId: qieMainnet.id })}
              className={ui.secondarySm}
            >
              <ConnectorIcon connector={connector} />
              {connector.name}
            </button>
          ))}
        </div>
      )}
      {error && (
        <p className={ui.error} role="alert">
          {error.message.split("\n")[0]}
        </p>
      )}
    </div>
  );
}

/**
 * Renders `children` with a connected address on QIE Mainnet, or walks the user there:
 * connect, then switch network. `landing` replaces the default connect screen, and
 * `showAccount={false}` hides the "Connected as" bar for screens that show the account themselves.
 */
export function WalletGate({
  intro,
  landing,
  loading,
  showAccount = true,
  children,
}: {
  intro?: ReactNode;
  landing?: ReactNode;
  loading?: ReactNode;
  showAccount?: boolean;
  children: (address: `0x${string}`) => ReactNode;
}) {
  const [mounted, setMounted] = useState(false);
  const { address, chainId, status } = useAccount();
  const { switchChain, isPending: switching } = useSwitchChain();
  const { disconnect } = useDisconnect();

  useEffect(() => setMounted(true), []);
  if (!mounted || status === "reconnecting") {
    return loading ?? <LoaderCircle className="size-6 animate-spin text-ink-mute" aria-label="Loading wallet" />;
  }

  if (!address) {
    return (
      landing ?? (
        <div className="space-y-5">
          {intro}
          <ConnectButtons />
        </div>
      )
    );
  }

  const wrongNetwork = chainId !== qieMainnet.id;
  return (
    <div className="space-y-10">
      {(showAccount || wrongNetwork) && (
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-line pb-4 text-sm">
          <span className="text-ink-soft">
            Connected as <span className="font-mono text-ink">{shortenAddress(address)}</span>
          </span>
          <button
            type="button"
            onClick={() => disconnect()}
            className="text-ink-soft underline decoration-line-strong underline-offset-4 hover:text-ink"
          >
            Disconnect
          </button>
        </div>
      )}
      {wrongNetwork ? (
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
