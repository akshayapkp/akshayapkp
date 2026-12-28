import { getActiveFestival } from "@/app/lib/festivalFeed";

// Active festival depends on today's date (IST), so the route itself is
// dynamic; the underlying calendar feeds are cached for a week.
export const dynamic = "force-dynamic";

export async function GET() {
  const { active, sources } = await getActiveFestival();
  return Response.json(
    { active, sources },
    {
      headers: {
        // Browsers/CDN may reuse for an hour; theme changes at most daily.
        "cache-control": "public, max-age=3600, stale-while-revalidate=86400",
      },
    },
  );
}
