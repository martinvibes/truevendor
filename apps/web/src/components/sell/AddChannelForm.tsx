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

import { BrandIcon } from "@/components/BrandIcon";
import { CopyButton } from "@/components/CopyButton";
import type { ApiError } from "@/lib/api";
import { deployment, VERIFY_WHATSAPP } from "@/lib/config";
import { ui } from "@/lib/ui";
import { describeError, useSponsoredWrite } from "@/lib/useSponsoredWrite";

import { CODE_SLOT } from "./PageHandle";

interface Target {
  subject: Hex;
  display: string;
}

const AVAILABLE = PLATFORMS.filter((p) => p !== "whatsapp" || VERIFY_WHATSAPP);

/**
 * The bio-code flow: pick where you sell, enter the handle (or number), put the code in the bio
 * (or send it on WhatsApp), then submit for an attester to check.
 */
export function AddChannelForm({
  vendor,
  qieName,
  bindings,
  pending,
  initial,
  onSubmitted,
}: {
  vendor: Address;
  qieName: string;
  bindings: BindingView[];
  pending: BindingRequestView[];
  /** Pre-fills the form, e.g. to renew a page. WhatsApp numbers are never pre-filled. */
  initial?: { platform: Platform; handle: string };
  onSubmitted: () => void;
}) {
  const send = useSponsoredWrite();
  const [platform, setPlatform] = useState<Platform>(initial?.platform ?? "instagram");
  const [value, setValue] = useState(initial && initial.platform !== "whatsapp" ? initial.handle : "");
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
  const shownTarget = target ? (platform === "whatsapp" ? target.display : `@${target.display}`) : "";

  const showCode = Boolean(code && target && !alreadyPending);

  return (
    <div>
      <div className="space-y-5">
        <fieldset>
          <legend className={ui.label}>Where you sell</legend>
          <div className="mt-2 grid grid-cols-2 gap-2 sm:grid-cols-3">
            {AVAILABLE.map((p) => (
              <button
                key={p}
                type="button"
                aria-pressed={platform === p}
                onClick={() => {
                  setPlatform(p);
                  setPhoneTarget(null);
                  setError(null);
                }}
                className={`flex h-11 items-center gap-2.5 rounded-[10px] border-[1.5px] px-3 text-sm font-semibold ${
                  platform === p
                    ? "border-gold-3 bg-gold-tint text-ink"
                    : "border-line-strong text-ink-soft hover:border-gold-3 hover:text-ink"
                }`}
              >
                <BrandIcon name={p} size={18} />
                {PLATFORM_INFO[p].label}
              </button>
            ))}
          </div>
        </fieldset>

        <div>
          <label htmlFor="channel" className={ui.label}>
            {platform === "whatsapp" ? "WhatsApp number" : `${info.label} username`}
          </label>
          <div className="relative mt-2">
            {platform !== "whatsapp" && (
              <span
                className="pointer-events-none absolute top-1/2 left-3.5 -translate-y-1/2 font-mono text-ink-mute"
                aria-hidden
              >
                @
              </span>
            )}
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
              className={`${ui.inputMono} ${platform === "whatsapp" ? "" : "pl-8"}`}
            />
          </div>
          {isHandlePlatform(platform) && value && !handleTarget && (
            <p className="mt-2 text-sm text-no-match">That isn&apos;t a valid {info.label} username.</p>
          )}
        </div>

        {platform === "whatsapp" && !phoneTarget && (
          <button type="button" className={ui.secondary} disabled={busy || value.length < 7} onClick={lookupPhone}>
            {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
            Get my code
          </button>
        )}
      </div>

      <div aria-live="polite">
        {(alreadyPending || showCode || error) && (
          <div className="mt-6 space-y-5">
            {alreadyPending && <p className={ui.success}>This page is already waiting for review.</p>}

            {showCode && code && target && (
              <ol className="steps">
                <li className="space-y-3">
                  <p className="font-semibold">
                    {platform === "whatsapp"
                      ? `Send this code from ${target.display}`
                      : `Add this code to your ${info.label} bio`}
                  </p>
                  <div className={`${CODE_SLOT} flex flex-wrap items-center gap-3 px-4 py-3`}>
                    <BrandIcon name={platform} size={24} label />
                    <code className="num font-mono text-xl font-semibold tracking-[0.12em] sm:text-2xl">{code}</code>
                    <span className="ml-auto flex flex-wrap gap-2">
                      <CopyButton value={code} label="Copy code" />
                      {whatsappLink && platform === "whatsapp" && (
                        <a href={whatsappLink} target="_blank" rel="noopener noreferrer" className={ui.secondarySm}>
                          <BrandIcon name="whatsapp" size={16} />
                          Open WhatsApp
                        </a>
                      )}
                    </span>
                  </div>
                  <p className={ui.hint}>
                    Only works for your wallet and this page.
                    {platform !== "whatsapp" && " Keep it there until you're approved."}
                  </p>
                </li>
                <li className="space-y-3">
                  <p className="font-semibold">Submit for review</p>
                  {verified && (
                    <p className={ui.hint}>Verified until {formatDate(verified.expiresAt)}. Submitting again renews it.</p>
                  )}
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
                    <button type="button" className={ui.primary} disabled={busy} onClick={submit}>
                      {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
                      Submit {shownTarget}
                    </button>
                    <p className={ui.hint}>Free. You only sign.</p>
                  </div>
                </li>
              </ol>
            )}

            {error && <p className={ui.error}>{error}</p>}
          </div>
        )}
      </div>
    </div>
  );
}
