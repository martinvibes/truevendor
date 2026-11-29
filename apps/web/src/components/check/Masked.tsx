/**
 * A masked bank label ("GTBank ····6789") with the dots drawn close together, as they are in sans
 * text: in mono each dot takes a full cell and the mask reads as a gap. Read aloud as "ending".
 */
export function Masked({ text }: { text: string }) {
  return text.split(/([·•]{2,}\s*)/).map((part, i) =>
    i % 2 ? (
      <span key={i}>
        {/* The padding gives back the spacing the last dot loses, so the digits don't touch it. */}
        <span aria-hidden="true" className="pr-[0.22em] tracking-[-0.22em]">
          {part.trim()}
        </span>
        <span className="sr-only">ending </span>
      </span>
    ) : (
      part
    ),
  );
}
