"use client";

import {
  bioCode,
  containsBioCode,
  formatDate,
  PLATFORM_INFO,
  trueVendorRegistryAbi,
  type BindingRequestView,
  type VendorProfile,
} from "@truevendor/core";
import { Check, ExternalLink, LoaderCircle, X } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { zeroAddress, type Address, type Hex } from "viem";
import { usePublicClient, useWriteContract } from "wagmi";

import { BrandIcon } from "@/components/BrandIcon";
import { CopyButton } from "@/components/CopyButton";
import { profilePath, type ApiError } from "@/lib/api";
import { BINDING_TTL_DAYS, deployment } from "@/lib/config";
import { ui } from "@/lib/ui";
import { ActionError, describeError } from "@/lib/useSponsoredWrite";

/** Another vendor actively holds this channel; approval would revert until it's revoked. */
export type Conflict = { holder: Address } | null;

const DEFAULT_REJECTION = "Verification code not found";

export function RequestCard({
  request,
  vendor,
  conflict,
  conflictName,
  onDecided,
}: {
  request: BindingRequestView;
  vendor: VendorProfile | null;
  conflict: Conflict;
  conflictName: string | null;
  onDecided: () => void;
}) {
  const info = PLATFORM_INFO[request.platform];
  const isPhone = request.platform === "whatsapp";
  const code = deployment
    ? bioCode({
        chainId: deployment.chainId,
        registry: deployment.registry,
        vendor: request.vendor,
        platform: request.platform,
        subject: request.subject,
      })
    : null;
  const decide = useDecision(onDecided);
  const [reason, setReason] = useState(DEFAULT_REJECTION);

  return (
    <article className="panel overflow-hidden" aria-labelledby={`request-${request.id}`}>
      <header className="flex items-center gap-3.5 px-4 py-4 sm:px-5">
        <span className="grid size-11 shrink-0 place-items-center rounded-[12px] border border-line bg-surface-2">
          <BrandIcon name={request.platform} size={22} />
        </span>
        <div className="min-w-0 flex-1">
          <h3 id={`request-${request.id}`} className="flex flex-wrap items-baseline gap-x-2 font-sans text-base tracking-normal">
            <span className="text-sm font-medium text-ink-soft">{info.label}</span>
            <span className="font-mono font-semibold break-all text-ink">{isPhone ? request.display : `@${request.display}`}</span>
          </h3>
          <p className="num mt-0.5 text-sm text-ink-soft">
            #{request.id} · {formatDate(request.createdAt)} · from{" "}
            {vendor?.qieName ? (
              <Link href={profilePath(vendor.qieName)} className="font-semibold text-ink underline decoration-line-strong underline-offset-4">
                {vendor.qieName}
              </Link>
            ) : (
              <span className="font-mono break-all">{request.vendor}</span>
            )}
          </p>
        </div>
        <span className="chip chip-wait hidden sm:inline-flex">Waiting</span>
      </header>

      {((vendor && !vendor.nameCurrent) || conflict) && (
        <div className="space-y-2 px-4 pb-4 sm:px-5">
          {vendor && !vendor.nameCurrent && (
            <p className={`${ui.error} text-sm`}>This seller&apos;s QIE ID no longer points to their wallet. Reject until they fix it.</p>
          )}
          {conflict && (
            <p className={`${ui.error} text-sm`}>
              This page is verified for {conflictName}. Approval fails until that binding is removed.
            </p>
          )}
        </div>
      )}

      <div className="grid gap-5 border-t border-line px-4 py-5 sm:px-5 md:grid-cols-[minmax(0,0.8fr)_minmax(0,1.2fr)] md:gap-8">
        <div>
          <p className="label">Expected code</p>
          <div className="mt-2 flex items-center gap-3">
            <code className="diff-val rounded-[10px] border border-line bg-surface-2 px-3 py-1.5 text-xl tracking-wider text-ink">
              {code}
            </code>
            {code && <CopyButton value={code} />}
          </div>
        </div>
        {code && (isPhone ? <PhoneCheck subject={request.subject} code={code} /> : <BioCheck request={request} code={code} />)}
      </div>

      <footer className="flex flex-col gap-4 border-t border-line bg-surface-2 px-4 py-4 sm:px-5 lg:flex-row lg:items-end">
        <button
          type="button"
          className={ui.primary}
          disabled={decide.busy || conflict !== null}
          onClick={() => decide.approve(request.id)}
        >
          {decide.busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Approve for {BINDING_TTL_DAYS} days
        </button>
        <div className="flex min-w-0 flex-1 items-end gap-2 lg:ml-auto lg:max-w-md">
          <div className="min-w-0 flex-1">
            <label htmlFor={`reason-${request.id}`} className="label block">
              Reason, shown to the seller
            </label>
            <input
              id={`reason-${request.id}`}
              value={reason}
              maxLength={280}
              onChange={(e) => setReason(e.target.value)}
              className={`${ui.input} mt-1 py-2.5`}
            />
          </div>
          <button
            type="button"
            className={ui.danger}
            disabled={decide.busy || !reason.trim()}
            onClick={() => decide.reject(request.id, reason.trim())}
          >
            Reject
          </button>
        </div>
      </footer>
      {decide.error && <p className={`${ui.error} mx-4 mb-4 sm:mx-5`}>{decide.error}</p>}
    </article>
  );
}

function BioCheck({ request, code }: { request: BindingRequestView; code: string }) {
  const info = PLATFORM_INFO[request.platform];
  const [bio, setBio] = useState("");
  const found = bio.trim() ? containsBioCode(bio, code) : null;

  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <label htmlFor={`bio-${request.id}`} className="label">
          Paste their bio to check it
        </label>
        {info.profileUrl && (
          <a
            href={info.profileUrl(request.display)}
            target="_blank"
            rel="noopener noreferrer"
            className="inline-flex items-center gap-1.5 text-sm font-semibold text-ink underline decoration-line-strong underline-offset-4"
          >
            <BrandIcon name={request.platform} size={14} />
            Open @{request.display}
            <ExternalLink className="size-3.5" aria-hidden />
          </a>
        )}
      </div>
      <textarea
        id={`bio-${request.id}`}
        value={bio}
        onChange={(e) => setBio(e.target.value)}
        rows={2}
        className={ui.input}
      />
      <div aria-live="polite">
        {found !== null && (
          <p className={found ? "chip chip-ok" : "chip chip-bad"}>
            {found ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
            {found ? `Found ${code}` : `${code} isn't in this text`}
          </p>
        )}
      </div>
    </div>
  );
}

function PhoneCheck({ subject, code }: { subject: Hex; code: string }) {
  const [phone, setPhone] = useState("");
  const [result, setResult] = useState<string | null>(null);
  const [matches, setMatches] = useState<boolean | null>(null);

  async function check() {
    setResult(null);
    setMatches(null);
    try {
      const response = await fetch("/api/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone }),
      });
      const body = (await response.json()) as { subject: Hex } | ApiError;
      if ("error" in body) return setResult(body.error.message);
      setMatches(body.subject === subject);
    } catch {
      setResult("Couldn't reach TrueVendor. Try again.");
    }
  }

  return (
    <div className="space-y-2.5">
      <p className="label">
        Number that sent <span className="font-mono text-ink">{code}</span> to TrueVendor Verify
      </p>
      <div className="flex gap-2">
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          aria-label="Number that sent the code"
          placeholder="+234 803 123 4567"
          inputMode="tel"
          className={`${ui.inputMono} py-2.5`}
        />
        <button type="button" className={ui.secondary} disabled={phone.length < 7} onClick={check}>
          Compare
        </button>
      </div>
      <div aria-live="polite">
        {matches !== null && (
          <p className={matches ? "chip chip-ok" : "chip chip-bad"}>
            {matches ? <Check className="size-3.5" aria-hidden /> : <X className="size-3.5" aria-hidden />}
            {matches ? "Same number they registered" : "Not the number they registered. Reject."}
          </p>
        )}
        {result && <p className={`${ui.error} text-sm`}>{result}</p>}
      </div>
    </div>
  );
}

/** Attester decisions are sent from the attester's own wallet; they're never sponsored. */
function useDecision(onDone: () => void) {
  const publicClient = usePublicClient();
  const { writeContractAsync } = useWriteContract();
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function settle(send: () => Promise<Hex>) {
    if (!publicClient) return;
    setBusy(true);
    setError(null);
    try {
      const receipt = await publicClient.waitForTransactionReceipt({ hash: await send() });
      if (receipt.status !== "success") throw new ActionError("The transaction failed on-chain.");
      onDone();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const registry = { address: deployment?.registry ?? zeroAddress, abi: trueVendorRegistryAbi } as const;
  return {
    busy,
    error,
    approve: (requestId: number) =>
      settle(() =>
        writeContractAsync({
          ...registry,
          functionName: "approveRequest",
          args: [BigInt(requestId), BigInt(Math.floor(Date.now() / 1000) + BINDING_TTL_DAYS * 86_400)],
        }),
      ),
    reject: (requestId: number, reason: string) =>
      settle(() => writeContractAsync({ ...registry, functionName: "rejectRequest", args: [BigInt(requestId), reason] })),
  };
}
