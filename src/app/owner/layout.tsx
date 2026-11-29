import type { ReactNode } from "react";
import { OwnerProvider } from "@/components/owner/OwnerContext";
import OwnerTabs from "@/components/owner/OwnerTabs";

// Owner tabs share one session check and one 5 s poll (OwnerProvider), and the tab bar.
export default function OwnerLayout({ children }: { children: ReactNode }) {
  return (
    <OwnerProvider>
      {children}
      <OwnerTabs />
    </OwnerProvider>
  );
}
