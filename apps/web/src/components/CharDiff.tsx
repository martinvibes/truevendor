import { diffChars } from "@/lib/diff";

/**
 * Two values stacked with the characters that differ marked — the fastest way to see that
 * "ada_fashion" is not "ada.fashion".
 */
export function CharDiff({
  checked,
  genuine,
  mono = false,
}: {
  checked: string;
  genuine: string;
  mono?: boolean;
}) {
  const [checkedSegments, genuineSegments] = diffChars(checked, genuine);
  const font = mono ? "font-mono text-[0.95rem] break-all" : "text-xl font-semibold break-words";
  return (
    <dl className="grid grid-cols-[auto_1fr] items-baseline gap-x-4 gap-y-2">
      <dt className="text-sm text-thread">You checked</dt>
      <dd className={font}>
        {checkedSegments.map((s, i) =>
          s.changed ? (
            <mark key={i} className="rounded-sm bg-no-match px-0.5 text-on-no-match">
              {s.text}
            </mark>
          ) : (
            <span key={i}>{s.text}</span>
          ),
        )}
      </dd>
      <dt className="text-sm text-thread">Verified seller</dt>
      <dd className={font}>
        {genuineSegments.map((s, i) =>
          s.changed ? (
            <mark key={i} className="rounded-sm bg-match px-0.5 text-on-match">
              {s.text}
            </mark>
          ) : (
            <span key={i}>{s.text}</span>
          ),
        )}
      </dd>
    </dl>
  );
}
