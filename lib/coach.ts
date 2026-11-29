import { addDays, dayStreak, parseDayKey, startOfWeek, toDayKey } from "@/lib/dates";

/** gpt-4o-mini list prices, rounded up so the cap is conservative. */
const INPUT_USD_PER_MILLION = 0.2;
const OUTPUT_USD_PER_MILLION = 0.8;

export const COACH_MODEL = "gpt-4o-mini";
export const MONTHLY_CAP_CENTS = 500;
const FALLBACK_CENTS = 1;

export function isDayKey(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = parseDayKey(value);
  return toDayKey(date) === value;
}

export function weekStartKey(today: string): string {
  return toDayKey(startOfWeek(parseDayKey(today)));
}

export function monthKey(today: string): string {
  return today.slice(0, 7);
}

export function nextWeekKey(weekStart: string): string {
  return toDayKey(addDays(parseDayKey(weekStart), 7));
}

/** Estimated cents for one coach call. Missing token counts bill a flat 1 cent. */
export function estimateCents(inputTokens: number | null, outputTokens: number | null): number {
  if (inputTokens == null || outputTokens == null) return FALLBACK_CENTS;
  const dollars =
    (inputTokens / 1_000_000) * INPUT_USD_PER_MILLION +
    (outputTokens / 1_000_000) * OUTPUT_USD_PER_MILLION;
  return Math.max(0.0001, Math.round(dollars * 100 * 10_000) / 10_000);
}

export interface CoachInsight {
  summary: string;
  recommendations: string[];
  tips: string[];
  /** True only for coaching written from this person's logged activity. */
  personal: boolean;
}

function lineText(item: unknown): string {
  if (typeof item === "string") return item.trim();
  if (item && typeof item === "object") {
    const record = item as { text?: unknown; tip?: unknown; recommendation?: unknown };
    const text = record.text ?? record.tip ?? record.recommendation;
    if (typeof text === "string") return text.trim();
  }
  return "";
}

function cleanLines(value: unknown, limit: number, max: number): string[] {
  const items = Array.isArray(value) ? value : typeof value === "string" ? [value] : [];
  return items
    .map(lineText)
    .filter(Boolean)
    .slice(0, limit)
    .map((item) => item.slice(0, max));
}

function asText(value: unknown, max: number): string {
  if (typeof value === "string") return value.trim().slice(0, max);
  if (Array.isArray(value)) return cleanLines(value, 4, max).join(" ").slice(0, max);
  return "";
}

export function parseTips(content: string): string[] | null {
  return parseCoach(content)?.tips ?? null;
}

/** Accepts a legacy tip list or the fuller coach object. */
export function parseCoach(content: string): CoachInsight | null {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  const start = trimmed.indexOf("{");
  const end = trimmed.lastIndexOf("}");
  const body = start >= 0 && end > start ? trimmed.slice(start, end + 1) : trimmed;
  let value: unknown;
  try {
    value = JSON.parse(body);
  } catch {
    return null;
  }
  return readStoredInsight(value);
}

export function readStoredInsight(value: unknown): CoachInsight | null {
  if (Array.isArray(value)) {
    const tips = cleanLines(value, 3, 180);
    return tips.length === 3 ? { summary: "", recommendations: [], tips, personal: false } : null;
  }
  if (!value || typeof value !== "object") return null;
  const record = value as {
    summary?: unknown;
    recommendations?: unknown;
    next?: unknown;
    tips?: unknown;
    keep?: unknown;
    personal?: unknown;
  };
  const tips = cleanLines(record.tips ?? record.keep, 3, 180);
  const recommendations = cleanLines(record.recommendations ?? record.next, 3, 200);
  const summary = asText(record.summary, 400);
  if (!summary && recommendations.length === 0 && tips.length === 0) return null;
  return {
    summary,
    recommendations,
    tips,
    personal: record.personal === true,
  };
}

export function insightIsComplete(insight: CoachInsight): boolean {
  return insight.summary.length > 0 && insight.recommendations.length > 0 && insight.tips.length > 0;
}

/** A saved week counts only when the coaching was written from this person's log. */
export function insightIsPersonal(insight: CoachInsight): boolean {
  return insight.personal && insightIsComplete(insight);
}

export function parseQuote(content: string): { quote: string; author: string } | null {
  const trimmed = content.trim().replace(/^```(?:json)?\s*/i, "").replace(/```$/, "").trim();
  let value: unknown;
  try {
    value = JSON.parse(trimmed);
  } catch {
    return null;
  }
  if (!value || typeof value !== "object") return null;
  const quoteText = "quote" in value && typeof value.quote === "string" ? value.quote.trim().slice(0, 180) : "";
  const author =
    "author" in value && typeof value.author === "string" && value.author.trim()
      ? value.author.trim().replace(/\s+/g, " ").slice(0, 40)
      : "";
  const quote = (author
    ? quoteText.replace(new RegExp(`\\s*[—–-]\\s*${author.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*$`, "i"), "")
    : quoteText
  )
    .replace(/^["“]|["”]$/g, "")
    .trim();
  if (quote.length < 8 || author.length < 2 || /^daily hub$/i.test(author)) return null;
  return { quote, author };
}

export interface WeekBriefInput {
  today: string;
  tasksDone: number;
  tasksTotal: number;
  workoutCount: number;
  workoutMinutes: number;
  distanceKm: number;
  steps: number | null;
  pagesRead: number;
  readingDays: number;
  todoStreak: number;
  activeStreak: number;
  readingStreak: number;
  books: { title: string; pagesLeft: number }[];
  hobbies: string[];
  openTasks: string[];
  workoutTypes: string[];
}

export function buildWeekBrief(input: WeekBriefInput): string {
  const bookLine =
    input.books.length === 0
      ? "No books in progress."
      : input.books
          .slice(0, 6)
          .map((book) => `${book.title} (${book.pagesLeft} pages left)`)
          .join("; ");
  const steps =
    input.steps == null ? "no step data this week" : `${input.steps} steps this week`;
  return [
    `Week containing ${input.today}.`,
    `To-dos: ${input.tasksDone} of ${input.tasksTotal} done. To-do streak: ${input.todoStreak} days.`,
    `Workouts: ${input.workoutCount}, ${Math.round(input.workoutMinutes)} minutes, ${input.distanceKm.toFixed(1)} km. Active streak: ${input.activeStreak} days.`,
    `Steps: ${steps}.`,
    `Reading: ${input.pagesRead} pages on ${input.readingDays} days. Reading streak: ${input.readingStreak} days.`,
    `Books in progress: ${bookLine}`,
    input.openTasks.length > 0 ? `Still open this week: ${input.openTasks.slice(0, 8).join("; ")}.` : "No open to-dos left this week.",
    input.workoutTypes.length > 0 ? `Workout types this week: ${input.workoutTypes.join(", ")}.` : "No workouts logged this week.",
    input.hobbies.length > 0 ? `Hobbies: ${input.hobbies.slice(0, 12).join(", ")}.` : "",
  ]
    .filter(Boolean)
    .join("\n");
}

export function streakEnding(days: Iterable<string>, today: string): number {
  return dayStreak(days, parseDayKey(today));
}

export function isTimeZone(value: string): boolean {
  if (!value || value.length > 80) return false;
  try {
    Intl.DateTimeFormat("en-CA", { timeZone: value }).format();
    return true;
  } catch {
    return false;
  }
}

/** Calendar day of an instant in an IANA timezone, as YYYY-MM-DD. */
export function dayKeyInZone(iso: string, timeZone: string): string {
  return new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).format(new Date(iso));
}
