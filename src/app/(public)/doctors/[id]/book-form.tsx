"use client";
import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";

type Session = { id: string; label: string; place: string; mode: "in_person" | "tele"; seatsLeft: number };

export function BookForm({ sessions }: { sessions: Session[] }) {
  const router = useRouter();
  const [error, setError] = useState("");
  const [busy, setBusy] = useState(false);

  const submit = async (form: FormData) => {
    setBusy(true); setError("");
    const res = await fetch("/api/v1/appointments", {
      method: "POST", headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ sessionId: form.get("sessionId"), reason: form.get("reason") || undefined }),
    });
    if (res.status === 401) {
      router.push(`/auth/sign-in?redirectTo=${encodeURIComponent(location.pathname)}`);
      return;
    }
    const body = await res.json().catch(() => ({}));
    if (!res.ok) { setError(body.error ?? "Booking failed"); setBusy(false); return; }
    router.push(`/bookings/${body.id}`);
  };

  return (
    <form action={submit} className="mt-4 grid gap-5">
      <fieldset className="grid gap-3">
        <legend className="sr-only">Session</legend>
        {sessions.map((s, i) => (
          <label key={s.id} className={`flex min-h-14 cursor-pointer items-start gap-4 rounded-2xl border p-4 has-checked:border-primary has-checked:bg-accent ${s.seatsLeft ? "border-hairline" : "cursor-not-allowed opacity-60"}`}>
            <input type="radio" name="sessionId" value={s.id} required disabled={!s.seatsLeft}
              defaultChecked={i === sessions.findIndex((x) => x.seatsLeft > 0)} className="mt-1 size-5" />
            <span>
              <span className="block text-lg font-semibold">{s.label}</span>
              <span className="block text-muted-foreground">{s.mode === "tele" ? "Video call (link sent before the session)" : s.place}</span>
              <span className={`block text-[15px] ${s.seatsLeft ? "text-primary" : "text-destructive"}`}>{s.seatsLeft ? `${s.seatsLeft} serials left` : "Full"}</span>
            </span>
          </label>
        ))}
      </fieldset>
      <label className="flex min-w-0 flex-col gap-2 font-semibold">
        Reason for visit <span className="text-sm font-normal text-muted-foreground">Optional. Only the doctor sees it.</span>
        <Textarea name="reason" maxLength={300} rows={3} className="text-base font-normal" />
      </label>
      <div className="flex flex-wrap items-center gap-4">
        <Button type="submit" disabled={busy} className="h-12 rounded-full px-8 text-base">{busy ? "Booking…" : "Book serial"}</Button>
        <p className="text-muted-foreground">You pay after booking (online or at the counter).</p>
      </div>
      {error && <p role="alert" className="text-destructive">{error}</p>}
    </form>
  );
}
