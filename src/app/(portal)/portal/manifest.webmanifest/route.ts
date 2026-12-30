export const dynamic = "force-static";
export function GET() {
  return Response.json({
    name: "Auto One Motors Payments", short_name: "Auto One Pay", description: "View your balance, payments and receipts.",
    start_url: "/", scope: "/", display: "standalone", orientation: "portrait", background_color: "#f6f7f9", theme_color: "#f6f7f9",
    icons: [{ src: "/portal/icon?s=192", sizes: "192x192", type: "image/png", purpose: "any" }, { src: "/portal/icon?s=512", sizes: "512x512", type: "image/png", purpose: "any" }],
  }, { headers: { "content-type": "application/manifest+json" } });
}
