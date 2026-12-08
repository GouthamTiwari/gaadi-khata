import type { ReactNode } from "react";
import { OwnerProvider } from "@/components/owner/OwnerContext";
import OwnerNav from "@/components/owner/OwnerNav";

// Owner sections share one session check and one live feed (OwnerProvider), and the navigation.
export default function OwnerLayout({ children }: { children: ReactNode }) {
  return (
    <OwnerProvider>
      <div className="lg:ps-60 print:ps-0">{children}</div>
      <OwnerNav />
    </OwnerProvider>
  );
}
