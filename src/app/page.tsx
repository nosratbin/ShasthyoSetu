import Image from "next/image";
import Link from "next/link";
import {
  Activity, Ambulance, ArrowRight, ArrowUpRight, Baby, BedDouble, CalendarClock, Droplet, FileText, HeartPulse, House,
  MapPin, Phone, Pill, QrCode, ShieldCheck, Stethoscope, Store, UserPlus, Hospital, type LucideIcon,
} from "lucide-react";
import { SiteHeader } from "@/components/site-header";
import { CtaButton } from "@/components/cta-button";
import { Separator } from "@/components/ui/separator";
import { Badge } from "@/components/ui/badge";
import { Card } from "@/components/ui/card";
import Footer from "@/components/block/footer";

// Homepage. Layout: utility bar, hero, services grid, mission, UN SDG alignment, journey, role cards, footer.

const SERVICES: { icon: LucideIcon; title: string; href: string; tint: string }[] = [
  { icon: QrCode, title: "Health Card & QR", href: "/card", tint: "text-primary bg-accent" },
  { icon: MapPin, title: "Hospitals near you", href: "/map", tint: "text-sky-700 bg-sky-50" },
  { icon: BedDouble, title: "ICU & bed availability", href: "/icu", tint: "text-rose-700 bg-rose-50" },
  { icon: Stethoscope, title: "Find & book a doctor", href: "/doctors", tint: "text-primary bg-accent" },
  { icon: CalendarClock, title: "My bookings & payments", href: "/bookings", tint: "text-amber-700 bg-amber-50" },
  { icon: FileText, title: "Records & report explanations", href: "/records", tint: "text-violet-700 bg-violet-50" },
  { icon: Pill, title: "Medicine & mood tracker", href: "/tracker", tint: "text-rose-700 bg-rose-50" },
  { icon: Baby, title: "Pregnancy & child vaccines", href: "/tracker/family", tint: "text-pink-700 bg-pink-50" },
  { icon: Ambulance, title: "Emergency ambulance", href: "/sos", tint: "text-destructive bg-red-50" },
  { icon: Store, title: "Find & hold a medicine", href: "/medicines", tint: "text-sky-700 bg-sky-50" },
  { icon: Droplet, title: "Blood banks & donor requests", href: "/blood", tint: "text-destructive bg-red-50" },
  { icon: House, title: "Community health worker visits", href: "/chw", tint: "text-amber-700 bg-amber-50" },
];

// SDG 3 targets and their official UN indicator codes (UN SDG indicator framework); "measure" is what this app records.
const SDG = [
  {
    target: "3.8", title: "Universal health coverage",
    indicator: { code: "3.8.1", name: "Coverage of essential health services" },
    measure: "Bookings completed, ambulance minutes from request to arrival, and medicine and blood requests fulfilled near the patient.",
    features: "Doctors, hospitals and ICU beds, ambulance, medicines, blood",
  },
  {
    target: "3.1", title: "Maternal health",
    indicator: { code: "3.1.2", name: "Proportion of births attended by skilled health personnel" },
    measure: "Antenatal contacts kept against the WHO schedule of 8, and pregnancies followed by a health worker at home.",
    features: "Pregnancy tracker, community health worker visits",
  },
  {
    target: "3.b", title: "Vaccines for every child",
    indicator: { code: "3.b.1", name: "Proportion of the target population covered by all vaccines in the national programme" },
    measure: "EPI doses given on time for each registered child.",
    features: "Child vaccine schedule (Bangladesh EPI)",
  },
  {
    target: "3.4", title: "Non-communicable diseases",
    indicator: { code: "3.4.1", name: "Mortality from cardiovascular disease, cancer, diabetes or chronic respiratory disease" },
    measure: "Medicine adherence (doses taken out of doses due) and regular blood pressure and blood sugar readings.",
    features: "Medicine reminders, BP and sugar tracker, records",
  },
];

const JOURNEY: { icon: LucideIcon; title: string }[] = [
  { icon: UserPlus, title: "Create your Health ID" },
  { icon: QrCode, title: "Show your QR at reception" },
  { icon: ShieldCheck, title: "Approve who sees your records" },
  { icon: Stethoscope, title: "See your doctor" },
  { icon: Activity, title: "Track your health at home" },
  { icon: Ambulance, title: "Get help in an emergency" },
];

