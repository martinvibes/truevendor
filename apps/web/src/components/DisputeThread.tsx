import { ui } from "@/lib/ui";

/**
 * Both sides of a dispute, as stored on-chain: the buyer's reason and the seller's latest reply.
 * `seller` reads naturally in either voice: "ada.qie replied" or "You replied".
 */
export function DisputeThread({ reason, response, seller }: { reason: string; response: string; seller: string }) {
  return (
    <div className="space-y-4">
      <figure className="border-l-4 border-danger pl-4">
        <figcaption className={ui.hint}>The buyer wrote</figcaption>
        <blockquote className="mt-1 break-words whitespace-pre-line text-ink-strong">
          {reason || "No reason given."}
        </blockquote>
      </figure>
      <figure className="border-l-4 border-rule pl-4">
        <figcaption className={ui.hint}>{response ? `${seller} replied` : `${seller} hasn't replied yet.`}</figcaption>
        {response && (
          <blockquote className="mt-1 break-words whitespace-pre-line text-ink-strong">{response}</blockquote>
        )}
      </figure>
    </div>
  );
}
