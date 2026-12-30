// Buy Here Pay Here is its own section: its own top bar and no AI Customer Management sidebar.
import LoansShell from "@/components/loans/LoansShell";

export default function LoansLayout({ children }: { children: React.ReactNode }) {
  return <LoansShell>{children}</LoansShell>;
}
