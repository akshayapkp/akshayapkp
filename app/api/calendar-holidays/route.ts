import { getFestivalSources } from "@/app/lib/festivalFeed";
import { holidaysFromFeedEvents, mergeHolidays } from "@/lib/malayalam-calendar";

// Automatic Kerala holidays for the dashboard Malayalam calendar.
// Reuses the site's existing cached calendar feeds (calendar.armid.in
// primary, officeholidays.com Kerala secondary — see festivalFeed.ts),
// maps known holiday names to Malayalam, and returns them for the
// client to merge over its built-in Gazette list. On feed failure this
// returns an empty list and the calendar uses the built-in fallback —
// never fake holidays.
export const dynamic = "force-dynamic";

export async function GET() {
  const sources = await getFestivalSources().catch(() => []);
  // officeholidays follows the Kerala Gazette, so it wins on conflicts;
  // the Malayalam-calendar feed fills gaps (e.g. New Year, Onam days).
  const ordered = [...sources].sort((a, b) =>
    a.name.includes("officeholidays") ? -1 : b.name.includes("officeholidays") ? 1 : 0,
  );
  let holidays = holidaysFromFeedEvents([]);
  for (const source of ordered) {
    holidays = mergeHolidays(holidays, holidaysFromFeedEvents(source.events));
  }
  return Response.json(
    { holidays, sources: sources.map((s) => s.name) },
    {
      headers: {
        "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    },
  );
}
