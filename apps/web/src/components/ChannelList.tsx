import { formatDate } from "@truevendor/core";
import { ExternalLink } from "lucide-react";

import type { ApiChannel } from "@/lib/api";

export function ChannelList({ channels }: { channels: ApiChannel[] }) {
  if (channels.length === 0) return <p className="text-thread">No pages verified yet.</p>;
  return (
    <ul className="divide-y divide-rule border-y border-rule">
      {channels.map((channel) => (
        <li key={`${channel.platform}:${channel.handle}`} className="flex items-start gap-4 py-3.5">
          <div className="min-w-0 flex-1">
            <p className="text-sm text-thread">{channel.platformLabel}</p>
            <p className={`text-lg font-semibold break-words ${channel.active ? "text-ink-strong" : "text-thread line-through"}`}>
              {channel.platform === "whatsapp" ? channel.handle : `@${channel.handle}`}
            </p>
            <p className="mt-0.5 text-sm text-thread">
              {channel.active
                ? `Verified by ${channel.verifiedBy || "an attester"} on ${formatDate(channel.verifiedAt)}. Renews by ${formatDate(channel.expiresAt)}.`
                : `No longer verified since ${formatDate(Math.min(channel.expiresAt, Date.now() / 1000))}.`}
            </p>
          </div>
          {channel.url && channel.active && (
            <a
              href={channel.url}
              target="_blank"
              rel="noopener noreferrer"
              className="mt-5 inline-flex shrink-0 items-center gap-1 text-sm font-medium text-ink underline-offset-4 hover:underline"
            >
              Open <ExternalLink className="size-3.5" aria-hidden />
              <span className="sr-only">{channel.platformLabel} profile</span>
            </a>
          )}
        </li>
      ))}
    </ul>
  );
}
