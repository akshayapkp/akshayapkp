"use client";

/* Free-API homepage cards (2027-01-01): PSC gazette, deadlines with
 * countdown, weather-warning banner, fuel/LPG, train/PNR official
 * check, lottery (default OFF), IFSC/RTO lookup, bank holidays,
 * mandi prices. Compact grid under the rates strip; every card
 * renders only when admin toggle is ON and fresh data exists —
 * stale/unavailable hides the card (server enforces freshness).
 * PNR is never stored or sent to our server: the button opens the
 * official Indian Railways enquiry. */

import { useEffect, useState } from "react";
import {
  Banknote, CalendarClock, CloudRainWind, Fuel, Landmark, Search,
  Sprout, Ticket, TrainFront,
} from "lucide-react";
import {
  countdownLabelMl, isValidIfsc, isValidPnr, isValidTrainNo, lookupRto,
  type FreeApiSettings,
} from "@/lib/free-api-core";
import styles from "./FreeApiHome.module.css";

interface PublicData {
  settings: FreeApiSettings;
  psc: { gazettes: { title: string; date: string; url: string }[]; source: string } | null;
  weatherWarning: { warning: string; source: string } | null;
  mandi: { rows: { commodity: string; market: string; modalPrice: number }[]; source: string } | null;
  bankHolidays: { holidays: { date: string; name: string }[]; source: string } | null;
  fuel: { petrol: number | null; diesel: number | null; lpg: number | null; place: string; date: string; source: string } | null;
  lottery: { drawName: string; date: string; firstPrizeNumber: string; firstPrizeAmount?: string; source: string } | null;
  deadlines: { id: string; title: string; category: string; lastDate: string; daysLeft: number; link?: string }[];
}

const fmtDate = (d: string) => {
  const t = Date.parse(`${d}T00:00:00+05:30`);
  return Number.isFinite(t)
    ? new Intl.DateTimeFormat("ml-IN", { day: "numeric", month: "short", timeZone: "Asia/Kolkata" }).format(t)
    : d;
};

