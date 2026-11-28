"use client";

import {
  bioCode,
  formatDate,
  handleSubject,
  isHandlePlatform,
  isValidHandle,
  normalizeHandle,
  PLATFORM_INFO,
  PLATFORMS,
  trueVendorRegistryAbi,
  type BindingRequestView,
  type BindingView,
  type Platform,
} from "@truevendor/core";
import { LoaderCircle } from "lucide-react";
import { useMemo, useState } from "react";
import { encodeFunctionData, type Address, type Hex } from "viem";

import { CopyButton } from "@/components/CopyButton";
import type { ApiError } from "@/lib/api";
import { deployment, VERIFY_WHATSAPP } from "@/lib/config";
import { ui } from "@/lib/ui";
import { describeError, useSponsoredWrite } from "@/lib/useSponsoredWrite";

interface Target {
  subject: Hex;
  display: string;
}

const AVAILABLE = PLATFORMS.filter((p) => p !== "whatsapp" || VERIFY_WHATSAPP);

export function AddChannelForm({
  vendor,
  qieName,
  bindings,
  pending,
  onSubmitted,
}: {
  vendor: Address;
  qieName: string;
  bindings: BindingView[];
  pending: BindingRequestView[];
  onSubmitted: () => void;
}) {
  const send = useSponsoredWrite();
  const [platform, setPlatform] = useState<Platform>("instagram");
  const [value, setValue] = useState("");
  const [phoneTarget, setPhoneTarget] = useState<Target | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const info = PLATFORM_INFO[platform];
  const handle = normalizeHandle(value);
  const handleTarget: Target | null = useMemo(
    () => (isHandlePlatform(platform) && isValidHandle(platform, handle) ? { subject: handleSubject(handle), display: handle } : null),
    [platform, handle],
  );
  const target = isHandlePlatform(platform) ? handleTarget : phoneTarget;
  const sameChannel = (item: { platform: Platform; subject: Hex }) =>
    target !== null && item.platform === platform && item.subject === target.subject;
  const alreadyPending = pending.some(sameChannel);
  const verified = bindings.find((b) => b.active && sameChannel(b));
  const code =
    target && deployment
      ? bioCode({ chainId: deployment.chainId, registry: deployment.registry, vendor, platform, subject: target.subject })
      : null;

  async function lookupPhone() {
    setBusy(true);
    setError(null);
    try {
      const response = await fetch("/api/phone", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ phone: value }),
      });
      const body = (await response.json()) as { subject: Hex; hint: string } | ApiError;
      if ("error" in body) setError(body.error.message);
      else setPhoneTarget({ subject: body.subject, display: body.hint });
    } catch {
      setError("Couldn't reach TrueVendor. Try again.");
    } finally {
      setBusy(false);
    }
  }

  async function submit() {
    if (!deployment || !target) return;
    setBusy(true);
    setError(null);
    try {
      await send(
        deployment.registry,
        encodeFunctionData({
          abi: trueVendorRegistryAbi,
          functionName: "requestBinding",
          args: [info.index, target.subject, target.display],
        }),
      );
      setValue("");
      setPhoneTarget(null);
      onSubmitted();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  const whatsappLink =
    VERIFY_WHATSAPP && code
      ? `https://wa.me/${VERIFY_WHATSAPP}?text=${encodeURIComponent(`TrueVendor verification ${code} for ${qieName}`)}`
      : null;

  return (
    <div className="space-y-5 rounded-2xl border-2 border-rule p-4 sm:p-6">
      <h3 className="font-bold text-ink-strong">Verify a page</h3>
      <div className="grid gap-3 sm:grid-cols-[12rem_1fr]">
        <div>
          <label htmlFor="platform" className={ui.label}>
            Where you sell
          </label>
          <select
            id="platform"
            value={platform}
            onChange={(e) => {
              setPlatform(e.target.value as Platform);
              setPhoneTarget(null);
              setError(null);
            }}
            className={`${ui.select} mt-2`}
          >
            {AVAILABLE.map((p) => (
              <option key={p} value={p}>
                {PLATFORM_INFO[p].label}
              </option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="channel" className={ui.label}>
            {platform === "whatsapp" ? "WhatsApp number" : "Username"}
          </label>
          <input
            id="channel"
            value={value}
            onChange={(e) => {
              setValue(e.target.value);
              setPhoneTarget(null);
            }}
            placeholder={platform === "whatsapp" ? "0803 123 4567" : "ada.fashion"}
            inputMode={platform === "whatsapp" ? "tel" : "text"}
            autoCapitalize="none"
            autoComplete="off"
            spellCheck={false}
            className={`${ui.input} mt-2`}
          />
          {isHandlePlatform(platform) && value && !handleTarget && (
            <p className="mt-2 text-sm text-danger">That isn&apos;t a valid {info.label} username.</p>
          )}
        </div>
      </div>

      {platform === "whatsapp" && !phoneTarget && (
        <button type="button" className={ui.secondary} disabled={busy || value.length < 7} onClick={lookupPhone}>
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Get my code
        </button>
      )}

      {alreadyPending && <p className={ui.success}>This page is already waiting for review. It&apos;s listed above.</p>}

      {code && target && !alreadyPending && (
        <ol className="space-y-5">
          <li className="space-y-2">
            <p className="font-semibold text-ink-strong">
              1.{" "}
              {platform === "whatsapp"
                ? `Send this code to TrueVendor Verify from ${target.display}`
                : `Add this code anywhere in your ${info.label} bio`}
            </p>
            <div className="flex flex-wrap items-center gap-3">
              <code className="rounded-lg bg-surface px-3 py-2 font-mono text-xl tracking-wider text-ink-strong">{code}</code>
              <CopyButton value={code} />
              {whatsappLink && platform === "whatsapp" && (
                <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className={ui.secondary}>
                  Open WhatsApp
                </a>
              )}
            </div>
            <p className={ui.hint}>
              The code is unique to your wallet and this page, so a copycat can&apos;t reuse it.
              {platform !== "whatsapp" && " Keep it in your bio until you're approved, then remove it if you like."}
            </p>
          </li>
          <li className="space-y-2">
            <p className="font-semibold text-ink-strong">2. Submit for review</p>
            {verified && (
              <p className={ui.hint}>
                Already verified until {formatDate(verified.expiresAt)}. Submitting again renews it.
              </p>
            )}
            <button type="button" className={ui.primary} disabled={busy} onClick={submit}>
              {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
              Submit {platform === "whatsapp" ? target.display : `@${target.display}`} for review
            </button>
            <p className={ui.hint}>A TrueVendor attester checks the code and approves it on QIE Mainnet.</p>
          </li>
        </ol>
      )}

      {error && <p className={ui.error}>{error}</p>}
    </div>
  );
}
