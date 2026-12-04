"use client";

import Link from "next/link";
import { useEffect, useState, useSyncExternalStore } from "react";
import type { Book, DailySteps, ReadingSession, Task, Workout } from "@/types";
import PageHeader from "@/components/PageHeader";
import SetupNotice from "@/components/SetupNotice";
import WeeklyInsight from "@/components/summary/WeeklyInsight";
import CoachSheet from "@/components/summary/CoachSheet";
import FamilyBoard from "@/components/summary/FamilyBoard";
import { createClient } from "@/lib/supabase/client";
import { isSupabaseConfigured } from "@/lib/supabase/env";
import { addDays, dayStreak, parseDayKey, startOfWeek, toDayKey } from "@/lib/dates";
import { subscribeLocalDay } from "@/lib/local-day";
import DailyQuote from "@/components/summary/DailyQuote";
import { pagesLeft, percentComplete } from "@/lib/books";
import {
  activeDayStreak,
  formatDistance,
  formatMinutes,
  normalizeWorkout,
  totalsBetween,
  type DistanceUnit,
} from "@/lib/workouts";

const UNIT_KEY = "daily-hub-distance-unit";

function subscribeUnit(onChange: () => void) {
  window.addEventListener("storage", onChange);
  return () => window.removeEventListener("storage", onChange);
}

function readUnit(): DistanceUnit {
  return localStorage.getItem(UNIT_KEY) === "mi" ? "mi" : "km";
}

function friendlyError(message: string): string {
  if (/relation|schema cache|does not exist/i.test(message)) {
    return "A table is missing. In Supabase, open the SQL Editor and run supabase/migrations/0001_init.sql.";
  }
  if (/jwt|not authenticated|invalid claim/i.test(message)) return "Your session expired. Sign in again.";
  return message;
}

interface Snapshot {
  tasks: Pick<Task, "task_date" | "done">[];
  workouts: Workout[];
  steps: DailySteps[];
  books: Pick<Book, "id" | "title" | "status" | "total_pages" | "current_page">[];
  sessions: Pick<ReadingSession, "day">[];
}

async function fetchSnapshot(weekStart: string, weekEnd: string): Promise<Snapshot> {
  const supabase = createClient();
  const [tasks, workouts, steps, books, sessions] = await Promise.all([
    supabase.from("tasks").select("task_date, done").order("task_date", { ascending: false }).limit(2000),
    supabase
      .from("workouts")
      .select("id, user_id, started_at, type, duration_min, distance_km, calories, avg_heart_rate, notes, source, created_at")
      .order("started_at", { ascending: false })
      .limit(1000),
    supabase.from("daily_steps").select("user_id, day, steps").gte("day", weekStart).lt("day", weekEnd),
    supabase.from("books").select("id, title, status, total_pages, current_page").eq("status", "reading"),
    supabase.from("reading_sessions").select("day").order("day", { ascending: false }).limit(2000),
  ]);
  const error = tasks.error ?? workouts.error ?? steps.error ?? books.error ?? sessions.error;
  if (error) throw error;
  return {
    tasks: (tasks.data ?? []) as Snapshot["tasks"],
    workouts: ((workouts.data ?? []) as Workout[]).map(normalizeWorkout),
    steps: (steps.data ?? []) as DailySteps[],
    books: ((books.data ?? []) as Snapshot["books"]).map((book) => ({
      ...book,
      total_pages: Number(book.total_pages),
      current_page: Number(book.current_page),
    })),
    sessions: (sessions.data ?? []) as Snapshot["sessions"],
  };
}

function errorText(error: unknown): string {
  if (error && typeof error === "object" && "message" in error) return friendlyError(String(error.message));
  return "Could not load your summary.";
}

export default function SummaryBoard() {
  if (!isSupabaseConfigured()) {
    return (
      <>
        <PageHeader title="Summary" />
        <SetupNotice />
      </>
    );
  }
  return <SummaryScreen />;
}