export default function FreeApiHome() {
  const [data, setData] = useState<PublicData | null>(null);
  const [filter, setFilter] = useState("എല്ലാം");
  const [trainInput, setTrainInput] = useState("");
  const [trainMsg, setTrainMsg] = useState("");
  const [lotteryInput, setLotteryInput] = useState("");
  const [lotteryMsg, setLotteryMsg] = useState("");
  const [lookupInput, setLookupInput] = useState("");
  const [lookupMsg, setLookupMsg] = useState("");

  useEffect(() => {
    let cancelled = false;
    fetch("/api/free-api")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => { if (!cancelled && j) setData(j as PublicData); })
      .catch(() => { /* homepage never breaks over this */ });
    return () => { cancelled = true; };
  }, []);

  if (!data) return null;
  const s = data.settings;
  const deadlines = filter === "എല്ലാം" ? data.deadlines : data.deadlines.filter((d) => d.category === filter);
  const categories = ["എല്ലാം", ...Array.from(new Set(data.deadlines.map((d) => d.category)))];
  const hasCards = Boolean(
    (s.psc && data.psc) || (s.deadlines && data.deadlines.length) || (s.fuel && data.fuel) ||
    s.train || (s.lottery && data.lottery) || s.ifscRto ||
    (s.bankHolidays && data.bankHolidays) || (s.mandi && data.mandi),
  );
  if (!hasCards && !(s.weatherWarning && data.weatherWarning)) return null;

  const checkTrain = () => {
    const v = trainInput.replace(/\s/g, "");
    if (isValidPnr(v)) {
      setTrainMsg("Official Indian Railways enquiry തുറക്കുന്നു…");
      window.open("https://enquiry.indianrail.gov.in/mntes/", "_blank", "noopener");
    } else if (isValidTrainNo(v)) {
      setTrainMsg("Official train enquiry തുറക്കുന്നു…");
      window.open(`https://enquiry.indianrail.gov.in/mntes/tr?trainNo=${v}`, "_blank", "noopener");
    } else setTrainMsg("10 അക്ക PNR അല്ലെങ്കിൽ 5 അക്ക train number അടിക്കൂ.");
  };

  const checkLottery = () => {
    if (!data.lottery) return;
    const v = lotteryInput.replace(/\s/g, "").toUpperCase();
    if (!v) { setLotteryMsg("നിങ്ങളുടെ ticket number അടിക്കൂ."); return; }
    setLotteryMsg(v === data.lottery.firstPrizeNumber.replace(/\s/g, "")
      ? "🎉 ഒന്നാം സമ്മാന number-മായി match ചെയ്യുന്നു! Gazette-ൽ ഉറപ്പിച്ച് claim ചെയ്യൂ."
      : "ഒന്നാം സമ്മാനം ഇല്ല. മറ്റ് സമ്മാനങ്ങൾ official result-ൽ നോക്കൂ.");
  };

  const checkLookup = async () => {
    const v = lookupInput.trim().toUpperCase();
    const rto = lookupRto(v);
    if (rto) { setLookupMsg(`${rto.code} — ${rto.place} RTO`); return; }
    if (!isValidIfsc(v)) { setLookupMsg("IFSC code (ഉദാ: SBIN0001234) അല്ലെങ്കിൽ RTO code (ഉദാ: KL-10) അടിക്കൂ."); return; }
    setLookupMsg("നോക്കുന്നു…");
    try {
      const r = await fetch(`/api/free-api/ifsc?code=${encodeURIComponent(v)}`);
      const j = await r.json().catch(() => ({}));
      setLookupMsg(r.ok ? `${j.bank} — ${j.branch}, ${j.city} (${j.district})` : (j.error || "കിട്ടിയില്ല."));
    } catch { setLookupMsg("ഇപ്പോൾ കിട്ടുന്നില്ല. പിന്നീട് ശ്രമിക്കൂ."); }
  };

  return (
    <section className={styles.section} aria-label="ഉപകാരപ്രദമായ വിവരങ്ങൾ">
      <div className={styles.container}>
        {s.weatherWarning && data.weatherWarning && (
          <div className={styles.warning} role="alert">
            <CloudRainWind size={18} aria-hidden />
            <strong>കാലാവസ്ഥ മുന്നറിയിപ്പ്:</strong> {data.weatherWarning.warning} — പൂക്കിപ്പറമ്പ് ഭാഗത്ത് ശ്രദ്ധിക്കൂ.
            <span className={styles.source}>{data.weatherWarning.source}</span>
          </div>
        )}
        <div className={styles.grid}>
          {s.psc && data.psc && (
            <article className={styles.card}>
              <h3><Landmark size={16} aria-hidden /> PSC വിജ്ഞാപനങ്ങൾ</h3>
              {data.psc.gazettes.map((g) => (
                <p key={g.url} className={styles.row}>
                  <a href={g.url} target="_blank" rel="noopener noreferrer">{g.title}</a>
                  <span>{fmtDate(g.date)}</span>
                </p>
              ))}
              <p className={styles.note}>അപേക്ഷിക്കാൻ centre-ൽ വരൂ / WhatsApp ചെയ്യൂ.</p>
              <p className={styles.source}>Source: {data.psc.source}</p>
            </article>
          )}

          {s.deadlines && data.deadlines.length > 0 && (
            <article className={styles.card}>
              <h3><CalendarClock size={16} aria-hidden /> അവസാന തീയതികൾ</h3>
              <div className={styles.chips}>
                {categories.map((c) => (
                  <button key={c} type="button" onClick={() => setFilter(c)}
                    className={filter === c ? styles.chipOn : styles.chip}>{c}</button>
                ))}
              </div>
              {deadlines.slice(0, 5).map((d) => (
                <p key={d.id} className={styles.row}>
                  <span>{d.link
                    ? <a href={d.link} target="_blank" rel="noopener noreferrer">{d.title}</a>
                    : d.title} <em>({d.category})</em></span>
                  <strong className={d.daysLeft <= 3 ? styles.urgent : undefined}>
                    {fmtDate(d.lastDate)} · {countdownLabelMl(d.daysLeft)}
                  </strong>
                </p>
              ))}
            </article>
          )}

          {s.fuel && data.fuel && (
            <article className={styles.card}>
              <h3><Fuel size={16} aria-hidden /> ഇന്ധന &amp; LPG വില — {data.fuel.place}</h3>
              {data.fuel.petrol !== null && <p className={styles.row}><span>Petrol / ലിറ്റർ</span><strong>₹{data.fuel.petrol.toFixed(2)}</strong></p>}
              {data.fuel.diesel !== null && <p className={styles.row}><span>Diesel / ലിറ്റർ</span><strong>₹{data.fuel.diesel.toFixed(2)}</strong></p>}
              {data.fuel.lpg !== null && <p className={styles.row}><span>LPG Cylinder</span><strong>₹{data.fuel.lpg.toFixed(0)}</strong></p>}
              <p className={styles.source}>{fmtDate(data.fuel.date)} · {data.fuel.source}</p>
            </article>
          )}

          {s.train && (
            <article className={styles.card}>
              <h3><TrainFront size={16} aria-hidden /> Train / PNR പരിശോധന</h3>
              <div className={styles.formRow}>
                <input value={trainInput} onChange={(e) => setTrainInput(e.target.value)}
                  inputMode="numeric" placeholder="PNR (10 അക്കം) / Train No" aria-label="PNR അല്ലെങ്കിൽ train number" />
                <button type="button" onClick={checkTrain}><Search size={15} aria-hidden /> നോക്കൂ</button>
              </div>
              {trainMsg && <p className={styles.note}>{trainMsg}</p>}
              <p className={styles.source}>Official Indian Railways enquiry-യിൽ തുറക്കും. PNR ഞങ്ങൾ സൂക്ഷിക്കില്ല.</p>
            </article>
          )}

          {s.lottery && data.lottery && (
            <article className={styles.card}>
              <h3><Ticket size={16} aria-hidden /> Kerala Lottery — {data.lottery.drawName}</h3>
              <p className={styles.row}><span>ഒന്നാം സമ്മാനം{data.lottery.firstPrizeAmount ? ` (${data.lottery.firstPrizeAmount})` : ""}</span>
                <strong>{data.lottery.firstPrizeNumber}</strong></p>
              <div className={styles.formRow}>
                <input value={lotteryInput} onChange={(e) => setLotteryInput(e.target.value)}
                  placeholder="നിങ്ങളുടെ ticket number" aria-label="Lottery ticket number" />
                <button type="button" onClick={checkLottery}>നോക്കൂ</button>
              </div>
              {lotteryMsg && <p className={styles.note}>{lotteryMsg}</p>}
              <p className={styles.source}>{fmtDate(data.lottery.date)} · {data.lottery.source}. സമ്മാനം claim ചെയ്യും മുമ്പ് Kerala Government Gazette-ൽ ഉറപ്പിക്കണം.</p>
            </article>
          )}

          {s.ifscRto && (
            <article className={styles.card}>
              <h3><Banknote size={16} aria-hidden /> IFSC / RTO പരിശോധന</h3>
              <div className={styles.formRow}>
                <input value={lookupInput} onChange={(e) => setLookupInput(e.target.value)}
                  placeholder="IFSC / KL-10" aria-label="IFSC അല്ലെങ്കിൽ RTO code" />
                <button type="button" onClick={checkLookup}><Search size={15} aria-hidden /> നോക്കൂ</button>
              </div>
              {lookupMsg && <p className={styles.note}>{lookupMsg}</p>}
              <p className={styles.source}>IFSC: Razorpay free API · RTO: Kerala public list</p>
            </article>
          )}

          {s.bankHolidays && data.bankHolidays && (
            <article className={styles.card}>
              <h3><CalendarClock size={16} aria-hidden /> അടുത്ത Bank അവധികൾ</h3>
              {data.bankHolidays.holidays.map((h) => (
                <p key={`${h.date}-${h.name}`} className={styles.row}>
                  <span>{h.name}</span><strong>{fmtDate(h.date)}</strong>
                </p>
              ))}
              <p className={styles.source}>Source: {data.bankHolidays.source}</p>
            </article>
          )}

          {s.mandi && data.mandi && (
            <article className={styles.card}>
              <h3><Sprout size={16} aria-hidden /> കർഷക വിള വില — മലപ്പുറം</h3>
              {data.mandi.rows.map((r) => (
                <p key={`${r.commodity}-${r.market}`} className={styles.row}>
                  <span>{r.commodity} <em>({r.market})</em></span>
                  <strong>₹{r.modalPrice.toLocaleString("en-IN")}/ക്വിന്റൽ</strong>
                </p>
              ))}
              <p className={styles.source}>Source: {data.mandi.source}</p>
            </article>
          )}
        </div>
      </div>
    </section>
  );
}
