import type { Metadata, Viewport } from "next";
import { Inter } from "next/font/google";
import "@/components/fin/fin.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export const metadata: Metadata = {
  title: { default: "Auto One Motors", template: "%s · Auto One Motors" },
  manifest: "/portal/manifest.webmanifest",
  robots: { index: false, follow: false },
  appleWebApp: { capable: true, title: "Auto One Pay", statusBarStyle: "default" },
  icons: { icon: "/portal/icon?s=192", apple: "/portal/icon?s=192" },
};
export const viewport: Viewport = { width: "device-width", initialScale: 1, viewportFit: "cover", themeColor: "#f6f7f9" };

export default function PortalLayout({ children }: { children: React.ReactNode }) {
  return <div className={`${inter.variable} fin min-h-dvh bg-[var(--f-bg)]`}>{children}</div>;
}
