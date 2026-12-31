"use client";

import { useEffect, useState } from "react";
import { CloudSun, Coins } from "lucide-react";
import {
  formatInr,
  formatRateDate,
  type HomepageRates,
} from "@/lib/homepage-rates-core";
import styles from "./HomeRates.module.css";

/* Customer-homepage-only Gold / Currency / Weather — COMPACT strip
 * (2026-12-31, Irfan: not big, must not spoil the homepage design).
 * One slim row of chips; scrolls sideways on small screens.
 * Data: /api/homepage-rates (free key-less sources, server-cached).
 * Renders nothing while loading, when admin turned it off, or when
 * every source is down — the homepage never breaks over rates. */

export default function HomeRates({ previewRates }: { previewRates?: HomepageRates }) {
  const [rates, setRates] = useState<HomepageRates | null>(previewRates ?? null);

  useEffect(() => {
    if (previewRates) return;
    let cancelled = false;
    const load = () => {
      fetch("/api/homepage-rates")
        .then((r) => (r.ok ? r.json() : null))
        .then((data) => {
          if (!cancelled && data?.settings?.enabled !== false && data?.rates) {
            setRates(data.rates as HomepageRates);
          }
        })
        .catch(() => { /* keep last shown rates */ });
    };
    load();
    /* Keep an open homepage fresh: weather cache is 30 min server-side. */
    const timer = setInterval(load, 30 * 60 * 1000);
    return () => { cancelled = true; clearInterval(timer); };
  }, [previewRates]);

  if (!rates || (!rates.gold && !rates.currency && !rates.weather)) return null;
  const { gold, currency, weather } = rates;

  return (
    <section className={styles.section} aria-label="ഇന്നത്തെ നിരക്കുകൾ">
      <div className={styles.container}>
        <div className={styles.strip}>
          {gold && (
            <span
              className={`${styles.chip} ${styles.goldChip}`}
              title={`സ്വർണം (22 കാരറ്റ്) — ${gold.kind === "board"
                ? `കേരള ബോർഡ് നിരക്ക്${gold.date ? " · " + formatRateDate(gold.date) : ""}`
                : `ഏകദേശ നിരക്ക് (അന്താരാഷ്ട്ര വില അടിസ്ഥാനമാക്കി)${gold.date ? " · " + formatRateDate(gold.date) : ""} — കടയിലെ ബോർഡ് നിരക്കിൽ ചെറിയ വ്യത്യാസം ഉണ്ടാകാം`}`}
            >
              <Coins size={14} aria-hidden />
              <span className={styles.label}>സ്വർണം</span>
              <strong>{formatInr(gold.perGram22k)}/ഗ്രാം</strong>
              <span className={styles.sep}>·</span>
              <strong>പവൻ {formatInr(gold.perPavan22k)}</strong>
              <em>22K · {gold.kind === "board" ? "ബോർഡ് നിരക്ക്" : "ഏകദേശം"}</em>
            </span>
          )}
          {currency && currency.rates.map((r) => (
            <span
              key={r.code}
              className={styles.chip}
              title={`${r.labelMl} 1 = ${formatInr(r.inr, 2)}${currency.date ? " · " + formatRateDate(currency.date) : ""} · ബാങ്ക്/എക്സ്ചേഞ്ച് നിരക്കിൽ ചെറിയ വ്യത്യാസം ഉണ്ടാകാം`}
            >
              <span className={styles.label}>{r.code}</span>
              <strong>{formatInr(r.inr, 2)}</strong>
            </span>
          ))}
          {weather && (
            <span className={styles.chip} title="കാലാവസ്ഥ · പൂക്കിപ്പറമ്പ് (Open-Meteo)">
              <CloudSun size={14} aria-hidden />
              <strong>{weather.tempC}°C</strong>
              <span>{weather.conditionMl}</span>
              {weather.rainChance !== null && (
                <span>· മഴ {weather.rainChance}%{weather.rainChance >= 70 ? " ☂️" : ""}</span>
              )}
            </span>
          )}
        </div>
      </div>
    </section>
  );
}
