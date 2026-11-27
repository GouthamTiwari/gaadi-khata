import type { Metadata } from "next";
import DriverScreen from "@/components/driver/DriverScreen";

export const metadata: Metadata = {
  title: "Driver / ड्राइवर · Gaadi Khata",
  description: "Speak a spend; it goes into the truck's ledger.",
};

// Server shell; the screen itself is a client component (mic, speech, typing).
export default function DriverPage() {
  return <DriverScreen />;
}
