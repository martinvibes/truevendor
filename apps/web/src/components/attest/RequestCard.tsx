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
import { ExternalLink, LoaderCircle } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import { zeroAddress, type Address, type Hex } from "viem";
import { usePublicClient, useWriteContract } from "wagmi";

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
    <article className="space-y-5 rounded-2xl border-2 border-rule p-4 sm:p-6" aria-labelledby={`request-${request.id}`}>
      <header className="space-y-1">
        <h3 id={`request-${request.id}`} className="text-lg font-bold text-ink-strong">
          {info.label} {isPhone ? request.display : `@${request.display}`}
        </h3>
        <p className={ui.hint}>
          Request {request.id}, submitted {formatDate(request.createdAt)} by{" "}
          {vendor?.qieName ? (
            <Link href={profilePath(vendor.qieName)} className="font-semibold text-ink-strong underline underline-offset-4">
              {vendor.qieName}
            </Link>
          ) : (
            <span className="font-mono">{request.vendor}</span>
          )}
        </p>
      </header>

      {vendor && !vendor.nameCurrent && (
        <p className={ui.error}>This seller&apos;s QIE ID no longer points to their wallet. Reject until they fix it.</p>
      )}
      {conflict && (
        <p className={ui.error}>
          This page is verified for {conflictName}. Approval will fail until that binding is removed.
        </p>
      )}

      <div className="space-y-2">
        <p className="font-semibold text-ink-strong">Expected code</p>
        <div className="flex items-center gap-3">
          <code className="rounded-lg bg-surface px-3 py-2 font-mono text-xl tracking-wider text-ink-strong">{code}</code>
          {code && <CopyButton value={code} />}
        </div>
      </div>

      {code && (isPhone ? <PhoneCheck subject={request.subject} code={code} /> : <BioCheck request={request} code={code} />)}

      <div className="flex flex-wrap items-end gap-3 border-t border-rule pt-5">
        <button
          type="button"
          className={ui.primary}
          disabled={decide.busy || conflict !== null}
          onClick={() => decide.approve(request.id)}
        >
          {decide.busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Approve for {BINDING_TTL_DAYS} days
        </button>
        <div className="flex min-w-60 flex-1 items-end gap-2">
          <div className="flex-1">
            <label htmlFor={`reason-${request.id}`} className={`${ui.hint} block`}>
              Reason, shown to the seller
            </label>
            <input
              id={`reason-${request.id}`}
              value={reason}
              maxLength={280}
              onChange={(e) => setReason(e.target.value)}
              className={`${ui.input} mt-1 py-2`}
            />
          </div>
          <button
            type="button"
            className={ui.secondary}
            disabled={decide.busy || !reason.trim()}
            onClick={() => decide.reject(request.id, reason.trim())}
          >
            Reject
          </button>
        </div>
      </div>
      {decide.error && <p className={ui.error}>{decide.error}</p>}
    </article>
  );
}

function BioCheck({ request, code }: { request: BindingRequestView; code: string }) {
  const info = PLATFORM_INFO[request.platform];
  const [bio, setBio] = useState("");
  const found = bio.trim() ? containsBioCode(bio, code) : null;

  return (
    <div className="space-y-3">
      {info.profileUrl && (
        <a href={info.profileUrl(request.display)} target="_blank" rel="noopener noreferrer" className={ui.secondary}>
          Open @{request.display} on {info.label}
          <ExternalLink className="size-4" aria-hidden />
        </a>
      )}
      <div>
        <label htmlFor={`bio-${request.id}`} className={ui.label}>
          Paste the bio to check it
        </label>
        <textarea
          id={`bio-${request.id}`}
          value={bio}
          onChange={(e) => setBio(e.target.value)}
          rows={2}
          className={`${ui.input} mt-2`}
        />
        {found !== null && (
          <p className={`mt-2 ${found ? ui.success : ui.error}`}>{found ? `Found ${code}.` : `${code} isn't in this text.`}</p>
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
    <div className="space-y-2">
      <p className={ui.hint}>
        The seller should have messaged TrueVendor Verify with <span className="font-mono">{code}</span>. Enter the number
        it came from.
      </p>
      <div className="flex gap-2">
        <input
          value={phone}
          onChange={(e) => setPhone(e.target.value)}
          aria-label="Number that sent the code"
          placeholder="+234 803 123 4567"
          inputMode="tel"
          className={`${ui.input} py-2`}
        />
        <button type="button" className={ui.secondary} disabled={phone.length < 7} onClick={check}>
          Check
        </button>
      </div>
      {matches !== null && (
        <p className={matches ? ui.success : ui.error}>
          {matches ? "Same number the seller registered." : "Not the number the seller registered. Reject."}
        </p>
      )}
      {result && <p className={ui.error}>{result}</p>}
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
