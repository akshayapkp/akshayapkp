"use client";

/* Staff dashboard widgets (2027-01-01): Portal Health Monitor,
 * Deadline Radar (7 days) and UIDAI SOP alerts. Renders nothing
 * when the admin toggles are off / no fresh data. */

import { useEffect, useState } from "react";
import { BellRing, CalendarClock, HeartPulse, RefreshCw } from "lucide-react";
import { countdownLabelMl } from "@/lib/free-api-core";

interface Portal { name: string; url: string; ok: boolean; ms: number | null; status: number | null }
interface Deadline { id: string; title: string; category: string; lastDate: string; daysLeft: number }
interface UidaiAlert { id: string; title: string; date: string; link?: string }

export default function FreeApiStaff() {
  const [portals, setPortals] = useState<Portal[] | null>(null);
  const [checkedAt, setCheckedAt] = useState("");
  const [radar, setRadar] = useState<Deadline[]>([]);
  const [alerts, setAlerts] = useState<UidaiAlert[]>([]);
  const [show, setShow] = useState({ portalHealth: false, deadlineRadar: false, uidaiAlerts: false });
  const [busy, setBusy] = useState(false);

  const loadHealth = () => {
    setBusy(true);
    fetch("/api/free-api/portal-health", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (j?.enabled) { setPortals(j.portals ?? []); setCheckedAt(j.updatedAt ?? ""); }
      })
      .catch(() => {})
      .finally(() => setBusy(false));
  };

  useEffect(() => {
    let cancelled = false;
    fetch("/api/free-api")
      .then((r) => (r.ok ? r.json() : null))
      .then((j) => {
        if (cancelled || !j) return;
        setShow({
          portalHealth: Boolean(j.settings?.portalHealth),
          deadlineRadar: Boolean(j.settings?.deadlineRadar),
          uidaiAlerts: Boolean(j.settings?.uidaiAlerts),
        });
        setRadar((j.deadlines ?? []).filter((d: Deadline) => d.daysLeft <= 7));
        setAlerts(j.uidaiAlerts ?? []);
        if (j.settings?.portalHealth) loadHealth();
      })
      .catch(() => {});
    return () => { cancelled = true; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const anyVisible =
    (show.portalHealth && portals?.length) ||
    (show.deadlineRadar && radar.length) ||
    (show.uidaiAlerts && alerts.length);
  if (!anyVisible) return null;

  const card: React.CSSProperties = {
    border: "1px solid rgba(120,130,160,.25)", borderRadius: 16,
    padding: "14px 16px", background: "var(--card-bg,#fff)",
  };
  const title: React.CSSProperties = {
    display: "flex", alignItems: "center", gap: 7, margin: "0 0 10px",
    fontSize: 15, fontWeight: 800,
  };

  return (
    <div style={{ display: "grid", gap: 12, gridTemplateColumns: "repeat(auto-fit,minmax(280px,1fr))", margin: "12px 0" }}>
      {show.portalHealth && portals && portals.length > 0 && (
        <section style={card} aria-label="Portal Health Monitor">
          <h3 style={title}><HeartPulse size={16} aria-hidden /> Portal Health Monitor
            <button type="button" onClick={loadHealth} disabled={busy}
              style={{ marginLeft: "auto", display: "inline-flex", gap: 4, alignItems: "center", fontSize: 12, fontWeight: 700, background: "transparent", border: "1px solid rgba(120,130,160,.4)", borderRadius: 8, padding: "3px 9px", cursor: "pointer", color: "inherit" }}>
              <RefreshCw size={12} aria-hidden /> {busy ? "Check ചെയ്യുന്നു…" : "വീണ്ടും check"}
            </button>
          </h3>
          <div style={{ display: "grid", gridTemplateColumns: "1fr 1fr", gap: "5px 14px", fontSize: 13 }}>
            {portals.map((p) => (
              <span key={p.url} style={{ display: "flex", justifyContent: "space-between", gap: 8 }}>
                <a href={p.url} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>{p.name}</a>
                <strong style={{ color: p.ok ? "#15803d" : "#c62828" }}>
                  {p.ok ? `● OK${p.ms !== null ? ` ${p.ms}ms` : ""}` : "● Down"}
                </strong>
              </span>
            ))}
          </div>
          {checkedAt && <p style={{ fontSize: 11, opacity: 0.6, margin: "8px 0 0" }}>
            Last check: {new Intl.DateTimeFormat("ml-IN", { hour: "numeric", minute: "2-digit", timeZone: "Asia/Kolkata" }).format(Date.parse(checkedAt))}
          </p>}
        </section>
      )}

      {show.deadlineRadar && radar.length > 0 && (
        <section style={card} aria-label="Deadline Radar">
          <h3 style={title}><CalendarClock size={16} aria-hidden /> Deadline Radar — 7 ദിവസത്തിനുള്ളിൽ</h3>
          {radar.map((d) => (
            <p key={d.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, margin: "6px 0", fontSize: 13.5 }}>
              <span>{d.title} <em style={{ opacity: 0.65, fontStyle: "normal", fontSize: 12 }}>({d.category})</em></span>
              <strong style={{ color: d.daysLeft <= 2 ? "#c62828" : undefined }}>{countdownLabelMl(d.daysLeft)}</strong>
            </p>
          ))}
        </section>
      )}

      {show.uidaiAlerts && alerts.length > 0 && (
        <section style={card} aria-label="UIDAI SOP അറിയിപ്പുകൾ">
          <h3 style={title}><BellRing size={16} aria-hidden /> UIDAI SOP / Circular അറിയിപ്പുകൾ</h3>
          {alerts.map((a) => (
            <p key={a.id} style={{ display: "flex", justifyContent: "space-between", gap: 10, margin: "6px 0", fontSize: 13.5 }}>
              <span>{a.link
                ? <a href={a.link} target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>{a.title}</a>
                : a.title}</span>
              <span style={{ opacity: 0.7 }}>{a.date}</span>
            </p>
          ))}
          <p style={{ fontSize: 11, opacity: 0.6, margin: "8px 0 0" }}>
            Official: <a href="https://uidai.gov.in" target="_blank" rel="noopener noreferrer" style={{ color: "inherit" }}>uidai.gov.in</a> — പുതിയ SOP admin ചേർക്കുമ്പോൾ ഇവിടെ കാണും.
          </p>
        </section>
      )}
    </div>
  );
}
