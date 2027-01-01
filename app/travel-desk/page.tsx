"use client";

/* Travel Desk — public customer page (2027-01-01, demo approved).
 * Malayalam booking-request form for Bus (KSRTC + private), Train
 * and Flight. No payment upfront, no ID/passport upload: staff
 * check seat + fare and quote on WhatsApp. Never permission-gated
 * (public surface, like Smart Contacts / Print Station customer). */

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  BUS_TYPES, MODE_ICON, TRAIN_CLASSES, TRAIN_QUOTAS, TRIP_TYPES,
  istDateKey, validateTravelRequest, type TravelMode,
} from "@/lib/travel-desk-core";
import styles from "./travel-desk.module.css";

const MODE_CARDS: { mode: TravelMode; title: string; sub: string }[] = [
  { mode: "bus", title: "Bus Ticket", sub: "KSRTC • Private Bus" },
  { mode: "train", title: "Train Ticket", sub: "General • Tatkal • Waitlist" },
  { mode: "flight", title: "Flight Ticket", sub: "Domestic • Gulf • International" },
];

const MODE_TEXT: Record<TravelMode, { title: string; from: string; to: string; note: React.ReactNode }> = {
  bus: {
    title: "🚌 Bus ടിക്കറ്റ് വേണം", from: "എവിടെ നിന്ന്?", to: "എവിടേക്ക്?",
    note: <>🚌 KSRTC seat-ഉം private bus seat-ഉം ഞങ്ങൾ check ചെയ്ത് സമയവും വിലയും അറിയിക്കും. Boarding point ശ്രദ്ധിച്ച് തിരഞ്ഞെടുക്കണം.</>,
  },
  train: {
    title: "🚆 Train ടിക്കറ്റ് വേണം", from: "ഏത് station-ൽ നിന്ന്?", to: "ഏത് station-ലേക്ക്?",
    note: <>🚆 Seat ഉണ്ടോ, waitlist ആണോ, എത്ര രൂപയാകും എന്ന് check ചെയ്ത് അറിയിക്കും. <b>Waitlist confirm ആകുമെന്നോ Tatkal കിട്ടുമെന്നോ ഉറപ്പ് പറയാൻ പറ്റില്ല</b> — ഉള്ള സ്ഥിതി സത്യമായി അറിയിക്കും.</>,
  },
  flight: {
    title: "✈️ Flight ടിക്കറ്റ് വേണം", from: "ഏത് airport-ൽ നിന്ന്?", to: "ഏത് airport-ലേക്ക്?",
    note: <>✈️ Flight വില ദിവസവും മാറും — check ചെയ്യുന്ന സമയത്തെ വിലയാണ് quote. <b>പേര് passport-ലെ അതേ spelling-ൽ</b> തന്നെ വേണം; booking-ന് മുൻപ് ഞങ്ങൾ ഉറപ്പാക്കും.</>,
  },
};

const PLACES = [
  "Malappuram", "Tirur", "Kozhikode", "Ernakulam", "Thiruvananthapuram",
  "Bengaluru", "Chennai", "Coimbatore", "Dubai (DXB)", "Sharjah (SHJ)",
  "Doha (DOH)", "Riyadh (RUH)", "Kozhikode Airport (CCJ)", "Kochi Airport (COK)",
];

function Chips({ options, value, onChange }: {
  options: string[]; value: string; onChange: (v: string) => void;
}) {
  return (
    <div className={styles.chips}>
      {options.map((o) => (
        <button key={o} type="button"
          className={`${styles.chip} ${value === o ? styles.on : ""}`}
          onClick={() => onChange(o)}>{o}</button>
      ))}
    </div>
  );
}

