"use client";

import { useEffect, useState } from "react";
import { CloudSun, Coins, Landmark } from "lucide-react";
import {
  formatInr,
  formatRateDate,
  type HomepageRates,
} from "@/lib/homepage-rates-core";
import styles from "./HomeRates.module.css";

/* Customer-homepage-only Gold / Currency / Weather strip (2026-12-31).
 * Data: /api/homepage-rates (free key-less sources, server-cached).
 * Renders nothing while loading, when admin turned it off, or when
 * every source is down — the homepage never breaks over rates. */

export default function HomeRates({ previewRates }: { previewRates?: HomepageRates }) {
  const [rates, setRates] = useState<HomepageRates | null>(previewRates ?? null);

  useEffect(() => {
    if (previewRates) return;
    let cancelled = false;
    fetch("/api/homepage-rates")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!cancelled && data?.settings?.enabled !== false && data?.rates) {
          setRates(data.rates as HomepageRates);
        }
      })
      .catch(() => { /* hide gracefully */ });
    return () => { cancelled = true; };
  }, [previewRates]);

  if (!rates || (!rates.gold && !rates.currency && !rates.weather)) return null;
  const { gold, currency, weather } = rates;

  return (
    <section className={styles.section} aria-label="ഇന്നത്തെ നിരക്കുകൾ">
      <div className={styles.container}>
        <div className={styles.heading}>
          <span>ഇന്നത്തെ നിരക്കുകൾ</span>
          <h2>സ്വർണം · കറൻസി · കാലാവസ്ഥ</h2>
        </div>
        <div className={styles.grid}>
          {gold && (
            <article className={`${styles.card} ${styles.goldCard}`}>
              <header><Coins size={20} /><h3>സ്വർണം (22 കാരറ്റ്)</h3></header>
              <div className={styles.bigRow}>
                <div><small>1 ഗ്രാം</small><strong>{formatInr(gold.perGram22k)}</strong></div>
                <div><small>1 പവൻ (8 ഗ്രാം)</small><strong>{formatInr(gold.perPavan22k)}</strong></div>
              </div>
              <p className={styles.note}>
                {gold.kind === "board"
                  ? `കേരള ബോർഡ് നിരക്ക്${gold.date ? " · " + formatRateDate(gold.date) : ""}`
                  : `ഏകദേശ നിരക്ക് (അന്താരാഷ്ട്ര വില അടിസ്ഥാനമാക്കി)${gold.date ? " · " + formatRateDate(gold.date) : ""} — കടയിലെ ബോർഡ് നിരക്കിൽ ചെറിയ വ്യത്യാസം ഉണ്ടാകാം`}
              </p>
            </article>
          )}
          {currency && (
            <article className={styles.card}>
              <header><Landmark size={20} /><h3>കറൻസി നിരക്ക്</h3></header>
              <ul className={styles.currencyList}>
                {currency.rates.map((r) => (
                  <li key={r.code}>
                    <span>{r.labelMl} <em>{r.code}</em></span>
                    <strong>{formatInr(r.inr, 2)}</strong>
                  </li>
                ))}
              </ul>
              <p className={styles.note}>
                1 യൂണിറ്റിന് രൂപയിൽ{currency.date ? " · " + formatRateDate(currency.date) : ""} · ബാങ്ക്/എക്സ്ചേഞ്ച് നിരക്കിൽ ചെറിയ വ്യത്യാസം ഉണ്ടാകാം
              </p>
            </article>
          )}
          {weather && (
            <article className={styles.card}>
              <header><CloudSun size={20} /><h3>കാലാവസ്ഥ · പൂക്കിപ്പറമ്പ്</h3></header>
              <div className={styles.bigRow}>
                <div><small>താപനില</small><strong>{weather.tempC}°C</strong></div>
                <div><small>ഇന്ന്</small><strong className={styles.condition}>{weather.conditionMl}</strong></div>
              </div>
              {weather.rainChance !== null && (
                <p className={styles.rain}>
                  🌧️ ഇന്ന് മഴയ്ക്ക് സാധ്യത: <strong>{weather.rainChance}%</strong>
                  {weather.rainChance >= 70 ? " — കുട കരുതുക!" : ""}
                </p>
              )}
              <p className={styles.note}>Open-Meteo കാലാവസ്ഥാ വിവരം</p>
            </article>
          )}
        </div>
      </div>
    </section>
  );
}
