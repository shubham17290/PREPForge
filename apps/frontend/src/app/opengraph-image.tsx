import { ImageResponse } from "next/og";

export const alt = "PREPForge — GATE CS & IT preparation, built on real PYQs";
export const size = { width: 1200, height: 630 };
export const contentType = "image/png";

// Monochrome social card matching the Resend-style UI (black, white, grey).
export default function OpengraphImage() {
  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          background: "#000",
          color: "#fff",
          padding: "72px 80px",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 20 }}>
          <div
            style={{
              width: 64,
              height: 64,
              borderRadius: 14,
              border: "3px solid #3F3F3F",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 28,
              fontWeight: 700,
            }}
          >
            PF
          </div>
          <div style={{ fontSize: 34, fontWeight: 600, letterSpacing: -1 }}>PREPForge</div>
        </div>
        <div style={{ display: "flex", flexDirection: "column", gap: 24 }}>
          <div style={{ fontSize: 72, fontWeight: 700, letterSpacing: -3, lineHeight: 1.05 }}>
            GATE CS &amp; IT preparation, built on real PYQs.
          </div>
          <div style={{ fontSize: 30, color: "#A3A3A3" }}>
            Topic-wise PYQs · official negative marking · timed mocks · analytics
          </div>
        </div>
      </div>
    ),
    size,
  );
}
