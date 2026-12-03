import Link from "next/link";
import { Button } from "@/components/ui/button";

export default function Home() {
  return (
    <main className="flex flex-1 flex-col">
      <section className="flex flex-col items-center px-6 pt-24 pb-20 text-center">
        <p className="text-sm font-semibold text-primary">স্বাস্থ্য সেতু</p>
        <h1 className="mt-3 max-w-3xl text-5xl leading-[1.07] sm:text-6xl">ShasthyoSetu</h1>
        <p className="mt-4 max-w-xl text-xl text-muted-foreground">
          Track. Care. Connect. One Health ID for public, private, NGO and charitable care in Bangladesh.
        </p>
        <div className="mt-8 flex flex-wrap justify-center gap-3">
          <Button size="lg" className="h-11 rounded-full px-6" render={<Link href="/auth/sign-up" />}>Create your Health ID</Button>
          <Button size="lg" variant="outline" className="h-11 rounded-full px-6" render={<Link href="/auth/sign-in" />}>Sign in</Button>
        </div>
      </section>

      <section aria-label="Emergency numbers" className="bg-ink-deep px-6 py-10 text-center text-white">
        <h2 className="text-2xl">In an emergency</h2>
        <p className="mt-2 text-white/80">Call before you search. These numbers are free and work from any phone.</p>
        <div className="mt-6 flex flex-wrap justify-center gap-3">
          <a href="tel:999" className="rounded-full bg-destructive px-6 py-3 font-semibold">999 · National emergency</a>
          <a href="tel:16263" className="rounded-full bg-white px-6 py-3 font-semibold text-ink-deep">16263 · Shasthyo Batayon</a>
        </div>
      </section>
    </main>
  );
}
