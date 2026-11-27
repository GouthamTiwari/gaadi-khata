import Link from "next/link";

// Home: pick a role. Both links are big tap targets (>= 48 px) with English + Hindi labels.
const roles = [
  { href: "/driver", label: "Driver / ड्राइवर", hint: "Speak your spends / बोलकर खर्चा लिखें" },
  { href: "/owner", label: "Owner / मालिक", hint: "See the ledger / हिसाब देखें" },
] as const;

export default function Home() {
  return (
    <main className="mx-auto flex min-h-dvh w-full max-w-md flex-col justify-center gap-8 px-4 py-10">
      <header className="text-center">
        <h1 className="text-4xl font-bold">Gaadi Khata / गाड़ी खाता</h1>
        <p className="mt-3 text-lg text-neutral-700">
          Speak a spend, the owner gets the ledger. / बोलिए, हिसाब तैयार।
        </p>
      </header>
      <nav aria-label="Choose role / भूमिका चुनें" className="flex flex-col gap-4">
        {roles.map((role) => (
          <Link
            key={role.href}
            href={role.href}
            className="flex min-h-24 flex-col items-center justify-center rounded-2xl bg-neutral-900 px-6 py-5 text-center text-white focus:outline-none focus-visible:ring-4 focus-visible:ring-amber-400 active:bg-neutral-700"
          >
            <span className="text-2xl font-semibold">{role.label}</span>
            <span className="mt-1 text-base text-neutral-300">{role.hint}</span>
          </Link>
        ))}
      </nav>
    </main>
  );
}
