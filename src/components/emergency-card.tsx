// Shown when typed text matches an emergency phrase (docs/ARCHITECTURE.md §7). Real national numbers only.
export function EmergencyCard({ title = "This sounds like an emergency. Get help now." }: { title?: string }) {
  return (
    <div role="alert" className="grid gap-3 rounded-2xl border-2 border-destructive p-5">
      <p className="text-lg font-semibold">{title}</p>
      <div className="flex flex-wrap gap-3">
        <a href="tel:999" className="rounded-full bg-destructive px-6 py-3 text-lg font-semibold text-white">Call 999</a>
        <a href="tel:16263" className="rounded-full border border-hairline px-6 py-3 text-lg font-semibold">16263 Shasthyo Batayon</a>
      </div>
    </div>
  );
}
