// The Auto One Finance section: its own frame (sidebar + header) and its own scoped design system.
import { Inter } from "next/font/google";
import FinShell from "@/components/fin/FinShell";
import "@/components/fin/fin.css";

const inter = Inter({ subsets: ["latin"], variable: "--font-inter", display: "swap" });

export default function FinanceLayout({ children }: { children: React.ReactNode }) {
  return <div className={inter.variable}><FinShell>{children}</FinShell></div>;
}
