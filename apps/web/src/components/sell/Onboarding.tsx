"use client";

import { formatDate, PLATFORM_INFO, shortenAddress, type BindingRequestView, type VendorProfile } from "@truevendor/core";
import { Check } from "lucide-react";
import type { ReactNode } from "react";
import type { Address } from "viem";
import { useDisconnect } from "wagmi";

import { BrandIcon } from "@/components/BrandIcon";
import { CopyButton } from "@/components/CopyButton";
import { QieLogo } from "@/components/QieLogo";
import { profilePath } from "@/lib/api";
import { openRejections, setupSteps, type SetupStep } from "@/lib/sellerTasks";
import { ui } from "@/lib/ui";

import { AddChannelForm } from "./AddChannelForm";
import type { SetupFlag } from "./localStore";
import { bioCodeFor, CODE_SLOT, handleText, PageHandle } from "./PageHandle";
import { PassPreview, type PassPage } from "./PassPreview";
import { RegisterPanel } from "./RegisterPanel";

/**
 * First run, one step in focus at a time: connect, link a QIE ID, verify a page, share the pass.
 * The pass beside it fills in from the chain as each step lands.
 */
export function Onboarding({
  address,
  profile,
  requests,
  onChanged,
  onFinish,
}: {
  address: Address;
  profile: VendorProfile | null;
  requests: BindingRequestView[];
  onChanged: () => void;
  onFinish: (flag: SetupFlag) => void;
}) {
  const steps = setupSteps(profile, requests);
  const focus = steps.findIndex((s) => !s.done);
  const pending = requests.filter((r) => r.status === "pending");
  const active = profile?.bindings.filter((b) => b.active) ?? [];
  const pages: PassPage[] = [
    ...active.map((b) => ({ platform: b.platform, display: b.display, state: "verified" as const })),
    ...pending.map((r) => ({ platform: r.platform, display: r.display, state: "review" as const })),
  ];
  const since = active.length > 0 ? `Verified since ${formatDate(Math.min(...active.map((b) => b.boundAt)))}` : null;

  return (
    <div className="grid items-start gap-10 lg:grid-cols-[minmax(0,1fr)_360px] lg:gap-16">
      <div className="space-y-6">
        <header className="space-y-2">
          <p className="label num">
            Step {focus === -1 ? steps.length : focus + 1} of {steps.length}
          </p>
          <h1 className="display text-[1.75rem] leading-tight sm:text-[2.2rem]">Set up your seller pass</h1>
        </header>
        <ol className="space-y-3">
          {steps.map((step, i) => (
            <StepCard key={step.id} step={step} index={i} state={step.done ? "done" : i === focus ? "current" : "next"}>
              {step.done ? (
                <DoneDetail step={step} address={address} profile={profile} />
              ) : i === focus ? (
                <StepBody
                  step={step}
                  address={address}
                  profile={profile}
                  pending={pending}
                  requests={requests}
                  onChanged={onChanged}
                  onFinish={onFinish}
                />
              ) : null}
            </StepCard>
          ))}
        </ol>
      </div>
      <aside className="hidden lg:sticky lg:top-24 lg:block">
        <PassPreview name={profile?.qieName || null} since={since} pages={pages} />
      </aside>
    </div>
  );
}

function StepCard({
  step,
  index,
  state,
  children,
}: {
  step: SetupStep;
  index: number;
  state: "done" | "current" | "next";
  children: ReactNode;
}) {
  const marker =
    state === "done" ? (
      <span className="grid size-7 shrink-0 place-items-center rounded-full bg-match text-bg" aria-hidden>
        <Check className="size-4" strokeWidth={3} />
      </span>
    ) : (
      <span
        className={`num grid size-7 shrink-0 place-items-center rounded-full text-[0.8rem] font-bold ${
          state === "current"
            ? "border-[1.5px] border-hard bg-gold text-on-gold"
            : "border-[1.5px] border-dashed border-line-strong text-ink-mute"
        }`}
        aria-hidden
      >
        {index + 1}
      </span>
    );
  const status = state === "done" ? "Done" : state === "current" ? "Current step" : "Not yet";

  if (state === "current") {
    return (
      <li className="panel-strong p-5 sm:p-6" aria-current="step">
        <div className="flex items-center gap-3">
          {marker}
          <h2 className="display text-[1.15rem] sm:text-[1.25rem]">
            <span className="sr-only">{status}: </span>
            {step.label}
          </h2>
        </div>
        <div className="mt-5">{children}</div>
      </li>
    );
  }
  return (
    <li
      className={`flex min-h-14 flex-wrap items-center gap-x-3 gap-y-1 rounded-panel px-4 py-3 ${
        state === "done" ? "panel" : "border border-dashed border-line-strong text-ink-mute"
      }`}
    >
      {marker}
      <span className="font-semibold">
        <span className="sr-only">{status}: </span>
        {step.label}
      </span>
      {children && <span className="ml-auto flex min-w-0 items-center gap-3 text-sm text-ink-soft">{children}</span>}
    </li>
  );
}

