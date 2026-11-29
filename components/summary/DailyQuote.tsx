"use client";

import { useEffect, useState } from "react";
import { useLocalDay } from "@/lib/local-day";

const serif = '"Iowan Old Style", Palatino, "Palatino Linotype", "Book Antiqua", Georgia, serif';

export default function DailyQuote({
  today,
  quiet = false,
  embedded = false,
  className = "",
}: {
  today: string;
  quiet?: boolean;
  embedded?: boolean;
  className?: string;
}) {
  const [quote, setQuote] = useState<string | null>(null);
  const [author, setAuthor] = useState<string | null>(null);
  const [note, setNote] = useState<string | null>(null);
  const localToday = useLocalDay();
  const day = localToday || today;

  useEffect(() => {
    if (!day) return;
    let cancelled = false;
    async function run() {
      try {
        const params = new URLSearchParams({
          today: day,
          timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        });
        const loaded = await fetch(`/api/daily-quote?${params}`, { cache: "no-store" });
        const body = (await loaded.json()) as { quote?: string | null; author?: string | null; error?: string };
        if (cancelled) return;
        if (loaded.status === 503) {
          if (!quiet) setNote(body.error ?? null);
          return;
        }
        if (typeof body.quote === "string" && body.quote) {
          setQuote(body.quote);
          setAuthor(typeof body.author === "string" ? body.author : null);
          return;
        }
        const created = await fetch("/api/daily-quote", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({
            today: day,
            timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
          }),
        });
        const next = (await created.json()) as {
          quote?: string | null;
          author?: string | null;
          code?: string;
          error?: string;
        };
        if (cancelled) return;
        if (typeof next.quote === "string" && next.quote) {
          setQuote(next.quote);
          setAuthor(typeof next.author === "string" ? next.author : null);
          return;
        }
        if (quiet || next.code === "missing_key" || next.code === "needs_server") return;
        setNote(next.error ?? null);
      } catch {
        if (!cancelled && !quiet) setNote("The daily quote did not load.");
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [day, quiet]);

  if (!quote) {
    return note ? (
      <p className="text-sm text-[#7a6a58]" style={{ fontFamily: serif }}>
        {note}
      </p>
    ) : null;
  }

  const frame = embedded
    ? "mt-4 rounded-2xl bg-[#fffdf8] px-6 py-8 text-center ring-1 ring-[#eadfce] dark:bg-[#221e1a] dark:ring-[#3a322b]"
    : "-mx-4 bg-[#fbf7f0] px-8 py-10 text-center text-[#241c16] dark:bg-[#141210] dark:text-[#f4ecdf]";

  return (
    <section className={`${frame} ${className}`.trim()} style={{ fontFamily: serif }}>
      <p className="text-[11px] uppercase tracking-[0.28em] text-[#8a7764] dark:text-[#cbbba6]">For today</p>
      <p className="mx-auto mt-5 max-w-[24rem] text-[1.35rem] leading-9">“{quote}”</p>
      {author ? <p className="mt-5 text-base italic text-[#5c5146] dark:text-[#d9cbb8]">— {author}</p> : null}
    </section>
  );
}