function SummaryScreen() {
  const todayKey = useSyncExternalStore(subscribeLocalDay, toDayKey, () => "");
  const unit = useSyncExternalStore(subscribeUnit, readUnit, () => "km" as DistanceUnit);
  const [data, setData] = useState<Snapshot | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [asking, setAsking] = useState(false);

  const weekStart = todayKey ? toDayKey(startOfWeek(parseDayKey(todayKey))) : "";
  const weekEnd = weekStart ? toDayKey(addDays(parseDayKey(weekStart), 7)) : "";
  const lastWeekStart = weekStart ? toDayKey(addDays(parseDayKey(weekStart), -7)) : "";

  useEffect(() => {
    if (!weekStart || !weekEnd) return;
    let cancelled = false;
    async function run() {
      try {
        const snapshot = await fetchSnapshot(weekStart, weekEnd);
        if (cancelled) return;
        setData(snapshot);
        setError(null);
      } catch (loadError) {
        if (cancelled) return;
        setError(errorText(loadError));
      } finally {
        if (!cancelled) setLoading(false);
      }
    }
    void run();
    return () => {
      cancelled = true;
    };
  }, [weekStart, weekEnd]);

  const todayTasks = data?.tasks.filter((task) => task.task_date === todayKey) ?? [];
  const todayDone = todayTasks.filter((task) => task.done).length;
  const todayPercent = todayTasks.length === 0 ? 0 : Math.round((todayDone / todayTasks.length) * 100);
  const thisWeek = data
    ? totalsBetween(data.workouts, parseDayKey(weekStart), parseDayKey(weekEnd))
    : null;
  const lastWeek = data
    ? totalsBetween(data.workouts, parseDayKey(lastWeekStart), parseDayKey(weekStart))
    : null;
  const stepTotal = data?.steps.reduce((sum, row) => sum + Number(row.steps), 0) ?? 0;
  const todaySteps = data?.steps.find((row) => row.day === todayKey)?.steps;
  const reading = data?.books ?? [];
  const todayDate = todayKey ? parseDayKey(todayKey) : null;

  return (
    <div
      className="-mx-4 -mt-6 -mb-28 min-h-dvh bg-[#fbf7f0] px-6 pb-36 pt-[max(2.5rem,calc(env(safe-area-inset-top)+1.25rem))] text-[#241c16] dark:bg-[#141210] dark:text-[#f4ecdf]"
      style={pageType}
    >
      <header className="mb-2 text-center">
        <p className="text-[11px] uppercase tracking-[0.28em] text-[#8a7764] dark:text-[#cbbba6]">Daily Hub</p>
        <h1 className="mt-2 text-4xl font-normal tracking-tight">Summary</h1>
      </header>
      {todayKey ? <DailyQuote today={todayKey} quiet embedded /> : null}
      {error ? (
        <p role="alert" className={`${panel} mt-4 text-sm text-red-700 dark:text-red-300`}>
          {error}
        </p>
      ) : null}
      {loading ? (
        <div className="mt-4 space-y-3">
          <div className={`${panel} h-24 animate-pulse`} />
          <div className={`${panel} h-24 animate-pulse`} />
          <div className={`${panel} h-24 animate-pulse`} />
        </div>
      ) : data && thisWeek && lastWeek && todayDate ? (
        <div className="mt-2 space-y-3">
          <section className={section}>
            <h2 className={heading}>Today</h2>
            {todayTasks.length === 0 ? (
              <p className={body}>No to-dos today.</p>
            ) : (
              <>
                <p className={body}>
                  {todayDone} of {todayTasks.length} done
                </p>
                <div className="mt-3 h-0.5 overflow-hidden bg-[#e6d9c8] dark:bg-[#3a322b]">
                  <div className="h-full bg-[#5c4632] dark:bg-[#e7d3b0]" style={{ width: `${todayPercent}%` }} />
                </div>
              </>
            )}
          </section>

          <section className={section}>
            <h2 className={heading}>Workouts</h2>
            <p className={body}>
              This week: {formatMinutes(thisWeek.minutes)} · {thisWeek.count} workouts ·{" "}
              {formatDistance(thisWeek.distanceKm, unit)}
            </p>
            <p className={`${body} text-[#6b5e51] dark:text-[#cbbba6]`}>
              Last week: {formatMinutes(lastWeek.minutes)} · {lastWeek.count} workouts ·{" "}
              {formatDistance(lastWeek.distanceKm, unit)}
            </p>
          </section>

          <section className={section}>
            <h2 className={heading}>Steps</h2>
            {data.steps.length === 0 ? (
              <p className={body}>
                No steps this week.{" "}
                <Link href="/workouts/import" className="underline decoration-[#cbbfaa] underline-offset-4">
                  Import a Samsung step file
                </Link>
              </p>
            ) : (
              <p className={body}>
                {stepTotal.toLocaleString()} this week
                {todaySteps == null ? "" : ` · ${Number(todaySteps).toLocaleString()} today`}
              </p>
            )}
          </section>

          <section className={section}>
            <h2 className={heading}>Books in progress</h2>
            {reading.length === 0 ? (
              <p className={body}>No book is marked Reading.</p>
            ) : (
              <ul className="mt-3 space-y-3">
                {reading.map((book) => (
                  <li key={book.id} className="text-base leading-7">
                    <span>{book.title}</span>
                    <span className="text-[#6b5e51] dark:text-[#cbbba6]">
                      {" "}
                      · {pagesLeft(book)} pages left · {percentComplete(book)}%
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </section>

          <section className={section}>
            <h2 className={heading}>Steadiness</h2>
            <div className="mt-4 grid grid-cols-3 gap-3 text-center">
              <Streak
                label="To-do days"
                value={dayStreak(
                  data.tasks.filter((task) => task.done).map((task) => task.task_date),
                  todayDate,
                )}
              />
              <Streak label="Active days" value={activeDayStreak(data.workouts, todayDate)} />
              <Streak
                label="Reading days"
                value={dayStreak(
                  data.sessions.map((session) => session.day),
                  todayDate,
                )}
              />
            </div>
          </section>
        </div>
      ) : null}
      {todayKey ? (
        <div className="mt-6 font-sans">
          <FamilyBoard todayKey={todayKey} />
        </div>
      ) : null}
      <div className="mt-6 flex items-center justify-between text-sm">
        <Link href="/progress" className="min-h-11 underline decoration-[#cbbfaa] underline-offset-4">
          Progress and family
        </Link>
        {todayKey ? (
          <button type="button" onClick={() => setAsking(true)} className="min-h-11 text-muted">
            Ask
          </button>
        ) : null}
      </div>
      {todayKey ? <WeeklyInsight today={todayKey} /> : null}
      {todayKey ? <CoachSheet today={todayKey} open={asking} onClose={() => setAsking(false)} /> : null}
    </div>
  );
}

const pageType = {
  fontFamily: '"Iowan Old Style", Palatino, "Palatino Linotype", "Book Antiqua", Georgia, serif',
} as const;

const panel =
  "rounded-2xl bg-[#fffdf8] px-5 py-5 ring-1 ring-[#eadfce] dark:bg-[#221e1a] dark:ring-[#3a322b]";
const section = panel;
const heading = "text-xl font-normal";
const body = "mt-2 text-base leading-7";

function Streak({ label, value }: { label: string; value: number }) {
  return (
    <div>
      <p className="text-3xl font-normal">{value}</p>
      <p className="mt-1 text-[11px] uppercase tracking-[0.14em] text-[#8a7764] dark:text-[#cbbba6]">{label}</p>
    </div>
  );
}