const ROLES = [
  {
    title: "Patients & families", sub: "For everyone", icon: HeartPulse, href: "/auth/sign-up", cta: "Create your Health ID",
    text: "One Health ID for public, private, NGO and charitable care. Your records stay yours.",
    points: ["Book doctors and keep every report in one place", "Medicine reminders, pregnancy and vaccine schedules"],
    band: "bg-primary", text2: "text-primary", dot: "bg-primary",
  },
  {
    title: "Doctors", sub: "For clinicians", icon: Stethoscope, href: "/auth/sign-in", cta: "Sign in as a doctor",
    text: "See a patient's history with their consent, write visit notes and prescriptions.",
    points: ["Chamber sessions and serial bookings", "Every record you open is logged for the patient"],
    band: "bg-orange-600", text2: "text-orange-700", dot: "bg-orange-600",
  },
  {
    title: "Hospitals & clinics", sub: "For care providers", icon: Hospital, href: "/auth/sign-in", cta: "Sign in for your hospital",
    text: "Check patients in by QR, publish beds and ICU capacity, and upload reports.",
    points: ["Today's queue with payment status", "Report uploads straight to the patient's file"],
    band: "bg-sky-700", text2: "text-sky-800", dot: "bg-sky-700",
  },
] as const;

export default function Home() {
  return (
    <>
      <div id="top" className="bg-ink-deep text-[14px] text-white">
        <div className="mx-auto flex h-10 w-full max-w-6xl items-center gap-5 px-4 sm:px-6">
          <a href="tel:999" className="inline-flex items-center gap-2 hover:underline"><Phone className="size-4" aria-hidden /> Emergency 999</a>
          <a href="tel:16263" className="inline-flex items-center gap-2 hover:underline"><Phone className="size-4" aria-hidden /> Health helpline 16263</a>
          <span className="ml-auto hidden sm:inline">স্বাস্থ্য সেতু</span>
        </div>
      </div>
      <SiteHeader />

      <main className="flex flex-1 flex-col">
        {/* The photo is the background at every size. Phones: copy on a white wash at the top, the card shows through below the
            buttons. Desktop: wash on the left, card on the right. */}
        <section aria-labelledby="hero-h" className="relative isolate overflow-hidden">
          <div className="absolute inset-0 -z-20">
            <Image src="/hero-health-card.png" alt="" fill priority sizes="100vw" className="object-cover object-[78%_center] lg:object-[70%_top]" />
          </div>
          <div aria-hidden className="absolute inset-0 -z-10 bg-[linear-gradient(180deg,rgb(255_255_255/.92)_0%,rgb(255_255_255/.8)_50%,rgb(255_255_255/.88)_100%)] lg:bg-[linear-gradient(90deg,#fff_0%,rgb(255_255_255/.97)_42%,rgb(255_255_255/.7)_52%,rgb(255_255_255/0)_66%)]" />
          <div className="mx-auto flex w-full max-w-6xl flex-col justify-center px-4 py-10 sm:px-6 sm:py-14 lg:min-h-[44rem] lg:py-16">
            <div className="max-w-3xl">
              <div className="flex items-center gap-3">
                <Image src="/logo.svg" alt="" width={68} height={48} priority />
                <p className="font-[family-name:var(--font-hind)] text-xl font-semibold text-ink-deep">স্বাস্থ্য সেতু</p>
              </div>
              <Separator className="my-4 max-w-md bg-hairline sm:my-6" />
              <h1 id="hero-h" className="text-[clamp(2.25rem,1.1rem+5vw,4.5rem)] leading-[0.95] font-extrabold tracking-tight text-primary uppercase">ShasthyoSetu</h1>
              <p className="mt-4 text-2xl font-bold tracking-tight text-ink-deep sm:text-3xl">Track. Care. Connect.</p>
              <p className="mt-3 max-w-lg text-lg text-ink-deep/80 sm:text-xl">One Health ID for public, private, NGO and charitable care in Bangladesh.</p>
              <p className="mt-6 inline-flex items-center gap-2 font-semibold text-ink-deep sm:mt-8">
                <MapPin className="size-5 text-primary" aria-hidden /> Now serving Mirpur-10, Dhaka
              </p>
              <div className="mt-6 grid max-w-xl gap-3 sm:grid-cols-2">
                <Chip icon={ShieldCheck} over="Your consent" text="Nobody reads your records unless you agree" />
                <Chip icon={Ambulance} over="Emergency" text="Nearest ambulance and ICU bed in one tap" />
              </div>
              <div className="mt-8 flex flex-wrap gap-3">
                <CtaButton href="/auth/sign-up">Create Health ID</CtaButton>
                <CtaButton href="/map">Find a hospital</CtaButton>
                <CtaButton href="/sos" className="bg-destructive">Ambulance</CtaButton>
              </div>
            </div>
          </div>
        </section>

        {/* Services */}
        <section aria-labelledby="services-h" className="bg-secondary px-4 py-20 sm:px-6">
          <h2 id="services-h" className="text-center text-4xl font-bold">{SERVICES.length} services in one place</h2>
          <span aria-hidden className="mx-auto mt-3 block h-1 w-12 rounded-full bg-primary" />
          <ul className="mx-auto mt-12 grid w-full max-w-6xl gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {SERVICES.map((s, i) => (
              <li key={s.href}>
                <Link href={s.href} className="group block h-full rounded-xl focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-ring">
                  <Card className="h-full gap-4 p-5 transition-shadow group-hover:shadow-md">
                    <div className="flex items-center gap-3">
                      <span className={`grid size-10 shrink-0 place-items-center rounded-xl ${s.tint}`}><s.icon className="size-5" aria-hidden /></span>
                      <span className="font-semibold">{s.title}</span>
                      <span className="ml-auto font-mono text-sm text-muted-foreground">{String(i + 1).padStart(3, "0")}</span>
                    </div>
                    <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary">
                      Open <ArrowRight className="size-4 transition-transform group-hover:translate-x-0.5" aria-hidden />
                    </span>
                  </Card>
                </Link>
              </li>
            ))}
          </ul>
        </section>

        {/* Mission */}
        <section aria-labelledby="mission-h" className="px-4 py-20 sm:px-6">
          <h2 id="mission-h" className="text-center text-4xl font-bold">Why ShasthyoSetu</h2>
          <div className="mx-auto mt-10 grid w-full max-w-6xl gap-6 lg:grid-cols-[1fr_1.2fr]">
            <div className="grid content-center gap-4 rounded-3xl bg-ink-deep p-8 text-white">
              <p className="text-sm font-semibold tracking-[0.18em] text-white/70">IN BANGLADESH TODAY</p>
              <p className="text-2xl leading-snug">Patients carry paper files from hospital to hospital, search for ICU beds by phone, and lose track of medicines at home.</p>
            </div>
            <figure className="rounded-3xl border border-hairline bg-white p-8 shadow-sm">
              <p aria-hidden className="text-5xl leading-none font-extrabold text-amber-500">&ldquo;</p>
              <blockquote className="mt-2 text-xl leading-relaxed">
                Healthcare should begin at home and follow you wherever you go: one ID, your records with your consent, and help one tap away when it matters most.
              </blockquote>
              <figcaption className="mt-6 text-sm font-semibold text-primary">OUR MISSION</figcaption>
            </figure>
          </div>
          <div className="mx-auto mt-6 grid w-full max-w-6xl gap-6 md:grid-cols-3">
            <Pillar title="Track" text="Medicines, blood pressure, sugar, pregnancy and children's vaccines in one place." />
            <Pillar title="Care" text="Find doctors and hospitals by distance, beds and ICU, and book a serial without queuing." />
            <Pillar title="Connect" text="Share your history with the doctor treating you, for as long as you choose, and see every access." />
          </div>
        </section>

        {/* UN SDG alignment */}
        <section aria-labelledby="sdg-h" className="bg-secondary px-4 py-20 sm:px-6">
          <h2 id="sdg-h" className="text-center text-4xl font-bold">UN SDG alignment</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-lg text-muted-foreground">
            ShasthyoSetu works toward SDG 3, Good health and well-being. Each feature maps to a UN target and its official indicator,
            and records a measure of its own that shows its contribution.
          </p>
          <ul className="mx-auto mt-12 grid w-full max-w-6xl gap-4 md:grid-cols-2">
            {SDG.map((t) => (
              <li key={t.target}>
                <Card className="h-full gap-3 p-6">
                  <div className="flex items-center gap-3">
                    <span className="grid size-12 shrink-0 place-items-center rounded-xl bg-primary font-bold text-primary-foreground tabular-nums">{t.target}</span>
                    <span className="text-lg font-semibold">{t.title}</span>
                  </div>
                  <p className="text-[15px]"><span className="font-semibold">UN indicator {t.indicator.code}:</span> {t.indicator.name}</p>
                  <p className="text-[15px] text-muted-foreground"><span className="font-semibold text-foreground">ShasthyoSetu measures:</span> {t.measure}</p>
                  <p className="mt-auto text-sm text-primary">{t.features}</p>
                </Card>
              </li>
            ))}
          </ul>
        </section>

        {/* Journey */}
        <section aria-labelledby="journey-h" className="px-4 py-20 sm:px-6">
          <Badge variant="secondary" className="mx-auto flex w-fit bg-accent text-primary">Step by step</Badge>
          <h2 id="journey-h" className="mt-4 text-center text-4xl font-bold">How ShasthyoSetu works</h2>
          <p className="mx-auto mt-3 max-w-2xl text-center text-lg text-muted-foreground">From your first sign-up to a hospital visit and care at home.</p>
          <ol className="relative mx-auto mt-14 grid w-full max-w-6xl grid-cols-2 gap-y-10 sm:grid-cols-3 lg:grid-cols-6">
            <span aria-hidden className="absolute top-7 right-[8%] left-[8%] hidden h-0.5 bg-gradient-to-r from-accent via-primary/40 to-accent lg:block" />
            {JOURNEY.map((j, i) => (
              <li key={j.title} className="relative flex flex-col items-center text-center">
                <span className="grid size-14 place-items-center rounded-full border-2 border-primary bg-white text-primary"><j.icon className="size-6" aria-hidden /></span>
                <span className="mt-3 font-mono text-sm font-semibold text-primary">{String(i + 1).padStart(2, "0")}</span>
                <span className="mt-1 max-w-36 text-[15px] font-semibold">{j.title}</span>
              </li>
            ))}
          </ol>
        </section>

        {/* Roles */}
        <section aria-labelledby="roles-h" className="bg-secondary px-4 py-20 sm:px-6">
          <h2 id="roles-h" className="text-center text-4xl font-bold">Choose how you <span className="text-primary">use ShasthyoSetu</span></h2>
          <ul className="mx-auto mt-12 grid w-full max-w-6xl gap-6 md:grid-cols-3">
            {ROLES.map((r) => (
              <li key={r.title} className="relative flex flex-col overflow-hidden rounded-3xl border border-hairline bg-white shadow-sm">
                <div className={`${r.band} flex items-center gap-4 p-6 pb-10 text-white [clip-path:polygon(0_0,100%_0,100%_80%,0_100%)]`}>
                  <span className="grid size-14 place-items-center rounded-full border-2 border-white/60"><r.icon className="size-6" aria-hidden /></span>
                  <div>
                    <h3 className="text-xl font-bold">{r.title}</h3>
                    <p className="text-sm text-white/85">{r.sub}</p>
                  </div>
                </div>
                <div className="flex flex-1 flex-col gap-4 p-6 pt-2">
                  <p className="text-muted-foreground">{r.text}</p>
                  <ul className="grid gap-2 text-[15px]">
                    {r.points.map((p) => (
                      <li key={p} className="flex gap-2"><span aria-hidden className={`mt-2 size-1.5 shrink-0 rounded-full ${r.dot}`} />{p}</li>
                    ))}
                  </ul>
                  <Link href={r.href} className={`mt-auto inline-flex items-center gap-2 pt-2 text-sm font-bold tracking-wide uppercase ${r.text2} hover:underline`}>
                    {r.cta} <ArrowUpRight className="size-4" aria-hidden />
                  </Link>
                </div>
              </li>
            ))}
          </ul>
        </section>
      </main>

      <Footer />
    </>
  );
}

function Chip({ icon: Icon, over, text }: { icon: LucideIcon; over: string; text: string }) {
  return (
    <div className="flex items-center gap-3 rounded-2xl border border-hairline bg-white/90 p-4 shadow-sm backdrop-blur">
      <span className="grid size-10 shrink-0 place-items-center rounded-full bg-accent text-primary"><Icon className="size-5" aria-hidden /></span>
      <div>
        <p className="text-xs font-semibold text-muted-foreground">{over}</p>
        <p className="text-sm font-semibold leading-tight">{text}</p>
      </div>
    </div>
  );
}

function Pillar({ title, text }: { title: string; text: string }) {
  return (
    <div className="rounded-2xl border border-hairline bg-white p-6 shadow-sm">
      <p aria-hidden className="text-3xl leading-none font-extrabold text-amber-500">&ldquo;</p>
      <h3 className="mt-2 text-lg font-bold text-primary">{title}</h3>
      <p className="mt-2 text-muted-foreground">{text}</p>
    </div>
  );
}

