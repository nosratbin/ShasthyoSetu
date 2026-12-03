import Link from "next/link";

const NAV = [
  { href: "/doctors", label: "Doctors" },
  { href: "/map", label: "Map" },
  { href: "/icu", label: "ICU beds" },
  { href: "/pharmacies", label: "Pharmacies" },
  { href: "/donors", label: "Blood donors" },
] as const;

export function SiteHeader() {
  return (
    <header className="sticky top-0 z-[1000] border-b border-hairline bg-background/90 backdrop-blur">
      <div className="mx-auto flex h-16 w-full max-w-6xl items-center gap-4 px-4 sm:px-6">
        <Link href="/" className="font-semibold text-ink-deep">
          ShasthyoSetu <span className="font-normal text-muted-foreground">· স্বাস্থ্য সেতু</span>
        </Link>
        <nav aria-label="Directory" className="ml-auto hidden gap-1 md:flex">
          {NAV.map((n) => (
            <Link key={n.href} href={n.href} className="rounded-full px-3 py-2 text-[15px] hover:bg-accent">{n.label}</Link>
          ))}
        </nav>
        <a href="tel:999" className="ml-auto rounded-full bg-destructive px-4 py-2 text-[15px] font-semibold text-white md:ml-2">Call 999</a>
      </div>
      <nav aria-label="Directory" className="flex gap-1 overflow-x-auto px-3 pb-2 md:hidden">
        {NAV.map((n) => (
          <Link key={n.href} href={n.href} className="shrink-0 rounded-full border border-hairline px-3 py-1.5 text-[15px]">{n.label}</Link>
        ))}
      </nav>
    </header>
  );
}

/** Shown on every page that displays seeded, fictional data. */
export function DemoNotice({ children }: { children?: React.ReactNode }) {
  return (
    <p className="rounded-xl border border-amber-300 bg-amber-50 px-4 py-3 text-[15px] text-amber-950">
      <strong>Demo data.</strong> These Mirpur-10 places, phone numbers and figures are fictional, for demonstration only. {children}
    </p>
  );
}
