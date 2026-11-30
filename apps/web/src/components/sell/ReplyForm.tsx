"use client";

import { LoaderCircle } from "lucide-react";
import { useState } from "react";

import { ui } from "@/lib/ui";
import { describeError } from "@/lib/useSponsoredWrite";

/** Both TradeLog and ProtectedPay keep a reply to 280 bytes. */
const MAX_REPLY_LENGTH = 280;
const NOTE = "rounded-[12px] border border-line border-l-[3px] bg-surface-2 px-4 py-3";
const QUOTE = "mt-1 break-words whitespace-pre-line text-ink";

/** The buyer's reason and, once sent, the seller's reply, in the seller's own voice. */
export function SellerDisputeThread({ reason, response }: { reason: string; response: string }) {
  return (
    <div className="space-y-2.5">
      <figure className={`${NOTE} border-l-no-match`}>
        <figcaption className="label">The buyer wrote</figcaption>
        <blockquote className={QUOTE}>{reason || "No reason given."}</blockquote>
      </figure>
      {response && (
        <figure className={`${NOTE} border-l-line-strong`}>
          <figcaption className="label">You replied</figcaption>
          <blockquote className={QUOTE}>{response}</blockquote>
        </figure>
      )}
    </div>
  );
}

/** The seller's public reply to a dispute. `send` resolves once the reply is mined. */
export function ReplyForm({
  id,
  hasReply,
  hint,
  send,
  onReplied,
}: {
  id: string;
  hasReply: boolean;
  hint: string;
  send: (text: string) => Promise<unknown>;
  onReplied: () => void;
}) {
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  async function submit() {
    setBusy(true);
    setError(null);
    try {
      await send(text.trim());
      setText("");
      onReplied();
    } catch (e) {
      setError(describeError(e));
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="space-y-3">
      <div>
        <label htmlFor={id} className={ui.label}>
          {hasReply ? "Update your reply" : "Reply to the buyer"}
        </label>
        <textarea
          id={id}
          value={text}
          maxLength={MAX_REPLY_LENGTH}
          onChange={(e) => setText(e.target.value)}
          rows={3}
          placeholder="Sorry about the size. A size 12 went out today with GIG Logistics, tracking GIG-4471."
          aria-describedby={`${id}-hint`}
          className={`${ui.input} mt-2`}
        />
        <p id={`${id}-hint`} className={`${ui.hint} mt-1.5`}>
          {hint} <span className="num">{MAX_REPLY_LENGTH - text.length}</span> characters left.
        </p>
      </div>
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2">
        <button type="button" className={ui.primary} disabled={busy || !text.trim()} onClick={submit}>
          {busy && <LoaderCircle className="size-4 animate-spin" aria-hidden />}
          Post reply
        </button>
        <p className={ui.hint}>Free. You only sign.</p>
      </div>
      {error && (
        <p className={ui.error} role="alert">
          {error}
        </p>
      )}
    </div>
  );
}