function DoneDetail({ step, address, profile }: { step: SetupStep; address: Address; profile: VendorProfile | null }) {
  const { disconnect } = useDisconnect();
  if (step.id === "connect") {
    return (
      <>
        <span className="font-mono">{shortenAddress(address)}</span>
        <button
          type="button"
          onClick={() => disconnect()}
          className="underline decoration-line-strong underline-offset-4 hover:text-ink"
        >
          Disconnect
        </button>
      </>
    );
  }
  if (step.id === "claim" && profile) {
    return (
      <span className="flex min-w-0 items-center gap-2">
        <QieLogo name="qie-id" size={18} />
        <span className="truncate font-mono">{profile.qieName}</span>
      </span>
    );
  }
  const page = profile?.bindings.find((b) => b.active);
  if (step.id === "verify" && page) return <PageHandle platform={page.platform} display={page.display} />;
  return null;
}

function StepBody({
  step,
  address,
  profile,
  pending,
  requests,
  onChanged,
  onFinish,
}: {
  step: SetupStep;
  address: Address;
  profile: VendorProfile | null;
  pending: BindingRequestView[];
  requests: BindingRequestView[];
  onChanged: () => void;
  onFinish: (flag: SetupFlag) => void;
}) {
  if (step.id === "claim" || !profile) return <RegisterPanel address={address} onRegistered={onChanged} />;

  if (step.id === "verify") {
    const [rejected] = openRejections(profile, requests, Math.floor(Date.now() / 1000));
    return (
      <div className="space-y-5">
        {rejected && pending.length === 0 && (
          <p className={`${ui.error} text-sm`}>
            <span className="font-mono">{handleText(rejected.platform, rejected.display)}</span> on{" "}
            {PLATFORM_INFO[rejected.platform].label} wasn&apos;t approved. Check the code is in your bio, then send it again.
          </p>
        )}
        {pending.length > 0 ? (
          <ul className="space-y-3" aria-live="polite">
            {pending.map((r) => (
              <PendingPage key={r.id} request={r} address={address} />
            ))}
          </ul>
        ) : (
          <AddChannelForm
            vendor={address}
            qieName={profile.qieName}
            bindings={profile.bindings}
            pending={pending}
            initial={rejected && { platform: rejected.platform, handle: rejected.display }}
            onSubmitted={onChanged}
          />
        )}
        <button
          type="button"
          onClick={() => onFinish("skipped")}
          className="text-sm text-ink-mute underline decoration-line-strong underline-offset-4 hover:text-ink"
        >
          Skip for now
        </button>
      </div>
    );
  }

  const passUrl = `${window.location.origin}${profilePath(profile.qieName)}`;
  const shareText = `Check it's really me before you pay: ${passUrl}`;
  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center gap-3 rounded-[12px] border border-line bg-surface-2 px-4 py-3">
        <span className="min-w-0 flex-1 truncate font-mono text-[0.9rem]">{passUrl.replace(/^https?:\/\//, "")}</span>
        <CopyButton value={passUrl} label="Copy link" />
      </div>
      <div className="flex flex-wrap items-center gap-3">
        <button type="button" className={ui.primary} onClick={() => onFinish("shared")}>
          Open seller home
        </button>
        <a
          href={`https://wa.me/?text=${encodeURIComponent(shareText)}`}
          target="_blank"
          rel="noopener noreferrer"
          className={ui.secondary}
        >
          <BrandIcon name="whatsapp" size={18} />
          Share on WhatsApp
        </a>
      </div>
    </div>
  );
}

function PendingPage({ request: r, address }: { request: BindingRequestView; address: Address }) {
  const code = bioCodeFor(address, r.platform, r.subject);
  return (
    <li className={`${CODE_SLOT} space-y-3 px-4 py-3.5`}>
      <div className="flex flex-wrap items-center justify-between gap-2">
        <PageHandle platform={r.platform} display={r.display} size={20} className="font-medium" />
        <span className="chip chip-wait">Under review</span>
      </div>
      {code && (
        <div className="flex flex-wrap items-center gap-3">
          <span className="text-sm text-ink-mute">{r.platform === "whatsapp" ? "Code sent" : "Keep in your bio"}</span>
          <code className="font-mono text-lg font-semibold tracking-[0.12em]">{code}</code>
          <CopyButton value={code} label="Copy code" />
        </div>
      )}
    </li>
  );
}
