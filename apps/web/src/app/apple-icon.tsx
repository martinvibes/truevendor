import { ImageResponse } from "next/og";

import { LOGO_ON_NAVY, LogoMark } from "@/components/Logo";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon: the mark on the counter's navy, since iOS doesn't render SVG icons. */
export default function AppleIcon() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#0E1524",
        }}
      >
        <LogoMark size={136} colors={LOGO_ON_NAVY} />
      </div>
    ),
    size,
  );
}
