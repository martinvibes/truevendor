"use client";

import { formatDate } from "@truevendor/core";
import { ArrowUpRight, CircleCheck } from "lucide-react";
import Link from "next/link";

import { BrandIcon } from "@/components/BrandIcon";
import { CopyButton } from "@/components/CopyButton";
import { QieLogo } from "@/components/QieLogo";
import { Seal } from "@/components/Seal";
import { profilePath } from "@/lib/api";
import { sellerTasks, type SellerTask } from "@/lib/sellerTasks";
import { ui } from "@/lib/ui";

import { ActivityList, buildActivity, TradesUnavailable, useSentReceipts } from "./Activity";
import { PageHandle } from "./PageHandle";
import { useSeller } from "./SellerContext";

const RECENT = 4;
const STAT_VALUE = "display num text-[1.45rem] leading-[1.1] tracking-[-0.03em] sm:text-[2rem]";

/** The seller's home: who they are to buyers, what needs doing, their record and recent receipts. */
export function SellerHome() {
  const { address, profile, requests, trades, tradesError, escrows } = useSeller();
  const { sent } = useSentReceipts(address);
  const now = Math.floor(Date.now() / 1000);
  const tasks = sellerTasks(profile, requests, trades ?? [], now, escrows ?? []);
  const active = profile.bindings.filter((b) => b.active);
  const since = active.length > 0 ? Math.min(...active.map((b) => b.boundAt)) : null;
  const recent = trades ? buildActivity(sent, trades, now, escrows ?? []).slice(0, RECENT) : null;
  const passPath = profile.qieName ? profilePath(profile.qieName) : null;
  const [top, ...rest] = tasks;

  return (
    <div className="space-y-8">
      <header className="flex flex-wrap items-center gap-x-4 gap-y-4">
        <Seal size={56} className={active.length > 0 ? "" : "opacity-35 grayscale"} />
        <div className="min-w-0 flex-1">
          <h1 className="display truncate text-[1.6rem] leading-tight sm:text-[2rem]">
            {profile.qieName || "Your seller account"}
          </h1>
          <p className="mt-1 text-sm text-ink-mute">{since ? `Verified since ${formatDate(since)}` : "Not verified yet"}</p>
        </div>
        {passPath && (
          <div className="flex w-full flex-wrap gap-2 sm:w-auto">
            <a href={passPath} target="_blank" rel="noopener noreferrer" className={ui.secondarySm}>
              View your pass
              <ArrowUpRight className="size-4" aria-hidden />
            </a>
            <CopyButton value={`${window.location.origin}${passPath}`} label="Copy pass link" />
          </div>
        )}
      </header>

      <section aria-labelledby="todo-title" className="space-y-3">
        <h2 id="todo-title" className="sr-only">
          To do
        </h2>
        {top ? (
          <>
            <TopTask task={top} />
            {rest.length > 0 && (
              <ul className="panel divide-y divide-line">
                {rest.map((task) => (
                  <li key={task.id} className="flex items-center gap-3 px-4 py-3">
                    <span className={`chip shrink-0 px-2 py-0.5 text-[0.7rem] ${task.tone === "waiting" ? "chip-wait" : ""}`}>
                      {task.tone === "waiting" ? "Waiting" : "To do"}
                    </span>
                    <span className="flex min-w-0 flex-1 items-center gap-2 text-[0.92rem] font-semibold">
                      <TaskMark task={task} size={16} />
                      <span className="line-clamp-2 break-words">{task.title}</span>
                    </span>
                    <TaskLink task={task} className={ui.secondarySm} />
                  </li>
                ))}
              </ul>
            )}
          </>
        ) : (
          <p className="panel flex items-center gap-2.5 px-4 py-3.5 font-medium">
            <CircleCheck className="size-5 text-match" aria-hidden />
            All done. Nothing needs you right now.
          </p>
        )}
      </section>

      <section aria-label="Your record" className="grid grid-cols-3 gap-2.5 sm:gap-4">
        <Stat value={profile.record.trades} label="Co-signed deliveries" />
        <Stat value={profile.record.distinctBuyers} label="Buyers" />
        <Stat value={profile.record.openDisputes} label="Open disputes" alert={profile.record.openDisputes > 0} />
      </section>

      <div className="grid gap-8 xl:grid-cols-[minmax(0,1.45fr)_minmax(0,1fr)]">
        <section aria-labelledby="recent-title" className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="recent-title" className="display text-[1.05rem]">
              Recent receipts
            </h2>
            <Link href="/sell/receipts" className="text-sm font-semibold text-gold-3 hover:underline">
              See all
            </Link>
          </div>
          {tradesError ? (
            <TradesUnavailable />
          ) : recent === null ? (
            <div className="skeleton h-36" aria-label="Loading receipts" />
          ) : recent.length === 0 ? (
            <p className="panel px-4 py-4 text-sm text-ink-soft">No receipts yet.</p>
          ) : (
            <ActivityList items={recent} now={now} />
          )}
        </section>

        <section aria-labelledby="pages-title" className="space-y-3">
          <div className="flex items-baseline justify-between gap-3">
            <h2 id="pages-title" className="display text-[1.05rem]">
              Verified pages
            </h2>
            <Link href="/sell/pages" className="text-sm font-semibold text-gold-3 hover:underline">
              Manage
            </Link>
          </div>
          {active.length === 0 ? (
            <p className="panel px-4 py-4 text-sm text-ink-soft">None yet.</p>
          ) : (
            <ul className="panel divide-y divide-line">
              {active.map((b) => (
                <li key={b.key} className="flex items-center justify-between gap-3 px-4 py-3">
                  <PageHandle platform={b.platform} display={b.display} className="text-[0.9rem]" />
                  <span className="shrink-0 text-[0.78rem] text-ink-mute">until {formatDate(b.expiresAt)}</span>
                </li>
              ))}
            </ul>
          )}
        </section>
      </div>
    </div>
  );
}

