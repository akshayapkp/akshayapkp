/* Portal Websites search ranking (pure, unit-testable).
   Name matches always come before document/keyword matches, so
   searching "income" puts INCOME CERTIFICATE first instead of a
   service that merely lists an income document. Stable: equal
   ranks keep the catalogue's original order. */

export type RankableService = {
  name: string;
  ml: string;
  docs: Array<{ en: string; ml: string }>;
};

/** Lower is better; -1 = no match. */
export function serviceSearchRank(service: RankableService, query: string): number {
  const q = query.trim().toLowerCase();
  if (!q) return 0;
  const names = [service.name, service.ml].map((n) => (n || "").trim().toLowerCase()).filter(Boolean);
  if (names.some((n) => n === q)) return 0; // exact name
  if (names.some((n) => n.startsWith(q))) return 1; // name starts with query
  if (names.some((n) => n.split(/[^a-z0-9\u0D00-\u0D7F]+/i).some((w) => w.startsWith(q)))) return 2; // a word in the name starts with query
  if (names.some((n) => n.includes(q))) return 3; // name contains query
  if (service.docs.some((d) => (d.en + " " + d.ml).toLowerCase().includes(q))) return 4; // document/keyword match
  return -1;
}

export function rankServices<T extends RankableService>(services: T[], query: string, limit?: number): T[] {
  const q = query.trim().toLowerCase();
  if (!q) return limit ? services.slice(0, limit) : services.slice();
  const ranked = services
    .map((service, index) => ({ service, index, rank: serviceSearchRank(service, q) }))
    .filter((x) => x.rank >= 0)
    .sort((a, b) => a.rank - b.rank || a.index - b.index)
    .map((x) => x.service);
  return limit ? ranked.slice(0, limit) : ranked;
}
