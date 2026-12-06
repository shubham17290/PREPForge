"use client";

// Last-resort boundary for errors in the root layout itself. It replaces the
// whole document, so it cannot rely on globals.css or providers — styles are inline.
export default function GlobalError({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  return (
    <html lang="en">
      <body
        style={{
          margin: 0,
          minHeight: "100dvh",
          display: "flex",
          alignItems: "center",
          justifyContent: "center",
          background: "#000",
          color: "#fff",
          fontFamily: "Inter, -apple-system, Segoe UI, Roboto, Arial, sans-serif",
          textAlign: "center",
          padding: 24,
        }}
      >
        <div role="alert" style={{ maxWidth: 420 }}>
          <h1 style={{ fontSize: 24, fontWeight: 600, letterSpacing: "-0.02em", margin: 0 }}>
            PREPForge couldn&apos;t load
          </h1>
          <p style={{ color: "#A3A3A3", fontSize: 14, marginTop: 8 }}>
            An unexpected error occurred. Please try again.
          </p>
          {error.digest && (
            <p style={{ color: "#828282", fontSize: 12, fontFamily: "monospace" }}>
              Reference: {error.digest}
            </p>
          )}
          <button
            type="button"
            onClick={reset}
            style={{
              marginTop: 20,
              minHeight: 40,
              padding: "0 16px",
              borderRadius: 8,
              border: "1px solid #fff",
              background: "#fff",
              color: "#000",
              fontWeight: 500,
              cursor: "pointer",
            }}
          >
            Try again
          </button>
        </div>
      </body>
    </html>
  );
}
