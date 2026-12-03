"use client";

import Link from "next/link";
import { useSyncExternalStore } from "react";
import GoalBoard from "@/components/goals/GoalBoard";
import FamilyBoard from "@/components/summary/FamilyBoard";
import { ALL_GOAL_METRICS } from "@/lib/goals";
import { subscribeLocalDay } from "@/lib/local-day";
import { toDayKey } from "@/lib/dates";

export default function ProgressBoard() {
  const todayKey = useSyncExternalStore(subscribeLocalDay, toDayKey, () => "");
  return (
    <div className="reading">
      <Link href="/summary" className="inline-flex min-h-12 items-center text-sm text-muted">
        Summary
      </Link>
      <h1 className="mt-2 text-4xl font-normal tracking-tight">Progress</h1>
      <p className="mt-2 text-sm text-muted">Goals and family, kept off the weekly page.</p>
      <div className="mt-6 font-sans">
        <GoalBoard metrics={ALL_GOAL_METRICS} charts />
        {todayKey ? <FamilyBoard todayKey={todayKey} /> : null}
      </div>
    </div>
  );
}
