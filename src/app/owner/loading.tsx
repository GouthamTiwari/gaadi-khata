import { Spinner } from "@/components/ui";

// Shown the moment an owner tab is tapped, until its page arrives (the tab bar stays).
export default function OwnerLoading() {
  return (
    <div className="flex min-h-dvh items-center justify-center text-gk-subtle" aria-busy="true">
      <Spinner size={28} />
    </div>
  );
}
