"use client";

/* Admin Settings → Free-API Features (2027-01-01): per-feature
 * on/off (Lottery default OFF) + admin-managed entries with dates
 * (deadlines, fuel/LPG price, lottery result, UIDAI alerts).
 * Entries auto-hide on the homepage after their freshness window —
 * old data is never shown as live. */

import { useEffect, useState } from "react";
import Link from "next/link";
import { ArrowLeft, Plus, Save, Trash2 } from "lucide-react";
import {
  DEADLINE_CATEGORIES, DEFAULT_FREE_API_SETTINGS, EMPTY_ENTRIES,
  FREE_API_FEATURES, FREE_API_LABELS, sanitizeEntries, sanitizeFreeApiSettings,
  type FreeApiEntries, type FreeApiSettings,
} from "@/lib/free-api-core";

const today = () => new Intl.DateTimeFormat("en-CA", { timeZone: "Asia/Kolkata" }).format(new Date());

export default function FreeApiSettingsPage() {
  const [settings, setSettings] = useState<FreeApiSettings>(DEFAULT_FREE_API_SETTINGS);
  const [entries, setEntries] = useState<FreeApiEntries>(EMPTY_ENTRIES);
  const [mandiKey, setMandiKey] = useState<boolean | null>(null);
  const [busy, setBusy] = useState(false);
  const [notice, setNotice] = useState("");

  useEffect(() => {
    fetch("/api/free-api?admin=1", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (!j) return;
        setSettings(sanitizeFreeApiSettings(j.settings));
        setEntries(sanitizeEntries(j.entries));
        setMandiKey(Boolean(j.mandiKeyConfigured));
      })
      .catch(() => setNotice("Settings load ചെയ്യാൻ കഴിഞ്ഞില്ല. Refresh ചെയ്ത് നോക്കൂ."));
  }, []);

  const save = async () => {
    setBusy(true); setNotice("");
    try {
      const r = await fetch("/api/free-api", {
        method: "PUT", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings, entries }),
      });
      const j = await r.json().catch(() => ({}));
      if (!r.ok) throw new Error(j.error || "Save failed.");
      setSettings(sanitizeFreeApiSettings(j.settings));
      setEntries(sanitizeEntries(j.entries));
      setNotice("Save ആയി ✅ Homepage / Dashboard-ൽ പുതിയ settings കാണാം.");
    } catch (e) {
      setNotice(e instanceof Error ? e.message : "Save failed.");
    } finally { setBusy(false); }
  };

  const input: React.CSSProperties = {
    border: "1px solid rgba(120,130,160,.4)", borderRadius: 9,
    padding: "7px 9px", fontSize: 13.5, background: "transparent", color: "inherit",
  };
  const card: React.CSSProperties = {
    border: "1px solid rgba(120,130,160,.25)", borderRadius: 16,
    padding: "16px 18px", marginBottom: 14, background: "var(--card-bg,#fff)",
  };

  return (
    <main style={{ maxWidth: 880, margin: "0 auto", padding: "20px 16px 60px" }}>
      <Link href="/dashboard/settings" style={{ display: "inline-flex", gap: 6, alignItems: "center", fontWeight: 700, color: "inherit" }}>
        <ArrowLeft size={16} aria-hidden /> Settings
      </Link>
      <h1 style={{ fontSize: 24, fontWeight: 900, margin: "12px 0 4px" }}>Free-API Features — Homepage &amp; Dashboard</h1>
      <p style={{ opacity: 0.75, fontSize: 14, margin: "0 0 18px", lineHeight: 1.6 }}>
        ഓരോ feature-ഉം on/off ചെയ്യാം. Data പഴയതായാൽ card തനിയെ മറയും — തെറ്റായ വിവരം കാണിക്കില്ല.
        Lottery default OFF ആണ്.
      </p>

      <section style={card}>
        <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 12px" }}>Feature ON / OFF</h2>
        <div style={{ display: "grid", gridTemplateColumns: "repeat(auto-fit,minmax(240px,1fr))", gap: 10 }}>
          {FREE_API_FEATURES.map((key) => (
            <label key={key} style={{ display: "flex", justifyContent: "space-between", gap: 10, alignItems: "center", fontSize: 14 }}>
              <span>{FREE_API_LABELS[key].ml} <span style={{ opacity: 0.6, fontSize: 12 }}>({FREE_API_LABELS[key].en})</span></span>
              <input type="checkbox" checked={settings[key]}
                onChange={(e) => setSettings({ ...settings, [key]: e.target.checked })}
                style={{ width: 20, height: 20 }} />
            </label>
          ))}
        </div>
        {mandiKey === false && (
          <p style={{ fontSize: 13, margin: "12px 0 0", lineHeight: 1.6 }}>
            🌴 Mandi വിലയ്ക്ക് data.gov.in free API key വേണം — Vercel-ൽ <code>AGMARKNET_API_KEY</code> set
            ചെയ്താൽ card താനേ വരും. അതുവരെ card മറഞ്ഞിരിക്കും.
          </p>
        )}
      </section>

      <section style={card}>
        <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 6px" }}>അവസാന തീയതികൾ (Deadline Calendar + Radar)</h2>
        <p style={{ fontSize: 13, opacity: 0.75, margin: "0 0 12px" }}>
          SSC, NEET, KEAM, HSCAP, scholarship, pension mustering തുടങ്ങിയവ ചേർക്കൂ. തീയതി കഴിഞ്ഞാൽ തനിയെ മറയും.
        </p>
        {entries.deadlines.map((d, i) => (
          <div key={d.id} style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
            <input style={{ ...input, flex: "2 1 200px" }} value={d.title} placeholder="Title (ഉദാ: KEAM അപേക്ഷ)"
              onChange={(e) => setEntries({ ...entries, deadlines: entries.deadlines.map((x, j) => j === i ? { ...x, title: e.target.value } : x) })} />
            <select style={input} value={d.category}
              onChange={(e) => setEntries({ ...entries, deadlines: entries.deadlines.map((x, j) => j === i ? { ...x, category: e.target.value } : x) })}>
              {DEADLINE_CATEGORIES.map((c) => <option key={c} value={c}>{c}</option>)}
            </select>
            <input style={input} type="date" value={d.lastDate}
              onChange={(e) => setEntries({ ...entries, deadlines: entries.deadlines.map((x, j) => j === i ? { ...x, lastDate: e.target.value } : x) })} />
            <input style={{ ...input, flex: "1 1 160px" }} value={d.link ?? ""} placeholder="Link (optional, https://…)"
              onChange={(e) => setEntries({ ...entries, deadlines: entries.deadlines.map((x, j) => j === i ? { ...x, link: e.target.value || undefined } : x) })} />
            <button type="button" aria-label="Delete deadline"
              onClick={() => setEntries({ ...entries, deadlines: entries.deadlines.filter((_, j) => j !== i) })}
              style={{ ...input, cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
              <Trash2 size={15} aria-hidden />
            </button>
          </div>
        ))}
        <button type="button"
          onClick={() => setEntries({ ...entries, deadlines: [...entries.deadlines, { id: `d${Date.now()}`, title: "", category: "മറ്റുള്ളവ", lastDate: today() }] })}
          style={{ ...input, cursor: "pointer", display: "inline-flex", gap: 6, alignItems: "center", fontWeight: 700 }}>
          <Plus size={15} aria-hidden /> Deadline ചേർക്കൂ
        </button>
      </section>

      <section style={card}>
        <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 6px" }}>ഇന്ധന &amp; LPG വില</h2>
        <p style={{ fontSize: 13, opacity: 0.75, margin: "0 0 12px" }}>
          ഇന്നത്തെ വില board നോക്കി ചേർക്കൂ. 2 ദിവസം കഴിഞ്ഞാൽ card തനിയെ മറയും (പഴയ വില കാണിക്കില്ല).
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          {(["petrol", "diesel", "lpg"] as const).map((k) => (
            <label key={k} style={{ fontSize: 13 }}>
              {k === "lpg" ? "LPG Cylinder ₹" : `${k[0].toUpperCase()}${k.slice(1)} ₹/ലിറ്റർ`}
              <input style={{ ...input, display: "block", marginTop: 4, width: 130 }} type="number" step="0.01" min="0"
                value={entries.fuel?.[k] ?? ""}
                onChange={(e) => setEntries({ ...entries, fuel: {
                  petrol: entries.fuel?.petrol ?? null, diesel: entries.fuel?.diesel ?? null,
                  lpg: entries.fuel?.lpg ?? null, place: entries.fuel?.place ?? "മലപ്പുറം",
                  date: entries.fuel?.date ?? today(),
                  [k]: e.target.value === "" ? null : Number(e.target.value),
                } })} />
            </label>
          ))}
          <label style={{ fontSize: 13 }}>വിലയുടെ തീയതി
            <input style={{ ...input, display: "block", marginTop: 4 }} type="date"
              value={entries.fuel?.date ?? today()}
              onChange={(e) => setEntries({ ...entries, fuel: {
                petrol: entries.fuel?.petrol ?? null, diesel: entries.fuel?.diesel ?? null,
                lpg: entries.fuel?.lpg ?? null, place: entries.fuel?.place ?? "മലപ്പുറം", date: e.target.value,
              } })} />
          </label>
        </div>
      </section>

      <section style={card}>
        <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 6px" }}>Kerala Lottery Result (default OFF)</h2>
        <p style={{ fontSize: 13, opacity: 0.75, margin: "0 0 12px" }}>
          Official result വന്നാൽ ഒന്നാം സമ്മാന number ചേർക്കൂ. 36 മണിക്കൂർ കഴിഞ്ഞാൽ മറയും.
          Gazette-ൽ ഉറപ്പിക്കണം എന്ന disclaimer card-ൽ ഉണ്ട്.
        </p>
        <div style={{ display: "flex", flexWrap: "wrap", gap: 8 }}>
          <input style={{ ...input, flex: "1 1 160px" }} placeholder="Draw name (ഉദാ: Pournami)"
            value={entries.lottery?.drawName ?? ""}
            onChange={(e) => setEntries({ ...entries, lottery: {
              drawName: e.target.value, date: entries.lottery?.date ?? today(),
              firstPrizeNumber: entries.lottery?.firstPrizeNumber ?? "",
              firstPrizeAmount: entries.lottery?.firstPrizeAmount,
            } })} />
          <input style={input} type="date" value={entries.lottery?.date ?? today()}
            onChange={(e) => setEntries({ ...entries, lottery: {
              drawName: entries.lottery?.drawName ?? "", date: e.target.value,
              firstPrizeNumber: entries.lottery?.firstPrizeNumber ?? "",
              firstPrizeAmount: entries.lottery?.firstPrizeAmount,
            } })} />
          <input style={{ ...input, width: 150 }} placeholder="ഒന്നാം സമ്മാന No"
            value={entries.lottery?.firstPrizeNumber ?? ""}
            onChange={(e) => setEntries({ ...entries, lottery: {
              drawName: entries.lottery?.drawName ?? "", date: entries.lottery?.date ?? today(),
              firstPrizeNumber: e.target.value, firstPrizeAmount: entries.lottery?.firstPrizeAmount,
            } })} />
          <input style={{ ...input, width: 130 }} placeholder="സമ്മാനം (ഉദാ: ₹1 കോടി)"
            value={entries.lottery?.firstPrizeAmount ?? ""}
            onChange={(e) => setEntries({ ...entries, lottery: {
              drawName: entries.lottery?.drawName ?? "", date: entries.lottery?.date ?? today(),
              firstPrizeNumber: entries.lottery?.firstPrizeNumber ?? "", firstPrizeAmount: e.target.value || undefined,
            } })} />
        </div>
      </section>

      <section style={card}>
        <h2 style={{ fontSize: 17, fontWeight: 800, margin: "0 0 6px" }}>UIDAI SOP / Circular അറിയിപ്പുകൾ</h2>
        <p style={{ fontSize: 13, opacity: 0.75, margin: "0 0 12px" }}>
          പുതിയ SOP/circular വന്നാൽ ഇവിടെ ചേർക്കൂ — staff dashboard-ൽ കാണും. 60 ദിവസം കഴിഞ്ഞാൽ മറയും.
        </p>
        {entries.uidaiAlerts.map((a, i) => (
          <div key={a.id} style={{ display: "flex", flexWrap: "wrap", gap: 8, marginBottom: 8 }}>
            <input style={{ ...input, flex: "2 1 220px" }} value={a.title} placeholder="SOP / circular title"
              onChange={(e) => setEntries({ ...entries, uidaiAlerts: entries.uidaiAlerts.map((x, j) => j === i ? { ...x, title: e.target.value } : x) })} />
            <input style={input} type="date" value={a.date}
              onChange={(e) => setEntries({ ...entries, uidaiAlerts: entries.uidaiAlerts.map((x, j) => j === i ? { ...x, date: e.target.value } : x) })} />
            <input style={{ ...input, flex: "1 1 160px" }} value={a.link ?? ""} placeholder="Link (optional)"
              onChange={(e) => setEntries({ ...entries, uidaiAlerts: entries.uidaiAlerts.map((x, j) => j === i ? { ...x, link: e.target.value || undefined } : x) })} />
            <button type="button" aria-label="Delete UIDAI alert"
              onClick={() => setEntries({ ...entries, uidaiAlerts: entries.uidaiAlerts.filter((_, j) => j !== i) })}
              style={{ ...input, cursor: "pointer", display: "inline-flex", alignItems: "center" }}>
              <Trash2 size={15} aria-hidden />
            </button>
          </div>
        ))}
        <button type="button"
          onClick={() => setEntries({ ...entries, uidaiAlerts: [...entries.uidaiAlerts, { id: `u${Date.now()}`, title: "", date: today() }] })}
          style={{ ...input, cursor: "pointer", display: "inline-flex", gap: 6, alignItems: "center", fontWeight: 700 }}>
          <Plus size={15} aria-hidden /> അറിയിപ്പ് ചേർക്കൂ
        </button>
      </section>

      <button type="button" onClick={save} disabled={busy}
        style={{ display: "inline-flex", gap: 7, alignItems: "center", background: "#2563eb", color: "#fff", border: 0, borderRadius: 12, padding: "11px 22px", fontWeight: 800, fontSize: 15, cursor: "pointer" }}>
        <Save size={16} aria-hidden /> {busy ? "Save ചെയ്യുന്നു…" : "Save ചെയ്യൂ"}
      </button>
      {notice && <p role="status" style={{ fontSize: 14, marginTop: 12 }}>{notice}</p>}
    </main>
  );
}
