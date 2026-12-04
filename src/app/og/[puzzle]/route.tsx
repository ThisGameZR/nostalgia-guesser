import { ImageResponse } from "next/og";

export const size = { width: 1200, height: 630 };

/**
 * Unfurl card for shared links. Every puzzle gets its own URL so a link dropped
 * in Discord or iMessage renders as a dated card rather than a generic one.
 *
 * Satori only ships the fonts it is given, so this card sticks to plain Latin
 * text and draws its logo mark with divs rather than glyphs.
 */
export async function GET(
  _request: Request,
  { params }: { params: Promise<{ puzzle: string }> },
) {
  const { puzzle } = await params;
  const puzzleNumber = Number(puzzle.replace(/\D/g, "")) || null;

  const ink = "#15110d";
  const paper = "#eee3cb";
  const amber = "#f2b84b";
  const muted = "#b0a48d";

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          alignItems: "center",
          justifyContent: "space-between",
          padding: "64px 80px",
          background: `radial-gradient(ellipse at 20% 0%, #2a2014 0%, ${ink} 65%)`,
          color: "#f1e8d6",
          fontFamily: "serif",
        }}
      >
        <div style={{ display: "flex", flexDirection: "column", width: 600 }}>
          <div style={{ display: "flex", alignItems: "center", gap: 14, fontSize: 30, color: muted }}>
            <div
              style={{
                display: "flex",
                width: 38,
                height: 28,
                border: `3px solid ${amber}`,
                borderRadius: 3,
                padding: 4,
              }}
            >
              <div style={{ display: "flex", width: "100%", height: "100%", background: amber }} />
            </div>
            <div style={{ display: "flex", color: "#f1e8d6", fontWeight: 700 }}>NostalgiaGuessr</div>
            {puzzleNumber !== null && <div style={{ display: "flex" }}>{`No. ${puzzleNumber}`}</div>}
          </div>

          <div
            style={{
              display: "flex",
              flexDirection: "column",
              marginTop: 56,
              fontSize: 84,
              fontWeight: 700,
              lineHeight: 1.02,
              letterSpacing: -2,
            }}
          >
            <div style={{ display: "flex" }}>Five photographs.</div>
            <div style={{ display: "flex", color: amber, fontStyle: "italic" }}>Name the years.</div>
          </div>

          <div style={{ display: "flex", marginTop: 36, fontSize: 28, color: muted, lineHeight: 1.35 }}>
            Narrow your window for a bigger score. Miss it and you bust.
          </div>
        </div>

        <div
          style={{
            display: "flex",
            flexDirection: "column",
            width: 380,
            background: paper,
            padding: "26px 26px 22px",
            transform: "rotate(3deg)",
            boxShadow: "0 30px 60px rgba(0,0,0,0.7)",
          }}
        >
          <div
            style={{
              display: "flex",
              height: 270,
              background: "#1a1510",
              alignItems: "center",
              justifyContent: "center",
              fontSize: 150,
              color: amber,
              fontWeight: 700,
            }}
          >
            ?
          </div>
          <div style={{ display: "flex", flexDirection: "column", marginTop: 22 }}>
            <div style={{ display: "flex", height: 26, position: "relative" }}>
              <div
                style={{
                  position: "absolute",
                  top: 0,
                  left: "30%",
                  width: "24%",
                  height: 26,
                  background: "rgba(224,72,44,0.35)",
                  border: "2px solid #e0482c",
                }}
              />
            </div>
            <div
              style={{
                display: "flex",
                justifyContent: "space-between",
                fontSize: 22,
                color: "#2b2219",
                marginTop: 8,
              }}
            >
              <div style={{ display: "flex" }}>1970</div>
              <div style={{ display: "flex" }}>2025</div>
            </div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