function TaskLink({ task, className }: { task: SellerTask; className: string }) {
  return task.href.startsWith("http") ? (
    <a href={task.href} target="_blank" rel="noopener noreferrer" className={`${className} shrink-0`}>
      {task.action}
      <ArrowUpRight className="size-4" aria-hidden />
    </a>
  ) : (
    <Link href={task.href} className={`${className} shrink-0`}>
      {task.action}
    </Link>
  );
}

function TaskMark({ task, size }: { task: SellerTask; size: number }) {
  if (task.platform) return <BrandIcon name={task.platform} size={size} className="shrink-0" />;
  return task.token ? <QieLogo name={task.token} size={size} /> : null;
}

function TopTask({ task }: { task: SellerTask }) {
  return (
    <div className="panel-strong flex flex-wrap items-center gap-x-4 gap-y-3 p-4 sm:p-5">
      <div className="min-w-0 flex-1 basis-56">
        {task.tone === "waiting" ? (
          <span className="chip chip-wait px-2 py-0.5 text-[0.7rem]">Waiting</span>
        ) : (
          <span className="rounded-[6px] bg-gold px-[7px] py-[2px] text-[0.7rem] font-bold text-on-gold">To do</span>
        )}
        <p className="display mt-2.5 flex items-center gap-2 text-[1.08rem] leading-snug sm:text-[1.2rem]">
          <TaskMark task={task} size={20} />
          <span className="min-w-0">{task.title}</span>
        </p>
        <p className="mt-1 text-[0.85rem] text-ink-mute">{task.detail}</p>
      </div>
      <TaskLink task={task} className={ui.primarySm} />
    </div>
  );
}

function Stat({ value, label, alert = false }: { value: number; label: string; alert?: boolean }) {
  return (
    <div className="panel px-3 pt-3 pb-2.5 sm:px-5 sm:pt-4 sm:pb-3.5">
      <p className={`${STAT_VALUE} ${alert ? "text-no-match" : ""}`}>
        {value.toLocaleString("en-US")}
      </p>
      <p className="mt-1 text-[0.72rem] leading-tight font-semibold text-ink-mute sm:text-[0.8rem]">{label}</p>
    </div>
  );
}
