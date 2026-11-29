"use client";

import { normalizeQieName, shortenAddress, trueVendorRegistryAbi } from "@truevendor/core";
import { ArrowUpRight, Check, LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { encodeFunctionData, isAddressEqual, type Address } from "viem";

import { QieLogo } from "@/components/QieLogo";
import { deployment } from "@/lib/config";
import { QIE_WALLET_URL } from "@/lib/sellerTasks";
import { ui } from "@/lib/ui";
import { useReader } from "@/lib/useReader";
import { describeError, useSponsoredWrite } from "@/lib/useSponsoredWrite";

type Lookup =
  | { kind: "idle" }
  | { kind: "checking" }
  | { kind: "yours"; name: string }
  | { kind: "elsewhere"; name: string; resolved: Address }
  | { kind: "missing"; name: string }
  | { kind: "invalid" };

/** Links the seller's QIE ID to TrueVendor, once it resolves to the connected wallet. */
export function RegisterPanel({ address, onRegistered }: { address: Address; onRegistered: () => void }) {
  const { qieId } = useReader();
  const send = useSponsoredWrite();
  const [input, setInput] = useState("");
  const [lookup, setLookup] = useState<Lookup>({ kind: "idle" });
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function check(event: FormEvent) {
    event.preventDefault();
    setError(null);
    const name = normalizeQieName(input.endsWith(".qie") ? input : `${input.trim()}.qie`);
    if (!name || !qieId) return setLookup({ kind: "invalid" });
    setLookup({ kind: "checking" });
    try {
      const resolved = await qieId.resolveAddress(name);
      if (!resolved) setLookup({ kind: "missing", name });
      else if (isAddressEqual(resolved, address)) setLookup({ kind: "yours", name });
      else setLookup({ kind: "elsewhere", name, resolved });
    } catch (e) {
      setLookup({ kind: "idle" });
      setError(describeError(e));
    }
  }

  async function register(name: string) {
    if (!deployment) return;
    setSubmitting(true);
    setError(null);
    try {
      await send(deployment.registry, encodeFunctionData({ abi: trueVendorRegistryAbi, functionName: "register", args: [name] }));
      onRegistered();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div>
      <form onSubmit={check} className="space-y-2">
        <label htmlFor="qie-name" className={ui.label}>
          Your QIE ID
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
          <div className="relative flex-1">
            <QieLogo name="qie-id" size={22} className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2" />
            <input
              id="qie-name"
              value={input}
              onChange={(e) => {
                setInput(e.target.value);
                setLookup({ kind: "idle" });
              }}
              placeholder="adafashion.qie"
              autoCapitalize="none"
              autoComplete="off"
              spellCheck={false}
              className={`${ui.inputMono} pl-12`}
            />
          </div>
          <button type="submit" className={ui.secondary} disabled={!input.trim() || lookup.kind === "checking"}>
            {lookup.kind === "checking" && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            Check name
          </button>
        </div>
        <p className="flex flex-wrap items-center gap-x-1.5 text-sm text-ink-mute">
          No QIE ID yet?
          <a
            href={QIE_WALLET_URL}
            target="_blank"
            rel="noopener noreferrer"
            className={`${ui.link} inline-flex items-center gap-1.5`}
          >
            <QieLogo name="qie-wallet" size={16} />
            Create one in QIE Wallet
            <ArrowUpRight className="size-3.5" aria-hidden />
          </a>
        </p>
      </form>

      <div aria-live="polite" className="space-y-4 [&:not(:empty)]:mt-4">
        {lookup.kind === "invalid" && (
          <p className={ui.error}>QIE IDs use lowercase letters, numbers and hyphens, like adafashion.qie.</p>
        )}
        {lookup.kind === "missing" && (
          <p className={ui.error}>
            <span className="font-mono">{lookup.name}</span> doesn&apos;t exist or has no EVM address set. Create it in
            QIE Wallet, then check again.
          </p>
        )}
        {lookup.kind === "elsewhere" && (
          <p className={ui.error}>
            <span className="font-mono">{lookup.name}</span> points to{" "}
            <span className="font-mono">{shortenAddress(lookup.resolved)}</span>, not this wallet. Connect that wallet,
            or point it to <span className="font-mono">{shortenAddress(address)}</span> in QIE Wallet.
          </p>
        )}
        {lookup.kind === "yours" && (
          <>
            <p className={`${ui.success} flex items-center gap-2`}>
              <Check className="size-4 shrink-0 text-match" aria-hidden />
              <span>
                <span className="font-mono">{lookup.name}</span> points to this wallet.
              </span>
            </p>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
              <button type="button" className={ui.primary} disabled={submitting} onClick={() => register(lookup.name)}>
                {submitting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                Link {lookup.name}
              </button>
              <p className={ui.hint}>Free. You only sign.</p>
            </div>
          </>
        )}
        {error && <p className={ui.error}>{error}</p>}
      </div>
    </div>
  );
}
