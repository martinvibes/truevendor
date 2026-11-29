import "server-only";

import { ImageResponse } from "next/og";

export const OG_SIZE = { width: 1200, height: 630 };

/** Brand colours, duplicated from globals.css because image rendering can't read CSS variables. */
const COLORS = {
  cloth: "#F3F5FA",
  ink: "#1D2B64",
  inkStrong: "#121A45",
  thread: "#545D80",
  match: "#0B6E47",
  noMatch: "#B42318",
};

type Font = {
  name: string;
  data: ArrayBuffer;
  weight: 400 | 800;
  style: "normal";
};

/**
 * Fetches a static Archivo instance subset to `text`. Image rendering needs raw TrueType, which
 * Google Fonts serves to non-browser clients. Returns null on any failure so the card still renders
 * in the default face.
 */
async function archivo(weight: 400 | 800, width: 100 | 125, text: string): Promise<Font | null> {
  try {
    const css = await fetch(
      `https://fonts.googleapis.com/css2?family=Archivo:wdth,wght@${width},${weight}&text=${encodeURIComponent(text)}`,
      { signal: AbortSignal.timeout(3_000) },
    ).then((r) => (r.ok ? r.text() : ""));
    const url = /src: url\((.+?)\) format\('(?:truetype|opentype)'\)/.exec(css)?.[1];
    if (!url) return null;
    const data = await fetch(url, { signal: AbortSignal.timeout(3_000) }).then((r) => (r.ok ? r.arrayBuffer() : null));
    return data
      ? {
          name: width === 125 ? "Archivo Expanded" : "Archivo",
          data,
          weight,
          style: "normal",
        }
      : null;
  } catch {
    return null;
  }
}

const BRAND = "TrueVendor";
const DEFAULT_FOOTER = "Check before you pay. Verified on QIE Mainnet.";

/** The link preview shown when a TrueVendor page is shared on WhatsApp, Instagram or X. */
export async function ogCard({
  tone = "match",
  eyebrow,
  title,
  lines = [],
  footer = DEFAULT_FOOTER,
}: {
  tone?: "match" | "warning";
  eyebrow: string;
  title: string;
  lines?: string[];
  footer?: string;
}) {
  const fonts = (
    await Promise.all([archivo(800, 125, BRAND + title), archivo(400, 100, [eyebrow, ...lines, footer].join(""))])
  ).filter((font): font is Font => font !== null);

  return new ImageResponse(
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "72px 80px",
        background: COLORS.cloth,
        color: COLORS.inkStrong,
        fontFamily: "Archivo",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
        <svg width="64" height="64" viewBox="0 0 32 32">
          <path
            d="M6 4h20a4 4 0 0 1 4 4v13a4 4 0 0 1-4 4H13l-6.2 4.6A1 1 0 0 1 5 28.8V25a4 4 0 0 1-3-3.9V8a4 4 0 0 1 4-4Z"
            fill={COLORS.inkStrong}
          />
          <path
            d="m10 14.5 4 4 8-8"
            fill="none"
            stroke={COLORS.cloth}
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
        <span
          style={{
            fontSize: 40,
            fontWeight: 800,
            fontFamily: "Archivo Expanded",
          }}
        >
          {BRAND}
        </span>
      </div>
      <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
        <span
          style={{
            fontSize: 34,
            color: tone === "match" ? COLORS.match : COLORS.noMatch,
          }}
        >
          {eyebrow}
        </span>
        <span
          style={{
            // Archivo Expanded runs about 0.68em per character; shrink long names to fit one line.
            fontSize: Math.max(44, Math.min(104, Math.floor(1040 / (0.68 * title.length)))),
            fontWeight: 800,
            fontFamily: "Archivo Expanded",
            lineHeight: 1.05,
            letterSpacing: -1,
          }}
        >
          {title}
        </span>
        {lines.map((line) => (
          <span key={line} style={{ fontSize: 34, color: COLORS.thread }}>
            {line}
          </span>
        ))}
      </div>
      <span style={{ fontSize: 28, color: COLORS.ink }}>{footer}</span>
    </div>,
    // Offline no font downloads; an empty list fails to render, so leave it out and use the built-in face.
    { ...OG_SIZE, ...(fonts.length > 0 ? { fonts } : {}) },
  );
}

/** The site-wide card, also used when a seller card can't be built because QIE Mainnet is unreachable. */
export function siteCard() {
  return ogCard({
    eyebrow: "For buyers on Instagram, TikTok and WhatsApp",
    title: "Check before you pay.",
    lines: ["Paste a handle, link, number or wallet. Copycats get caught."],
    footer: "Seller identities verified on QIE Mainnet.",
  });
}
