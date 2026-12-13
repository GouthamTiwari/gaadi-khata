import { Spinner } from "@/components/ui";

// Shown the moment a link is tapped, until the next page arrives.
export default function Loading() {
  return (
    <div className="flex min-h-dvh items-center justify-center text-gk-subtle" aria-busy="true">
      <Spinner size={28} />
    </div>
  );
}
