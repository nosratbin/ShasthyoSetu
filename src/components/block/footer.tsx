// Adapted from ObsidianUI "footer" (obsidianui.dev/r/footer.json): same structure (intro, link columns, giant wordmark),
// recoloured to DESIGN.md greens and filled with ShasthyoSetu content.
import Link from "next/link";
import { Phone } from "lucide-react";

const COLUMNS: { title: string; links: [string, string][] }[] = [
  { title: "Explore", links: [["/map", "Health map"], ["/doctors", "Doctors"], ["/icu", "ICU beds"], ["/pharmacies", "Pharmacies"], ["/medicines", "Find a medicine"], ["/blood", "Blood"]] },
  { title: "For patients", links: [["/card", "Health Card"], ["/bookings", "My bookings"], ["/records", "My records"], ["/tracker", "Health tracker"], ["/sos", "Emergency ambulance"]] },
];

export default function Footer() {
  return (
    <footer className="relative flex w-full flex-col overflow-hidden bg-ink-deep px-6 pt-20 text-white md:px-12 lg:px-24">
      <div className="relative z-10 mx-auto flex w-full max-w-6xl flex-col justify-between gap-16 pb-40 lg:flex-row lg:pb-56">
        <div className="flex max-w-md flex-col">
          <h2 className="text-3xl leading-tight font-bold md:text-4xl">Care that follows you, wherever you go.</h2>
          <p className="mt-5 leading-relaxed text-white/70">
            One Health ID for public, private, NGO and charitable care. Your records stay yours, and help is one tap away.
          </p>
          <div className="mt-8 flex flex-wrap gap-3">
            <a href="tel:999" className="inline-flex items-center gap-2 rounded-full bg-destructive px-5 py-2.5 font-semibold"><Phone className="size-4" aria-hidden /> 999</a>
            <a href="tel:16263" className="inline-flex items-center gap-2 rounded-full border border-white/25 px-5 py-2.5 font-semibold"><Phone className="size-4" aria-hidden /> 16263 Shasthyo Batayon</a>
          </div>
        </div>

        <div className="grid grid-cols-2 gap-12 lg:gap-24">
          {COLUMNS.map((c) => (
            <div key={c.title} className="flex flex-col gap-5">
              <h3 className="text-sm font-semibold text-emerald-300">{c.title}</h3>
              <ul className="flex flex-col gap-3">
                {c.links.map(([href, label]) => (
                  <li key={href}><Link href={href} className="text-white/85 transition-colors duration-200 hover:text-white">{label}</Link></li>
                ))}
              </ul>
            </div>
          ))}
        </div>
      </div>

      <div aria-hidden className="pointer-events-none absolute bottom-6 left-0 flex w-full justify-center overflow-hidden select-none">
        <p className="bg-gradient-to-b from-white/25 to-white/0 bg-clip-text text-[15vw] leading-none font-extrabold tracking-tighter whitespace-nowrap text-transparent">
          ShasthyoSetu
        </p>
      </div>

      <div className="relative z-10 mt-auto w-full pb-6 text-center text-sm text-white/50">© 2026 ShasthyoSetu · স্বাস্থ্য সেতু</div>
    </footer>
  );
}
