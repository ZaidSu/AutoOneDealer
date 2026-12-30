// The app icon (stand-in until the official logo file is added to public/ and used here).
import { ImageResponse } from "next/og";
import type { NextRequest } from "next/server";

export async function GET(req: NextRequest) {
  const s = req.nextUrl.searchParams.get("s") === "512" ? 512 : 192;
  return new ImageResponse(
    (
      <div style={{ width: "100%", height: "100%", display: "flex", alignItems: "center", justifyContent: "center", background: "#c62832", color: "#fff", fontSize: s * 0.42, fontWeight: 700, letterSpacing: -2 }}>AO</div>
    ),
    { width: s, height: s, headers: { "cache-control": "public, max-age=86400" } },
  );
}
