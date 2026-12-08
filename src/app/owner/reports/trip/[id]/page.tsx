import TripSheetView from "@/components/owner/TripSheetView";

// One trip with every entry and its settlement, ready to print.
export default async function TripSheetPage({ params }: { params: Promise<{ id: string }> }) {
  return <TripSheetView tripId={(await params).id} />;
}
