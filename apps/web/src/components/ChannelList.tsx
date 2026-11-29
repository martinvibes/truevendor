import { formatDate } from "@truevendor/core";
import { ArrowUpRight } from "lucide-react";

import { BrandIcon } from "@/components/BrandIcon";
import type { ApiChannel } from "@/lib/api";

/**
 * A seller's verified pages, one row each: the platform's mark, the handle in mono and a link out.
 * Rows carry no side padding, so the caller's `.panel` (or none) sets the inset.
 */
export function ChannelList({ channels, className = "" }: { channels: ApiChannel[]; className?: string }) {
  if (channels.length === 0) return <p className={`py-3 text-ink-soft ${className}`}>No pages verified yet.</p>;
  return (
    <ul className={`divide-y divide-line ${className}`}>
      {channels.map((channel) => (
        <ChannelRow key={`${channel.platform}:${channel.handle}`} channel={channel} />
      ))}
    </ul>
  );
}

function ChannelRow({ channel }: { channel: ApiChannel }) {
  const handle = channel.platform === "whatsapp" ? channel.handle : `@${channel.handle}`;
  const meta = channel.active
    ? `Verified by ${channel.verifiedBy || "an attester"} · renews ${formatDate(channel.expiresAt)}`
    : `No longer verified since ${formatDate(Math.min(channel.expiresAt, Date.now() / 1000))}`;

  return (
    <li className="flex items-center gap-3.5 py-3.5">
      <span className="grid size-10 shrink-0 place-items-center rounded-[12px] border border-line bg-surface-2">
        <BrandIcon name={channel.platform} size={20} />
      </span>
      <div className="min-w-0 flex-1">
        <p className="flex flex-wrap items-baseline gap-x-2">
          <span className="text-sm text-ink-soft">{channel.platformLabel}</span>
          <span className={`font-mono font-medium break-all ${channel.active ? "text-ink" : "text-ink-mute line-through"}`}>
            {handle}
          </span>
        </p>
        <p className="num mt-0.5 text-[0.8rem] text-ink-mute">{meta}</p>
      </div>
      {channel.url && channel.active ? (
        <a
          href={channel.url}
          target="_blank"
          rel="noopener noreferrer"
          className="icon-btn icon-btn-sm"
          aria-label={`Open ${handle} on ${channel.platformLabel}`}
        >
          <ArrowUpRight className="size-4" aria-hidden />
        </a>
      ) : (
        !channel.active && <span className="chip">Lapsed</span>
      )}
    </li>
  );
}