export default function TravelDeskPage() {
  const [modesOn, setModesOn] = useState<Record<TravelMode, boolean>>({
    bus: true, train: true, flight: true,
  });
  const [setupRequired, setSetupRequired] = useState(false);
  const [loaded, setLoaded] = useState(false);
  const [mode, setMode] = useState<TravelMode>("bus");
  const [busType, setBusType] = useState("KSRTC");
  const [trainClass, setTrainClass] = useState("Sleeper");
  const [quota, setQuota] = useState("General");
  const [tripType, setTripType] = useState("One Way");
  const [passportReady, setPassportReady] = useState(true);
  const [fromPlace, setFromPlace] = useState("");
  const [toPlace, setToPlace] = useState("");
  const [travelDate, setTravelDate] = useState("");
  const [returnDate, setReturnDate] = useState("");
  const [passengers, setPassengers] = useState(1);
  const [customerName, setCustomerName] = useState("");
  const [mobile, setMobile] = useState("");
  const [note, setNote] = useState("");
  const [website, setWebsite] = useState(""); // honeypot
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [reference, setReference] = useState("");

  const today = useMemo(() => istDateKey(), []);
  const visibleModes = MODE_CARDS.filter((c) => modesOn[c.mode]);

  useEffect(() => {
    fetch("/api/travel-desk")
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data) return;
        setSetupRequired(data.setupRequired === true);
        if (data.modes) {
          setModesOn(data.modes);
          const first = MODE_CARDS.find((c) => data.modes[c.mode]);
          if (first) setMode((m) => (data.modes[m] ? m : first.mode));
        }
      })
      .catch(() => {})
      .finally(() => setLoaded(true));
  }, []);

  const submit = async () => {
    setError("");
    const payload = {
      mode, customerName, mobile, fromPlace, toPlace, travelDate,
      returnDate: returnDate || null, passengers, note, website,
      options: { busType, trainClass, quota, tripType, passportReady },
    };
    const validated = validateTravelRequest(payload, today);
    if (!validated.ok) { setError(validated.error); return; }
    setBusy(true);
    try {
      const r = await fetch("/api/travel-desk", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(payload),
      });
      const data = await r.json().catch(() => ({}));
      if (!r.ok) {
        setError(data.error || "Request അയക്കാൻ കഴിഞ്ഞില്ല. Centre-ലേക്ക് വിളിക്കൂ.");
        if (data.setupRequired) setSetupRequired(true);
        return;
      }
      setReference(String(data.reference || ""));
    } catch {
      setError("Internet പ്രശ്നം — request അയക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും ശ്രമിക്കൂ, അല്ലെങ്കിൽ centre-ലേക്ക് വിളിക്കൂ.");
    } finally {
      setBusy(false);
    }
  };

  const text = MODE_TEXT[mode];

  return (
    <main className={styles.page}>
      <div className={styles.plane} aria-hidden>✈️</div>
      <div className={styles.wrap}>
        <header className={styles.header}>
          <div className={styles.logo}>🎫</div>
          <h1 className={styles.title}>
            <small>AKSHAYA POOKIPARAMB</small>
            Travel Desk — ടിക്കറ്റ് ബുക്കിംഗ്
          </h1>
          <Link href="/" className={styles.homeLink}>← Home</Link>
        </header>

        {loaded && visibleModes.length === 0 ? (
          <div className={styles.card} style={{ marginTop: 24 }}>
            <h2>ടിക്കറ്റ് ബുക്കിംഗ് ഇപ്പോൾ നിർത്തിവെച്ചിരിക്കുകയാണ്</h2>
            <p className={styles.sub}>
              ദയവായി centre-ലേക്ക് വിളിക്കൂ അല്ലെങ്കിൽ WhatsApp ചെയ്യൂ — ഞങ്ങൾ സഹായിക്കാം.
            </p>
            <Link href="/#contact" className={styles.bigBtn}
              style={{ display: "block", textAlign: "center", textDecoration: "none" }}>
              📞 Centre-നെ ബന്ധപ്പെടൂ
            </Link>
          </div>
        ) : reference ? (
          <div className={`${styles.card} ${styles.success}`} style={{ marginTop: 24 }}>
            <div className={styles.tick}>✓</div>
            <h2>Request കിട്ടി! 🎉</h2>
            <div className={styles.ref}>{reference}</div>
            <p style={{ color: "#33506e", lineHeight: 1.65, fontSize: 15 }}>
              <b>{customerName}</b>, നിങ്ങളുടെ {MODE_ICON[mode]}{" "}
              <b>{fromPlace} → {toPlace}</b> request കിട്ടി.<br />
              Seat-ഉം വിലയും check ചെയ്ത് <b>{mobile}</b> എന്ന WhatsApp നമ്പറിൽ ഞങ്ങൾ അറിയിക്കും.<br />
              വില ഉറപ്പായ ശേഷം മാത്രം പൈസ തന്നാൽ മതി. ഈ നമ്പർ സൂക്ഷിക്കൂ: <b>{reference}</b>
            </p>
            <button type="button" className={styles.bigBtn}
              style={{ maxWidth: 340, margin: "18px auto 0" }}
              onClick={() => setReference("")}>
              ➕ മറ്റൊരു ടിക്കറ്റ് കൂടി
            </button>
          </div>
        ) : (
          <>
            <div className={styles.modes}>
              {visibleModes.map((c) => (
                <button key={c.mode} type="button"
                  className={`${styles.mode} ${mode === c.mode ? styles.on : ""}`}
                  onClick={() => setMode(c.mode)}>
                  <span className={styles.ic}>{MODE_ICON[c.mode]}</span>
                  <b>{c.title}</b><span>{c.sub}</span>
                </button>
              ))}
            </div>

            <div className={styles.card}>
              <h2>{text.title}</h2>
              <p className={styles.sub}>
                വിവരങ്ങൾ കൊടുക്കൂ — seat ഉണ്ടോ, എത്ര രൂപയാകും എന്ന് check ചെയ്ത്
                ഞങ്ങൾ WhatsApp-ൽ അറിയിക്കും. ഇപ്പോൾ പൈസ അടയ്ക്കേണ്ടതില്ല.
              </p>

              {setupRequired && (
                <div className={styles.error} style={{ marginTop: 0, marginBottom: 16 }}>
                  ടിക്കറ്റ് ബുക്കിംഗ് online request ഇപ്പോൾ തുടങ്ങിയിട്ടില്ല.
                  ദയവായി centre-ലേക്ക് വിളിക്കൂ അല്ലെങ്കിൽ WhatsApp ചെയ്യൂ.
                </div>
              )}

              {mode === "bus" && (
                <div style={{ marginBottom: 15 }}>
                  <label className={styles.label}>ഏത് ബസ്?</label>
                  <Chips options={BUS_TYPES} value={busType} onChange={setBusType} />
                </div>
              )}
              {mode === "train" && (
                <div className={styles.grid} style={{ marginBottom: 15 }}>
                  <div>
                    <label className={styles.label}>Class</label>
                    <Chips options={TRAIN_CLASSES} value={trainClass} onChange={setTrainClass} />
                  </div>
                  <div>
                    <label className={styles.label}>Quota</label>
                    <Chips options={TRAIN_QUOTAS} value={quota} onChange={setQuota} />
                  </div>
                </div>
              )}
              {mode === "flight" && (
                <div className={styles.grid} style={{ marginBottom: 15 }}>
                  <div>
                    <label className={styles.label}>യാത്ര</label>
                    <Chips options={TRIP_TYPES} value={tripType} onChange={setTripType} />
                  </div>
                  <div>
                    <label className={styles.label}>Passport ready ആണോ?</label>
                    <Chips options={["Ready ആണ്", "ഇല്ല / Domestic"]}
                      value={passportReady ? "Ready ആണ്" : "ഇല്ല / Domestic"}
                      onChange={(v) => setPassportReady(v === "Ready ആണ്")} />
                  </div>
                </div>
              )}

              <div className={styles.routeGrid}>
                <div>
                  <label className={styles.label}>{text.from}</label>
                  <input className={styles.input} list="travel-places" value={fromPlace}
                    onChange={(e) => setFromPlace(e.target.value)} placeholder="ഉദാ: Malappuram" />
                </div>
                <div className={styles.swap}>
                  <button type="button" title="മാറ്റുക"
                    onClick={() => { setFromPlace(toPlace); setToPlace(fromPlace); }}>⇄</button>
                </div>
                <div>
                  <label className={styles.label}>{text.to}</label>
                  <input className={styles.input} list="travel-places" value={toPlace}
                    onChange={(e) => setToPlace(e.target.value)} placeholder="ഉദാ: Bengaluru" />
                </div>
              </div>
              <datalist id="travel-places">
                {PLACES.map((p) => <option key={p} value={p} />)}
              </datalist>

              <div className={styles.grid3} style={{ marginTop: 14 }}>
                <div>
                  <label className={styles.label}>യാത്രാ തീയതി</label>
                  <input className={styles.input} type="date" min={today} value={travelDate}
                    onChange={(e) => setTravelDate(e.target.value)} />
                </div>
                <div>
                  <label className={styles.label}>മടക്കയാത്ര (വേണമെങ്കിൽ)</label>
                  <input className={styles.input} type="date" min={travelDate || today}
                    value={returnDate} onChange={(e) => setReturnDate(e.target.value)} />
                </div>
                <div>
                  <label className={styles.label}>യാത്രക്കാർ എത്ര പേർ?</label>
                  <select className={styles.input} value={passengers}
                    onChange={(e) => setPassengers(Number(e.target.value))}>
                    {[1, 2, 3, 4, 5, 6, 7, 8, 9, 10].map((n) => (
                      <option key={n} value={n}>{n}</option>
                    ))}
                  </select>
                </div>
              </div>

              <div className={styles.grid} style={{ marginTop: 14 }}>
                <div>
                  <label className={styles.label}>നിങ്ങളുടെ പേര്</label>
                  <input className={styles.input} value={customerName}
                    onChange={(e) => setCustomerName(e.target.value)} placeholder="പേര് എഴുതൂ" />
                </div>
                <div>
                  <label className={styles.label}>WhatsApp നമ്പർ</label>
                  <input className={styles.input} inputMode="tel" value={mobile}
                    onChange={(e) => setMobile(e.target.value)} placeholder="10 അക്ക നമ്പർ" />
                </div>
              </div>

              <div style={{ marginTop: 14 }}>
                <label className={styles.label}>പ്രത്യേകിച്ച് എന്തെങ്കിലും? (optional)</label>
                <textarea className={styles.input} rows={2} value={note}
                  onChange={(e) => setNote(e.target.value)}
                  placeholder="ഉദാ: രാത്രി ബസ് വേണം / window seat / രാവിലെ flight" />
              </div>

              {/* Honeypot — humans never see or fill this. */}
              <input className={styles.honeypot} tabIndex={-1} autoComplete="off"
                aria-hidden value={website} onChange={(e) => setWebsite(e.target.value)} />

              {error && <div className={styles.error}>{error}</div>}

              <button type="button" className={styles.bigBtn} disabled={busy || setupRequired}
                onClick={submit}>
                {busy ? "അയക്കുന്നു…" : "📩 Request അയക്കൂ — വില അറിയിക്കൂ"}
              </button>
              <div className={styles.note}>{text.note}</div>
            </div>

            <div className={styles.how}>
              <div className={styles.step}><b>1️⃣ Request</b>Form പൂരിപ്പിക്കുന്നു — പൈസ ഇപ്പോൾ വേണ്ട.</div>
              <div className={styles.step}><b>2️⃣ Quote</b>Staff seat-ഉം വിലയും check ചെയ്ത് WhatsApp-ൽ അറിയിക്കുന്നു.</div>
              <div className={styles.step}><b>3️⃣ Payment</b>Centre-ലോ UPI വഴിയോ പൈസ തരുന്നു.</div>
              <div className={styles.step}><b>4️⃣ Ticket</b>Staff book ചെയ്ത് ticket WhatsApp-ലും print ആയും കൊടുക്കുന്നു.</div>
            </div>
          </>
        )}
      </div>
    </main>
  );
}
