"use client";

import { normalizeQieName, shortenAddress, trueVendorRegistryAbi } from "@truevendor/core";
import { Check, LoaderCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import { encodeFunctionData, isAddressEqual, type Address } from "viem";

import { deployment } from "@/lib/config";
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
    <section className="space-y-5" aria-labelledby="register">
      <h2 id="register" className={ui.sectionTitle}>
        Register your QIE ID
      </h2>
      <p className="measure">
        Your QIE ID is your seller name on TrueVendor. Buyers see it on every check, and your payout addresses come
        straight from its records. It must point to the wallet you connected.
      </p>
      <form onSubmit={check} className="space-y-3">
        <label htmlFor="qie-name" className={ui.label}>
          QIE ID
        </label>
        <div className="flex flex-col gap-3 sm:flex-row">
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
            className={ui.input}
          />
          <button type="submit" className={ui.secondary} disabled={!input.trim() || lookup.kind === "checking"}>
            {lookup.kind === "checking" && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            Check name
          </button>
        </div>
      </form>

      <div aria-live="polite">
        {lookup.kind === "invalid" && <p className={ui.error}>QIE IDs use lowercase letters, numbers and hyphens, like adafashion.qie.</p>}
        {lookup.kind === "missing" && (
          <p className={ui.error}>
            {lookup.name} doesn&apos;t exist or has no EVM address set. Create it in the QIE Wallet app, then try again.
          </p>
        )}
        {lookup.kind === "elsewhere" && (
          <p className={ui.error}>
            {lookup.name} points to {shortenAddress(lookup.resolved)}, not this wallet. Connect that wallet, or set
            your QIE ID&apos;s EVM address to {shortenAddress(address)} in the QIE app.
          </p>
        )}
        {lookup.kind === "yours" && (
          <div className="space-y-4">
            <p className={ui.success}>
              <Check className="mr-1.5 inline size-4 text-positive" aria-hidden />
              {lookup.name} points to this wallet.
            </p>
            <button type="button" className={ui.primary} disabled={submitting} onClick={() => register(lookup.name)}>
              {submitting && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              Register {lookup.name}
            </button>
            <p className={ui.hint}>Free: TrueVendor pays the network fee. Your wallet only asks you to sign.</p>
          </div>
        )}
        {error && <p className={ui.error}>{error}</p>}
      </div>
    </section>
  );
}
