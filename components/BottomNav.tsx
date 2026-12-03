"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const tabs = [
  { href: "/today", label: "Today", icon: TodayIcon },
  { href: "/workouts", label: "Move", icon: MoveIcon },
  { href: "/books", label: "Read", icon: ReadIcon },
  { href: "/notes", label: "Notes", icon: NotesIcon },
  { href: "/summary", label: "Summary", icon: SummaryIcon },
];

export default function BottomNav() {
  const pathname = usePathname();

  return (
    <nav
      className="fixed bottom-0 inset-x-0 border-t border-[#eadfce] bg-background/95 backdrop-blur dark:border-[#3a322b]"
      style={{ paddingBottom: "env(safe-area-inset-bottom)" }}
    >
      <ul className="mx-auto grid max-w-xl grid-cols-5">
        {tabs.map((tab) => {
          const active = pathname.startsWith(tab.href);
          const Icon = tab.icon;
          return (
            <li key={tab.href}>
              <Link
                href={tab.href}
                className={`flex min-h-14 flex-col items-center justify-center gap-1 px-1 py-2 text-[11px] tracking-wide ${
                  active ? "font-semibold text-foreground" : "text-muted"
                }`}
              >
                <Icon active={active} />
                {tab.label}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

function TodayIcon({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <rect x="4" y="5" width="16" height="15" rx="2" stroke="currentColor" strokeWidth={active ? 2 : 1.6} />
      <path d="M8 3.5v3M16 3.5v3M4 10h16" stroke="currentColor" strokeWidth={active ? 2 : 1.6} strokeLinecap="round" />
    </svg>
  );
}

function MoveIcon({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <circle cx="12" cy="5" r="2" stroke="currentColor" strokeWidth={active ? 2 : 1.6} />
      <path d="M8 22l2.2-7.2L8 11l4-2 4 2-2.2 3.8L16 22" stroke="currentColor" strokeWidth={active ? 2 : 1.6} strokeLinejoin="round" />
    </svg>
  );
}

function ReadIcon({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M12 6.5C10 5 6.5 4.5 4 5.2V19c2.5-.7 6-.2 8 1.3 2-1.5 5.5-2 8-1.3V5.2C17.5 4.5 14 5 12 6.5Z" stroke="currentColor" strokeWidth={active ? 2 : 1.6} strokeLinejoin="round" />
      <path d="M12 6.5V20.3" stroke="currentColor" strokeWidth={active ? 2 : 1.6} />
    </svg>
  );
}

function SummaryIcon({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M5 19V10M10 19V5M15 19v-7M20 19V8" stroke="currentColor" strokeWidth={active ? 2 : 1.6} strokeLinecap="round" />
    </svg>
  );
}

function NotesIcon({ active }: { active: boolean }) {
  return (
    <svg width="22" height="22" viewBox="0 0 24 24" fill="none" aria-hidden>
      <path d="M7 3.5h8l4 4V20a1.5 1.5 0 0 1-1.5 1.5h-10.5A1.5 1.5 0 0 1 5.5 20V5A1.5 1.5 0 0 1 7 3.5Z" stroke="currentColor" strokeWidth={active ? 2 : 1.6} strokeLinejoin="round" />
      <path d="M15 3.5V8h4.5M8.5 12.5h7M8.5 16h5" stroke="currentColor" strokeWidth={active ? 2 : 1.6} strokeLinecap="round" />
    </svg>
  );
}
