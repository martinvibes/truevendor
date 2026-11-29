import { ImageResponse } from "next/og";

import { LOGO_ON_NAVY, LogoMark } from "@/components/Logo";

export const alt = "TrueVendor: check before you pay. Paste what the seller sent and see whose it really is.";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

/** The counter's colours, literal because image rendering can't read CSS variables. */
const NAVY = "#0e1524";
const CREAM = "#f3ecd8";
const SOFT = "#a9b6d4";
const PRESS = "#816a42";
const MATCH = "#2bb87d";
const STAMP_FILL = "#192f41";

const TITLE = "Check before you pay.";
const LEAD = ["Paste what the seller sent.", "See whose it really is."];
const FOOT = "Read live from QIE Mainnet";
const RIM = "MATCH · ".repeat(3);

/** Letters take a full slot on the rim; the dot and spaces take less, so the word reads evenly. */
const SLOT: Record<string, number> = { " ": 0.42, "·": 0.62 };
const RIM_ANGLES = (() => {
  const weights = RIM.split("").map((c) => SLOT[c] ?? 1);
  const total = weights.reduce((a, b) => a + b, 0);
  let at = 0;
  return weights.map((w) => {
    const centre = ((at + w / 2) / total) * 360;
    at += w;
    return centre;
  });
})();

type Font = { name: string; data: ArrayBuffer; weight: 500 | 800; style: "normal" };

/**
 * A Google font subset to `text`, as raw TrueType (served to non-browser clients). Null on any
 * failure, so the card still renders offline in the default face.
 */
async function googleFont(family: string, weight: 500 | 800, text: string): Promise<Font | null> {
  try {
    const css = await fetch(
      `https://fonts.googleapis.com/css2?family=${family}:wght@${weight}&text=${encodeURIComponent(text)}`,
      { signal: AbortSignal.timeout(3_000) },
    ).then((r) => (r.ok ? r.text() : ""));
    const url = /src: url\((.+?)\) format\('(?:truetype|opentype)'\)/.exec(css)?.[1];
    if (!url) return null;
    const data = await fetch(url, { signal: AbortSignal.timeout(3_000) }).then((r) => (r.ok ? r.arrayBuffer() : null));
    return data ? { name: family, data, weight, style: "normal" } : null;
  } catch {
    return null;
  }
}

/** The green Match stamp, drawn plainly: rings and tick in SVG, the rim word as rotated letters. */
function MatchStamp({ px }: { px: number }) {
  const scale = px / 200;
  const radius = 73 * scale;
  const box = 30;
  return (
    <div style={{ position: "relative", width: px, height: px, display: "flex" }}>
      <svg width={px} height={px} viewBox="0 0 200 200" style={{ position: "absolute", left: 0, top: 0 }}>
        <circle cx="100" cy="100" r="95" fill={STAMP_FILL} stroke={MATCH} strokeWidth="4" />
        <circle cx="100" cy="100" r="88" fill="none" stroke={MATCH} strokeWidth="1.4" />
        <circle cx="100" cy="100" r="58" fill="none" stroke={MATCH} strokeWidth="1.4" opacity="0.7" />
        <path
          d="M76 101 L92 117 L124 84"
          fill="none"
          stroke={MATCH}
          strokeWidth="9"
          strokeLinecap="round"
          strokeLinejoin="round"
          transform="rotate(-9 100 100)"
        />
      </svg>
      {RIM.split("").map((letter, i) => {
        const degrees = RIM_ANGLES[i]! - 9;
        const a = (degrees * Math.PI) / 180;
        return (
          <div
            key={i}
            style={{
              position: "absolute",
              left: px / 2 + radius * Math.sin(a) - box / 2,
              top: px / 2 - radius * Math.cos(a) - box / 2,
              width: box,
              height: box,
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              transform: `rotate(${degrees}deg)`,
              color: MATCH,
              fontFamily: "Unbounded",
              fontWeight: 800,
              fontSize: 15 * scale,
            }}
          >
            {letter}
          </div>
        );
      })}
    </div>
  );
}

/** The site's link preview: the counter's navy, the mark, the line, and a Match stamp. */
export default async function Image() {
  const fonts = (
    await Promise.all([googleFont("Unbounded", 800, `${TITLE}TrueVendor${RIM}`), googleFont("Geist", 500, LEAD.join("") + FOOT)])
  ).filter((font): font is Font => font !== null);

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "0 84px 0 80px",
          background: NAVY,
          color: CREAM,
          fontFamily: "Geist",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", width: 680 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 18 }}>
            <LogoMark size={64} colors={LOGO_ON_NAVY} />
            <span style={{ fontFamily: "Unbounded", fontWeight: 800, fontSize: 38, letterSpacing: -1 }}>TrueVendor</span>
          </div>
          <div
            style={{
              display: "flex",
              marginTop: 56,
              fontFamily: "Unbounded",
              fontWeight: 800,
              fontSize: 76,
              lineHeight: 1.06,
              letterSpacing: -3,
              textShadow: `5px 5px 0 ${PRESS}`,
            }}
          >
            {TITLE}
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 28, fontSize: 30, lineHeight: 1.35, color: SOFT }}>
            {LEAD.map((line) => (
              <span key={line}>{line}</span>
            ))}
          </div>
          <div style={{ display: "flex", alignItems: "center", gap: 12, marginTop: 44, fontSize: 22, color: SOFT }}>
            <div style={{ width: 12, height: 12, borderRadius: 999, background: MATCH }} />
            {FOOT}
          </div>
        </div>
        <MatchStamp px={330} />
      </div>
    ),
    // Offline nothing downloads, and an empty font list fails to render: leave it out for the built-in face.
    { ...size, ...(fonts.length > 0 ? { fonts } : {}) },
  );
}
