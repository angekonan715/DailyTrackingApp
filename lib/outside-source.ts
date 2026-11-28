function aboutThePerson(message: string): boolean {
  return /\b(i|i'm|i’m|i've|i’ve|i'd|i’d|my|me|mine)\b/i.test(message);
}

interface WikiSearch {
  query?: { search?: { title?: string }[] };
}

interface WikiSummary {
  title?: string;
  extract?: string;
  content_urls?: { desktop?: { page?: string } };
}

/** A short Wikipedia summary for a general question. Empty when the question is about this person's own records. */
export async function outsideSource(question: string): Promise<string> {
  const query = question.replace(/\s+/g, " ").trim().slice(0, 140);
  if (query.length < 8 || aboutThePerson(query)) return "";
  const headers = { "User-Agent": "DailyHub/1.0 (personal notes app)", Accept: "application/json" };
  try {
    const search = await fetch(
      `https://en.wikipedia.org/w/api.php?action=query&list=search&srlimit=1&format=json&utf8=1&srsearch=${encodeURIComponent(query)}`,
      { headers, signal: AbortSignal.timeout(4000) },
    );
    if (!search.ok) return "";
    const found = (await search.json()) as WikiSearch;
    const title = found.query?.search?.[0]?.title;
    if (!title) return "";
    const summary = await fetch(`https://en.wikipedia.org/api/rest_v1/page/summary/${encodeURIComponent(title)}`, {
      headers,
      signal: AbortSignal.timeout(4000),
    });
    if (!summary.ok) return "";
    const page = (await summary.json()) as WikiSummary;
    const extract = page.extract?.replace(/\s+/g, " ").trim() ?? "";
    if (extract.length < 40) return "";
    const url = page.content_urls?.desktop?.page ?? `https://en.wikipedia.org/wiki/${encodeURIComponent(title.replace(/ /g, "_"))}`;
    return `Title: ${page.title ?? title}\nSource: Wikipedia\nURL: ${url}\nText: ${extract.slice(0, 700)}`;
  } catch {
    return "";
  }
}
