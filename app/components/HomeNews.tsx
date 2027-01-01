"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowRight, Newspaper } from "lucide-react";
import { relativeTimeMl, type NewsItem } from "@/lib/news-core";
import NewsCard from "./NewsCard";
import { useNowTick } from "./useKeralaToday";
import styles from "./HomeNews.module.css";

// Homepage "ഇന്നത്തെ വാർത്തകൾ" entry: card + latest 3 headlines with
// updated time, linking to the full public /news page.
export default function HomeNews() {
  const now = useNowTick();
  const [items, setItems] = useState<NewsItem[]>([]);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  const [loaded, setLoaded] = useState(false);

  useEffect(() => {
    let cancelled = false;
    fetch("/api/news", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (cancelled) return;
        if (Array.isArray(data?.items)) setItems(data.items);
        setUpdatedAt(data?.updated_at ?? null);
        setLoaded(true);
      })
      .catch(() => { if (!cancelled) setLoaded(true); });
    return () => { cancelled = true; };
  }, []);

  return (
    <section id="news" className={styles.section}>
      <div className={styles.container}>
        <div className={styles.entryCard}>
          <div className={styles.entryIcon}><Newspaper size={26} /></div>
          <div className={styles.entryText}>
            <span className={styles.eyebrow}>
              24 മണിക്കൂർ updates{updatedAt ? ` · അവസാന update ${relativeTimeMl(updatedAt, now)}` : ""}
            </span>
            <h2>ഇന്നത്തെ വാർത്തകൾ</h2>
            <p>കേരളത്തിലെയും നാട്ടിലെയും പ്രധാന വാർത്തകൾ വലിയ അക്ഷരത്തിൽ വായിക്കാം, കേൾക്കുകയും ചെയ്യാം.</p>
          </div>
          <Link href="/news" className={styles.entryBtn}>
            എല്ലാ വാർത്തകളും കാണൂ <ArrowRight size={16} />
          </Link>
        </div>
        {items.length ? (
          <div className={styles.grid}>
            {items.slice(0, 3).map((item) => <NewsCard key={item.id} item={item} now={now} />)}
          </div>
        ) : loaded ? (
          <p className={styles.empty}>പുതിയ വാർത്തകൾ ഉടൻ വരും. ദിവസം 4 തവണ update ചെയ്യും.</p>
        ) : null}
      </div>
    </section>
  );
}
