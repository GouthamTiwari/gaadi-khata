import type { Metadata } from "next";
import OwnerScreen from "@/components/owner/OwnerScreen";

export const metadata: Metadata = {
  title: "Owner / मालिक · Gaadi Khata",
  description: "Truck balances, the ledger and flagged spends.",
};

// Server shell; the screen is a client component that polls the API every 5 s.
export default function OwnerPage() {
  return <OwnerScreen />;
}
