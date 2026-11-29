import type { Platform } from "@truevendor/core";

import { Seal } from "@/components/Seal";

import { PageHandle } from "./PageHandle";

export interface PassPage {
  platform: Platform;
  display: string;
  state: "verified" | "review";
}

/**
 * A small seller pass, the card buyers see when they check: the seal, the QIE ID and the pages.
 * `example` marks it as a sample; otherwise it shows the seller's own progress, with empty slots
 * for what isn't done yet.
 */
export function PassPreview({
  name,
  since,
  pages,
  example = false,
}: {
  name: string | null;
  since: string | null;
  pages: readonly PassPage[];
  example?: boolean;
}) {
  const verified = pages.some((p) => p.state === "verified");
  return (
    <figure className="panel-strong w-full p-5 sm:p-6" aria-label={example ? "Example seller pass" : "Your seller pass"}>
      <figcaption className="flex items-center justify-between gap-3">
        <span className="label">{example ? "Seller pass" : "Your pass"}</span>
        {example && <span className="chip">Example</span>}
      </figcaption>
      <div className="mt-4 flex items-center gap-3.5">
        <Seal size={52} className={verified ? "" : "opacity-35 grayscale"} />
        <div className="min-w-0">
          {name ? (
            <p className="display truncate text-[1.35rem] leading-tight">{name}</p>
          ) : (
            <p className="skeleton h-6 w-36" aria-label="Your QIE ID goes here" />
          )}
          <p className="mt-1 text-[0.8rem] text-ink-mute">{since ?? "Not verified yet"}</p>
        </div>
      </div>
      <ul className="mt-5 divide-y divide-line border-t border-line">
        {pages.map((p) => (
          <li key={`${p.platform}:${p.display}`} className="flex items-center justify-between gap-3 py-2.5">
            <PageHandle platform={p.platform} display={p.display} className="text-[0.9rem]" />
            {p.state === "verified" ? (
              <span className="chip chip-ok px-2 py-0.5 text-[0.72rem]">Verified</span>
            ) : (
              <span className="chip chip-wait px-2 py-0.5 text-[0.72rem]">In review</span>
            )}
          </li>
        ))}
        {pages.length === 0 && (
          <li className="flex items-center gap-3 py-3 text-[0.85rem] text-ink-mute">
            <span className="size-[18px] rounded-full border-[1.5px] border-dashed border-line-strong" aria-hidden />
            Your first page goes here
          </li>
        )}
      </ul>
    </figure>
  );
}

/** The sample pass on the seller landing. */
export const EXAMPLE_PASS: { name: string; since: string; pages: PassPage[] } = {
  name: "ada.qie",
  since: "Verified since 14 Mar 2026",
  pages: [
    { platform: "instagram", display: "ada.fashion", state: "verified" },
    { platform: "tiktok", display: "ada.fashion", state: "verified" },
    { platform: "whatsapp", display: "+234 *** *** 4567", state: "verified" },
  ],
};
