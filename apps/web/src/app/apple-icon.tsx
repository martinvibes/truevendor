import { ImageResponse } from "next/og";

export const size = { width: 180, height: 180 };
export const contentType = "image/png";

/** Home-screen icon: the logo on the page background, since iOS doesn't render SVG icons. */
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
          background: "#F3F5FA",
        }}
      >
        <svg width="120" height="120" viewBox="0 0 32 32">
          <path
            d="M6 4h20a4 4 0 0 1 4 4v13a4 4 0 0 1-4 4H13l-6.2 4.6A1 1 0 0 1 5 28.8V25a4 4 0 0 1-3-3.9V8a4 4 0 0 1 4-4Z"
            fill="#121A45"
          />
          <path
            d="m10 14.5 4 4 8-8"
            fill="none"
            stroke="#F3F5FA"
            strokeWidth="3"
            strokeLinecap="round"
            strokeLinejoin="round"
          />
        </svg>
      </div>
    ),
    size,
  );
}
