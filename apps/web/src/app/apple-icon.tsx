import { ImageResponse } from "next/og";

import { LOGO_PATH, LOGO_VIEWBOX } from "@/components/Logo";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon: the gold seal on the counter's navy, since iOS doesn't render SVG icons. */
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
        <svg width="118" height="118" viewBox={LOGO_VIEWBOX}>
          <path d={LOGO_PATH} fill="#F4C061" />
        </svg>
      </div>
    ),
    size,
  );
}
