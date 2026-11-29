/**
 * Both sides of a dispute, as stored on-chain: the buyer's reason and the seller's latest reply.
 * `seller` reads naturally in either voice: "ada.qie replied" or "You replied".
 */
export function DisputeThread({ reason, response, seller }: { reason: string; response: string; seller: string }) {
  return (
    <div className="space-y-2.5">
      <figure className="rounded-[12px] border border-line border-l-[3px] border-l-no-match bg-surface-2 px-4 py-3">
        <figcaption className="label">The buyer wrote</figcaption>
        <blockquote className="mt-1 break-words whitespace-pre-line text-ink">{reason || "No reason given."}</blockquote>
      </figure>
      <figure className="rounded-[12px] border border-line border-l-[3px] border-l-line-strong bg-surface-2 px-4 py-3">
        <figcaption className="label">{response ? `${seller} replied` : `${seller} hasn't replied yet.`}</figcaption>
        {response && <blockquote className="mt-1 break-words whitespace-pre-line text-ink">{response}</blockquote>}
      </figure>
    </div>
  );
}
