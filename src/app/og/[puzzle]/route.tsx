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

  return new ImageResponse(
    (
      <div
        style={{
          width: "100%",
          height: "100%",
          display: "flex",
          flexDirection: "column",
          justifyContent: "space-between",
          padding: 72,
          background: "linear-gradient(135deg, #14051f 0%, #0a0912 55%, #06171c 100%)",
          color: "#f5f2ea",
          fontFamily: "sans-serif",
        }}
      >
        <div style={{ display: "flex", alignItems: "center", gap: 18, fontSize: 34 }}>
          <div style={{ display: "flex", gap: 6 }}>
            <div style={{ width: 14, height: 34, borderRadius: 4, background: "#ff3d81" }} />
            <div style={{ width: 14, height: 34, borderRadius: 4, background: "#ffc857" }} />
            <div style={{ width: 14, height: 34, borderRadius: 4, background: "#34e0d8" }} />
          </div>
          <div style={{ display: "flex", fontWeight: 700 }}>NostalgiaGuessr</div>
          {puzzleNumber !== null && (
            <div style={{ display: "flex", color: "#9b93b4" }}>{`#${puzzleNumber}`}</div>
          )}
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 22 }}>
          <div
            style={{
              display: "flex",
              fontSize: 82,
              fontWeight: 700,
              lineHeight: 1.05,
              letterSpacing: -2,
            }}
          >
            What year did it actually land?
          </div>
          <div style={{ display: "flex", fontSize: 32, color: "#9b93b4", maxWidth: 860 }}>
            Slide a window of years around each item. Narrower window, bigger score. Miss it and
            you bust.
          </div>
        </div>

        <div style={{ display: "flex", flexDirection: "column", gap: 18 }}>
          <div
            style={{
              display: "flex",
              height: 18,
              borderRadius: 999,
              background: "#1d192c",
              position: "relative",
            }}
          >
            <div
              style={{
                position: "absolute",
                left: "34%",
                width: "20%",
                height: 18,
                borderRadius: 999,
                background: "linear-gradient(90deg, #ff3d81, #34e0d8)",
              }}
            />
          </div>
          <div
            style={{
              display: "flex",
              justifyContent: "space-between",
              fontSize: 28,
              color: "#9b93b4",
            }}
          >
            <div style={{ display: "flex" }}>1970</div>
            <div style={{ display: "flex" }}>2025</div>
          </div>
        </div>
      </div>
    ),
    size,
  );
}
