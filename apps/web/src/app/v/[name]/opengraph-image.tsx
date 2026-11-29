import { formatDate, PLATFORM_INFO, plural, type VendorProfile } from "@truevendor/core";
import { ImageResponse } from "next/og";

import { LOGO_ON_NAVY, LogoMark } from "@/components/Logo";
import { OG_SIZE, siteCard } from "@/server/og";
import { vendorByName } from "@/server/vendorByName";

export const alt = "Seller pass on TrueVendor";
export const size = OG_SIZE;
export const contentType = "image/png";

/** The dark counter, in literal hex: image rendering can't read CSS variables. */
const C = {
  bg: "#0e1524",
  surface: "#17223b",
  line: "#2a3550",
  ink: "#f3ecd8",
  soft: "#a9b6d4",
  mute: "#6f7e9d",
  gold: "#f4c061",
  press: "#816b43",
  onGold: "#241a05",
  hard: "#05080f",
  match: "#2bb87d",
  grey: "#6f7e9d",
};

type Font = { name: string; data: ArrayBuffer; weight: 400 | 600 | 800; style: "normal" };

/** A Google Fonts face subset to `text`, as raw TrueType. Null on any failure, so the card still renders. */
async function font(family: string, weight: 400 | 600 | 800, text: string): Promise<Font | null> {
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

async function render(node: React.ReactElement, display: string, body: string) {
  const fonts = (
    await Promise.all([font("Unbounded", 800, display + "TrueVendor"), font("Geist", 400, body), font("Geist", 600, body)])
  ).filter((f): f is Font => f !== null);
  // Offline, leave `fonts` out so the renderer's built-in face is used; an empty list fails to render.
  return new ImageResponse(node, { ...OG_SIZE, ...(fonts.length > 0 ? { fonts } : {}) });
}

const TEETH = Array.from({ length: 48 }, (_, i) => {
  const a = (i / 48) * Math.PI * 2;
  const p = (r: number) => [120 + r * Math.cos(a), 120 + r * Math.sin(a)];
  const [x1, y1] = p(100);
  const [x2, y2] = p(114);
  return { x1, y1, x2, y2, w: i % 4 === 0 ? 7 : 4 };
});

function Seal({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 240 240" width={size} height={size}>
      <circle cx="120" cy="120" r="112" fill={C.surface} />
      {TEETH.map((t, i) => (
        <line key={i} x1={t.x1} y1={t.y1} x2={t.x2} y2={t.y2} stroke={C.gold} strokeWidth={t.w} strokeLinecap="round" />
      ))}
      <circle cx="120" cy="120" r="88" fill={C.gold} stroke={C.hard} strokeWidth="5" />
      <path d="M78 124 l28 28 l58 -62" fill="none" stroke={C.onGold} strokeWidth="20" strokeLinecap="round" strokeLinejoin="round" />
    </svg>
  );
}

/** The grey "not verified" mark: a plain ring and a dash, no words, so it can't be read as a verdict on anyone. */
function GreyMark({ size }: { size: number }) {
  return (
    <svg viewBox="0 0 200 200" width={size} height={size}>
      <circle cx="100" cy="100" r="95" fill={C.surface} stroke={C.grey} strokeWidth="4" />
      <circle cx="100" cy="100" r="80" fill="none" stroke={C.grey} strokeWidth="1.5" />
      <path d="M68 100 H132" stroke={C.grey} strokeWidth="12" strokeLinecap="round" />
    </svg>
  );
}

function Frame({ children, badge }: { children: React.ReactNode; badge?: { text: string; colour: string } }) {
  return (
    <div
      style={{
        width: "100%",
        height: "100%",
        display: "flex",
        flexDirection: "column",
        justifyContent: "space-between",
        padding: "60px 72px",
        background: C.bg,
        color: C.ink,
        fontFamily: "Geist",
      }}
    >
      <div style={{ display: "flex", alignItems: "center", justifyContent: "space-between" }}>
        <div style={{ display: "flex", alignItems: "center", gap: 14 }}>
          <LogoMark size={44} colors={LOGO_ON_NAVY} />
          <span style={{ fontFamily: "Unbounded", fontWeight: 800, fontSize: 30, letterSpacing: -0.6 }}>TrueVendor</span>
        </div>
        {badge && (
          <span
            style={{
              display: "flex",
              padding: "8px 20px",
              borderRadius: 999,
              border: `2px solid ${badge.colour}`,
              color: badge.colour,
              fontSize: 24,
              fontWeight: 600,
            }}
          >
            {badge.text}
          </span>
        )}
      </div>
      {children}
    </div>
  );
}

/** Unknown names get a card that doesn't repeat the name, so a copycat can't share `/v/<their-name>` for a branded card. */
function warningCard(eyebrow: string, line: string) {
  const title = "Don't pay up front.";
  return render(
    <Frame badge={{ text: "Not verified", colour: C.soft }}>
      <div style={{ display: "flex", alignItems: "center", gap: 48 }}>
        <GreyMark size={190} />
        <div style={{ display: "flex", flexDirection: "column", gap: 14, flex: 1 }}>
          <span style={{ fontSize: 30, color: C.soft }}>{eyebrow}</span>
          <span style={{ fontFamily: "Unbounded", fontWeight: 800, fontSize: 64, lineHeight: 1.05, letterSpacing: -1.5 }}>
            {title}
          </span>
          <span style={{ fontSize: 30, color: C.soft }}>{line}</span>
        </div>
      </div>
      <span style={{ fontSize: 26, color: C.mute }}>Check any seller on TrueVendor before you pay.</span>
    </Frame>,
    title,
    eyebrow + line + "Not verifiedCheck any seller on TrueVendor before you pay.",
  );
}

function pages(vendor: VendorProfile): { label: string; handle: string }[] {
  return vendor.bindings
    .filter((b) => b.active)
    .map((b) => ({ label: PLATFORM_INFO[b.platform].label, handle: b.platform === "whatsapp" ? b.display : `@${b.display}` }));
}

function verifiedCard(vendor: VendorProfile) {
  const name = vendor.qieName;
  const list = pages(vendor);
  const shown = list.slice(0, 3);
  const more = list.length - shown.length;
  const facts = [
    `Verified since ${formatDate(vendor.registeredAt)}`,
    vendor.record.trades > 0 ? plural(vendor.record.trades, "co-signed delivery", "co-signed deliveries") : null,
  ].filter(Boolean) as string[];
  // Unbounded runs about 0.78em per character at weight 800; shrink long names to one line.
  const nameSize = Math.max(48, Math.min(104, Math.floor(760 / (0.78 * name.length))));

  return render(
    <Frame badge={{ text: "Verified seller", colour: C.match }}>
      <div style={{ display: "flex", alignItems: "center", gap: 52 }}>
        <Seal size={208} />
        <div style={{ display: "flex", flexDirection: "column", gap: 22, flex: 1, minWidth: 0 }}>
          <span
            style={{
              fontFamily: "Unbounded",
              fontWeight: 800,
              fontSize: nameSize,
              lineHeight: 1.02,
              letterSpacing: -2,
              textShadow: `${Math.round(nameSize * 0.06)}px ${Math.round(nameSize * 0.06)}px 0 ${C.press}`,
            }}
          >
            {name}
          </span>
          <div style={{ display: "flex", flexDirection: "column", gap: 10 }}>
            {shown.length === 0 ? (
              <span style={{ fontSize: 28, color: C.soft }}>No pages verified yet</span>
            ) : (
              shown.map((p) => (
                <div key={p.label + p.handle} style={{ display: "flex", alignItems: "baseline", gap: 14, fontSize: 30 }}>
                  <span style={{ color: C.soft, width: 150 }}>{p.label}</span>
                  <span style={{ fontWeight: 600 }}>{p.handle}</span>
                </div>
              ))
            )}
            {more > 0 && <span style={{ fontSize: 24, color: C.mute }}>and {more} more</span>}
          </div>
        </div>
      </div>
      <div style={{ display: "flex", justifyContent: "space-between", fontSize: 24, color: C.mute }}>
        <span>{facts.join(" · ")}</span>
        <span>Check before you pay</span>
      </div>
    </Frame>,
    name,
    list.map((p) => p.label + p.handle).join("") + facts.join(" · ") + "Verified sellerCheck before you payand more0123456789",
  );
}

export default async function Image({ params }: { params: Promise<{ name: string }> }) {
  const { name } = await params;
  const lookup = await vendorByName(name).catch(() => null);
  if (!lookup) return siteCard();

  const { vendor } = lookup;
  if (!vendor) return warningCard("Not a verified seller", "This link doesn't belong to a verified TrueVendor seller.");
  if (!vendor.nameCurrent) return warningCard("Seller must re-verify", `${vendor.qieName} now points to a different wallet.`);
  return verifiedCard(vendor);
}
