"use client";

/* Homepage Travel Desk card (2027-01-01). Shows only when at
 * least one mode (bus/train/flight) is ON in admin settings and
 * the requests table is set up — all modes off (or migration not
 * run yet) hides the card completely, no blank gap. */

import { useEffect, useState } from "react";
import Link from "next/link";

type Modes = { bus: boolean; train: boolean; flight: boolean };

export default function HomeTravelDesk() {
  const [modes, setModes] = useState<Modes | null>(null);

  useEffect(() => {
    fetch("/api/travel-desk", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : null))
      .then((data) => {
        if (!data || data.setupRequired) return;
        if (data.modes && (data.modes.bus || data.modes.train || data.modes.flight)) {
          setModes(data.modes);
        }
      })
      .catch(() => {});
  }, []);

  if (!modes) return null;

  const parts = [
    modes.bus ? "🚌 Bus (KSRTC • Private)" : "",
    modes.train ? "🚆 Train" : "",
    modes.flight ? "✈️ Flight" : "",
  ].filter(Boolean);

  return (
    <Link href="/travel-desk" data-reveal
      style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 16, padding: "18px 22px", borderRadius: 22, textDecoration: "none", color: "inherit", background: "linear-gradient(120deg,#fff7ed,#fff)", border: "1px solid #fed7aa", boxShadow: "0 10px 30px rgba(194,65,12,.12)", marginTop: 14 }}>
      <span style={{ display: "flex", alignItems: "center", gap: 14 }}>
        <span style={{ display: "grid", placeItems: "center", width: 48, height: 48, borderRadius: 16, background: "linear-gradient(135deg,#f59e0b,#f43f5e)", color: "#fff", fontSize: 22 }}>🎫</span>
        <span>
          <strong style={{ display: "block", fontSize: 18 }}>ടിക്കറ്റ് ബുക്കിംഗ് / Travel Desk</strong>
          <small style={{ display: "block", opacity: .72, marginTop: 3 }}>
            {parts.join(" • ")} — request അയക്കൂ, വില WhatsApp-ൽ അറിയിക്കും
          </small>
        </span>
      </span>
      <span style={{ fontWeight: 800, color: "#ea580c", whiteSpace: "nowrap" }}>Book ചെയ്യൂ →</span>
    </Link>
  );
}
