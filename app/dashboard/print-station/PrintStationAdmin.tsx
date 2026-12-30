"use client";
import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { QRCodeSVG, QRCodeCanvas } from "qrcode.react";
import {
  canonicalCustomerUrl,
  describeOptions,
  normalizeDriveCleanup,
  normalizePaymentSettings,
  type DriveCleanupSettings,
  type PaymentSettings,
} from "@/lib/print-station-core";
import {
  ArrowLeft,
  Cloud,
  CloudOff,
  RefreshCw,
  Save,
  MapPin,
  Link2,
  Unplug,
  Plus,
  Trash2,
  ExternalLink,
  Printer,
  Download,
  Copy,
  Check,
  Search,
} from "lucide-react";
type S = {
  pricing: {
    services: {
      id: string;
      name: string;
      price: number;
      unit?: string;
      group?: string;
    }[];
    minimumCopies: number;
    blackWhite: number;
    colour: number;
    a4BlackWhite: number | null;
    a4Colour: number | null;
  };
  location: {
    name: string;
    address: string;
    latitude: number | null;
    longitude: number | null;
    radiusMeters: number;
  };
  qr: { enabled: boolean; customerUrl: string };
  payment: PaymentSettings;
  driveCleanup: DriveCleanupSettings;
};
const initial: S = {
  pricing: {
    services: [],
    minimumCopies: 1,
    blackWhite: 5,
    colour: 15,
    a4BlackWhite: null,
    a4Colour: null,
  },
  location: {
    name: "Akshaya Center Pookiparamba",
    address: "",
    latitude: null,
    longitude: null,
    radiusMeters: 250,
  },
  qr: { enabled: true, customerUrl: canonicalCustomerUrl() },
  payment: normalizePaymentSettings(null),
  driveCleanup: normalizeDriveCleanup(null),
};
/* One component, two homes (2026-12-29 round 3): mode "jobs" is the
   Print Station page (Overview + Live Jobs only); mode "settings" is
   Settings > Print Station Settings (pricing, payment, QR poster,
   centre, Google Drive). Same APIs and save path — settings are not
   duplicated, they only render in Settings now. */
export default function PrintStationAdmin({
  mode = "jobs",
}: {
  mode?: "jobs" | "settings";
}) {
  const settingsMode = mode === "settings";
  const router = useRouter();
  const [s, setS] = useState(initial);
  const [drive, setDrive] = useState<any>({ connected: false });
  const [jobs, setJobs] = useState<any[]>([]);
  const [tab, setTab] = useState(settingsMode ? "pricing" : "overview");
  const [msg, setMsg] = useState("");
  const [busy, setBusy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [driveTesting, setDriveTesting] = useState(false);
  const [cleanupBusy, setCleanupBusy] = useState("");
  const [cleanupPreview, setCleanupPreview] = useState<any[] | null>(null);
  const [cleanupLog, setCleanupLog] = useState<any[]>([]);
  const [role, setRole] = useState("");
  const [jobSearch, setJobSearch] = useState("");
  const [jobService, setJobService] = useState("all");
  const [jobStatus, setJobStatus] = useState("all");
  const [posterSize, setPosterSize] = useState<"A4" | "A5">("A4");
  const [copied, setCopied] = useState(false);
  const isAdmin = role === "admin";
  const load = useCallback(async () => {
    setBusy(true);
    try {
      const a = await fetch("/api/auth/session", { cache: "no-store" });
      if (!a.ok) {
        router.replace("/login");
        return;
      }
      const who = await a.json();
      const whoRole = String(who.role || "").toLowerCase();
      setRole(whoRole);
      if (!settingsMode) {
        const jr = await fetch("/api/print-station/jobs", {
          cache: "no-store",
        });
        const jj = await jr.json().catch(() => ({}));
        if (!jr.ok) {
          setMsg(
            jj.error ||
              "Print Station permission ഇല്ല. Admin-നോട് permission ചോദിക്കൂ.",
          );
          return;
        }
        setJobs(jj.jobs || []);
      }
      if (whoRole !== "admin") return;
      const [sr, dr] = await Promise.all([
        fetch("/api/print-station/settings", { cache: "no-store" }),
        fetch("/api/print-station/drive/status", { cache: "no-store" }),
      ]);
      const sj = await sr.json(),
        dj = await dr.json();
      if (!sr.ok) throw Error(sj.error);
      const loaded = sj.settings || {};
      setS({
        ...initial,
        ...loaded,
        pricing: { ...initial.pricing, ...(loaded.pricing || {}) },
        location: { ...initial.location, ...(loaded.location || {}) },
        qr: { ...initial.qr, ...(loaded.qr || {}) },
        payment: normalizePaymentSettings(loaded.payment),
        driveCleanup: normalizeDriveCleanup(loaded.driveCleanup),
      });
      if (dr.ok) setDrive(dj);
      // Once-a-day opportunistic auto-cleanup (server dedupes per IST
      // day and respects the ON/OFF setting) + load audit history.
      await fetch("/api/print-station/drive/cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action: "auto" }),
      }).catch(() => null);
      const cr = await fetch("/api/print-station/drive/cleanup", {
        cache: "no-store",
      }).catch(() => null);
      if (cr?.ok) setCleanupLog((await cr.json()).log || []);
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Could not load settings.");
    } finally {
      setBusy(false);
    }
  }, [router, settingsMode]);
  useEffect(() => {
    if (settingsMode) return;
    const timer = window.setInterval(() => {
      fetch("/api/print-station/jobs", { cache: "no-store" })
        .then((r) => (r.ok ? r.json() : null))
        .then((j) => {
          if (j?.jobs) setJobs(j.jobs);
        })
        .catch(() => {});
    }, 30000);
    return () => window.clearInterval(timer);
  }, [settingsMode]);
  useEffect(() => {
    load();
    const cookie = document.cookie
      .split("; ")
      .find((x) => x.startsWith("print_station_drive_error="));
    if (cookie) {
      try {
        setMsg(decodeURIComponent(cookie.split("=").slice(1).join("=")));
        document.cookie = "print_station_drive_error=; Max-Age=0; path=/";
      } catch {}
    }
  }, [load]);
  async function save() {
    setSaving(true);
    try {
      const r = await fetch("/api/print-station/settings", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ settings: s }),
      });
      const j = await r.json();
      if (!r.ok) throw Error(j.error);
      setS(j.settings);
      setMsg("Settings saved.");
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Save failed.");
    } finally {
      setSaving(false);
    }
  }
  async function testDrive() {
    setDriveTesting(true);
    try {
      const r = await fetch("/api/print-station/drive/test", {
        method: "POST",
      });
      const j = await r.json();
      if (!r.ok) throw Error(j.error || "Google Drive test failed.");
      setMsg(j.message + " (" + j.email + ")");
      await load();
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Google Drive test failed.");
    } finally {
      setDriveTesting(false);
    }
  }
  async function disconnect() {
    if (!confirm("Disconnect Google Drive?")) return;
    const r = await fetch("/api/print-station/drive/disconnect", {
      method: "POST",
    });
    const j = await r.json();
    if (!r.ok) {
      setMsg(j.error);
      return;
    }
    setDrive({ connected: false });
    setMsg("Google Drive disconnected.");
  }
  async function cleanupAction(action: "preview" | "clean") {
    if (
      action === "clean" &&
      !confirm(
        "Move the previewed old date folders to Google Drive Trash? They stay recoverable in Drive Trash for a period — this is not permanent delete.",
      )
    )
      return;
    setCleanupBusy(action);
    try {
      const r = await fetch("/api/print-station/drive/cleanup", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ action }),
      });
      const j = await r.json();
      if (!r.ok) throw Error(j.error || "Cleanup failed.");
      setCleanupPreview(j.results || []);
      if (action === "clean") {
        const trashed = (j.results || []).filter(
          (x: any) => x.action === "trashed",
        ).length;
        setMsg(
          trashed
            ? `${trashed} old date folder(s) moved to Drive Trash.`
            : "No old date folders to clean.",
        );
        const cr = await fetch("/api/print-station/drive/cleanup", {
          cache: "no-store",
        }).catch(() => null);
        if (cr?.ok) setCleanupLog((await cr.json()).log || []);
      }
    } catch (e) {
      setMsg(e instanceof Error ? e.message : "Cleanup failed.");
    } finally {
      setCleanupBusy("");
    }
  }
  const customerUrl = canonicalCustomerUrl(s.qr.customerUrl);
  async function updateJob(
    job: Record<string, unknown>,
    patch: { status?: string; payment_status?: string },
  ) {
    const r = await fetch("/api/print-station/jobs", {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ id: job.id, ...patch }),
    });
    const j = await r.json().catch(() => ({}));
    if (!r.ok) {
      setMsg(j.error || "Job update failed.");
      return;
    }
    setJobs((v) => v.map((x) => (x.id === job.id ? { ...x, ...patch } : x)));
  }
  function downloadPosterPng() {
    const canvas = document.getElementById(
      "print-station-qr-canvas",
    ) as HTMLCanvasElement | null;
    const poster = document.getElementById("print-station-poster");
    if (!canvas || !poster) return;
    // Compose a simple counter poster PNG: white page, title, QR, steps.
    const out = document.createElement("canvas");
    out.width = 1240;
    out.height = posterSize === "A4" ? 1754 : 1240;
    const ctx = out.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, out.width, out.height);
    ctx.fillStyle = "#2e1065";
    ctx.textAlign = "center";
    ctx.font = "900 64px sans-serif";
    ctx.fillText("AKSHAYA POOKIPARAMB", out.width / 2, 120);
    ctx.font = "700 40px sans-serif";
    ctx.fillStyle = "#6d28d9";
    ctx.fillText("Print Station", out.width / 2, 180);
    const qrSize = 760;
    ctx.drawImage(canvas, (out.width - qrSize) / 2, 240, qrSize, qrSize);
    ctx.fillStyle = "#1e293b";
    ctx.font = "700 44px sans-serif";
    ctx.fillText("Scan ചെയ്ത് print ചെയ്യൂ", out.width / 2, 240 + qrSize + 90);
    ctx.font = "400 32px sans-serif";
    ctx.fillText(
      "1. QR scan ചെയ്യൂ   2. File അയക്കൂ   3. Counter-ൽ print വാങ്ങൂ",
      out.width / 2,
      240 + qrSize + 160,
    );
    ctx.font = "400 28px monospace";
    ctx.fillStyle = "#64748b";
    ctx.fillText(customerUrl, out.width / 2, 240 + qrSize + 230);
    const a = document.createElement("a");
    a.href = out.toDataURL("image/png");
    a.download = `akshaya-print-station-qr-${posterSize}.png`;
    a.click();
  }
  const visibleJobs = jobs.filter((j) => {
    const options = (j.document_options || {}) as Record<string, unknown>;
    if (
      jobService !== "all" &&
      options.serviceId !== jobService &&
      j.paper_size !== jobService
    )
      return false;
    if (jobStatus !== "all" && j.status !== jobStatus) return false;
    if (jobSearch) {
      const hay =
        `${j.customer_name || ""} ${j.customer_mobile || ""} ${j.file_name || ""} ${j.paper_size || ""}`.toLowerCase();
      if (!hay.includes(jobSearch.toLowerCase())) return false;
    }
    return true;
  });
  const card =
    "rounded-3xl border border-white bg-white/95 p-5 shadow-lg shadow-violet-900/5";
  const field =
    "mt-1 w-full rounded-xl border border-slate-200 bg-white p-3 text-sm";
  return (
    <main className="min-h-screen bg-gradient-to-br from-violet-100 via-[#f7f4ff] to-amber-50 text-slate-800">
      <header className="sticky top-0 z-20 flex flex-wrap items-center justify-between gap-3 border-b border-white/70 bg-white/85 px-4 py-3 backdrop-blur-xl sm:px-6">
        <div className="flex items-center gap-3">
          <button
            onClick={() =>
              router.push(settingsMode ? "/dashboard/settings" : "/dashboard")
            }
            className="rounded-xl bg-white p-2"
            aria-label={settingsMode ? "Back to All Settings" : "Back to Dashboard"}
          >
            <ArrowLeft />
          </button>
          <div>
            <img
              src="/akshaya-pookiparamb-logo-violet.svg"
              alt=""
              className="h-10 w-10 object-contain"
            />
            <div>
              <h1 className="text-xl font-black">{settingsMode ? "Print Station Settings" : "Print Station"}</h1>
              <p className="text-xs text-slate-500">
                AKSHAYA POOKIPARAMB · {settingsMode ? "Settings · " : ""}{isAdmin ? "Admin" : "Staff"}
              </p>
            </div>
          </div>
        </div>
        <button
          onClick={load}
          disabled={busy}
          className="rounded-xl bg-white p-2"
        >
          <RefreshCw size={18} className={busy ? "animate-spin" : ""} />
        </button>
      </header>
      <div className="mx-auto max-w-6xl px-3 py-6 sm:px-6">
        {msg && (
          <p className="mb-4 rounded-xl bg-blue-50 p-3 text-sm text-blue-800">
            {msg}
          </p>
        )}
        <nav className="mb-4 flex gap-2 overflow-x-auto">
          {(settingsMode
            ? [
                ["pricing", "Pricing & Rules"],
                ["payment", "Payment"],
                ["qr", "QR Poster"],
                ["location", "Centre"],
                ["storage", "Google Drive"],
              ]
            : [
                ["overview", "Overview"],
                ["jobs", "Live Jobs"],
              ]
          ).map(([id, label]) => (
            <button
              key={id}
              onClick={() => setTab(id)}
              className={`shrink-0 rounded-full px-4 py-2.5 text-sm font-bold ${tab === id ? "bg-violet-600 text-white" : "bg-white/90 text-slate-600"}`}
            >
              {label}
            </button>
          ))}
          {!settingsMode && isAdmin && (
            <button
              onClick={() => router.push("/dashboard/settings/print-station")}
              title="Print Station settings moved to Settings"
              className="shrink-0 rounded-full border border-violet-200 bg-violet-50 px-4 py-2.5 text-sm font-bold text-violet-700"
            >
              ⚙ Settings → Settings
            </button>
          )}
        </nav>
        {settingsMode && role && !isAdmin && (
          <p className="mb-4 rounded-xl bg-rose-50 p-4 text-sm font-bold text-rose-700">
            Admin access required. Print Station settings admin-ന് മാത്രമാണ്.
          </p>
        )}
        {tab === "overview" && (
          <div className="grid gap-4 sm:grid-cols-3">
            <div className={card}>
              <p className="text-xs font-bold text-slate-400">TOTAL REQUESTS</p>
              <p className="mt-2 text-3xl font-black">{jobs.length}</p>
            </div>
            <div className={card}>
              <p className="text-xs font-bold text-slate-400">PENDING</p>
              <p className="mt-2 text-3xl font-black">
                {
                  jobs.filter((x) => ["pending", "queued"].includes(x.status))
                    .length
                }
              </p>
            </div>
            <div className={card}>
              <p className="text-xs font-bold text-slate-400">DRIVE STORAGE</p>
              <p className="mt-2 text-lg font-black">
                {drive.connected ? "Connected" : "Not connected"}
              </p>
            </div>
          </div>
        )}
        {tab === "jobs" && (
          <section className={card}>
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <h2 className="text-lg font-black">
                Live Jobs · Customer orders
              </h2>
              <span className="text-xs font-semibold text-slate-500">
                Auto-refresh 30s · {visibleJobs.length} shown
              </span>
            </div>
            <div className="mb-4 grid gap-2 sm:grid-cols-3">
              <label className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3">
                <Search size={16} className="text-slate-400" />
                <input
                  value={jobSearch}
                  onChange={(e) => setJobSearch(e.target.value)}
                  placeholder="Search name, mobile, file…"
                  className="w-full py-2.5 text-sm outline-none"
                />
              </label>
              <select
                value={jobService}
                onChange={(e) => setJobService(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              >
                <option value="all">All services</option>
                <option value="a4">A4 Print</option>
                <option value="idcopy">ID Card Copy</option>
                <option value="pvc">PVC ID Card</option>
                <option value="passport">Passport Photo</option>
                <option value="mini">Mini Print / Collage</option>
              </select>
              <select
                value={jobStatus}
                onChange={(e) => setJobStatus(e.target.value)}
                className="rounded-xl border border-slate-200 bg-white px-3 py-2.5 text-sm"
              >
                <option value="all">All status</option>
                <option value="pending">Pending</option>
                <option value="done">Done</option>
              </select>
            </div>
            <div className="space-y-3">
              {visibleJobs.map((j) => {
                const options = (j.document_options || {}) as Record<
                  string,
                  unknown
                >;
                const lines = describeOptions(
                  String(options.serviceId || j.paper_size || ""),
                  options,
                );
                return (
                  <article
                    key={j.id}
                    className="rounded-2xl border border-violet-100 bg-white p-4"
                  >
                    <div className="flex flex-wrap items-start justify-between gap-3">
                      <div className="min-w-0">
                        <b className="block truncate">
                          {j.paper_size} · {j.customer_name}
                        </b>
                        <p className="text-xs text-slate-500">
                          {new Date(j.created_at).toLocaleString("en-IN")}
                          {j.customer_mobile ? ` · ${j.customer_mobile}` : ""}
                        </p>
                        <p className="mt-1 truncate text-sm text-slate-600">
                          {j.file_name}
                        </p>
                        {lines.length > 0 && (
                          <div className="mt-2 flex flex-wrap gap-1.5">
                            {lines.map((line) => (
                              <span
                                key={line}
                                className="rounded-full bg-violet-50 px-2 py-1 text-[11px] font-bold text-violet-900"
                              >
                                {line}
                              </span>
                            ))}
                            <span className="rounded-full bg-slate-100 px-2 py-1 text-[11px] font-bold text-slate-600">
                              Copies: {j.copies}
                            </span>
                          </div>
                        )}
                      </div>
                      <div className="text-right">
                        <p className="text-lg font-black">
                          ₹{Number(j.amount || 0).toFixed(2)}
                        </p>
                        <p className="text-xs text-slate-500">
                          {j.payment_method === "gpay" ? "Google Pay" : "Cash"}{" "}
                          · {j.payment_status || "pending"}
                        </p>
                        <span
                          className={
                            "mt-1 inline-block rounded-full px-2 py-1 text-[11px] font-black " +
                            (j.status === "done"
                              ? "bg-emerald-100 text-emerald-800"
                              : "bg-amber-100 text-amber-800")
                          }
                        >
                          {j.status === "done" ? "Done" : "Pending"}
                        </span>
                      </div>
                    </div>
                    <div className="mt-3 flex flex-wrap gap-2">
                      {j.drive_file_url && (
                        <a
                          href={j.drive_file_url}
                          target="_blank"
                          rel="noreferrer"
                          className="inline-flex items-center gap-1 rounded-xl bg-violet-600 px-3 py-2 text-xs font-bold text-white"
                        >
                          <ExternalLink size={14} /> Open / Download file
                        </a>
                      )}
                      {j.status !== "done" ? (
                        <button
                          onClick={() => updateJob(j, { status: "done" })}
                          className="rounded-xl bg-emerald-600 px-3 py-2 text-xs font-bold text-white"
                        >
                          Mark done
                        </button>
                      ) : (
                        <button
                          onClick={() => updateJob(j, { status: "pending" })}
                          className="rounded-xl border px-3 py-2 text-xs font-bold"
                        >
                          Reopen
                        </button>
                      )}
                      {j.payment_status !== "paid" ? (
                        <button
                          onClick={() =>
                            updateJob(j, { payment_status: "paid" })
                          }
                          className="rounded-xl border border-emerald-300 px-3 py-2 text-xs font-bold text-emerald-700"
                        >
                          Payment received
                        </button>
                      ) : (
                        <button
                          onClick={() =>
                            updateJob(j, { payment_status: "pending" })
                          }
                          className="rounded-xl border px-3 py-2 text-xs font-bold"
                        >
                          Payment pending
                        </button>
                      )}
                    </div>
                  </article>
                );
              })}
              {!visibleJobs.length && (
                <p className="py-8 text-center text-sm text-slate-400">
                  No customer requests yet.
                </p>
              )}
            </div>
          </section>
        )}
        {tab === "pricing" && isAdmin && (
          <section className={card}>
            <h2 className="mb-1 text-lg font-black">
              Customer services & pricing
            </h2>
            <p className="mb-4 text-sm text-slate-500">
              Add all services and prices shown to customers.
            </p>
            <div className="space-y-2">
              {s.pricing.services.map((x, i) => (
                <div
                  key={x.id}
                  className="grid grid-cols-[1fr_110px_40px] gap-2"
                >
                  <input
                    className={field}
                    value={x.name}
                    onChange={(e) =>
                      setS((v) => ({
                        ...v,
                        pricing: {
                          ...v.pricing,
                          services: v.pricing.services.map((z, k) =>
                            k === i ? { ...z, name: e.target.value } : z,
                          ),
                        },
                      }))
                    }
                  />
                  <input
                    type="number"
                    min="0"
                    className={field}
                    value={x.price}
                    onChange={(e) =>
                      setS((v) => ({
                        ...v,
                        pricing: {
                          ...v.pricing,
                          services: v.pricing.services.map((z, k) =>
                            k === i
                              ? { ...z, price: Number(e.target.value) }
                              : z,
                          ),
                        },
                      }))
                    }
                  />
                  <button
                    onClick={() =>
                      setS((v) => ({
                        ...v,
                        pricing: {
                          ...v.pricing,
                          services: v.pricing.services.filter(
                            (_, k) => k !== i,
                          ),
                        },
                      }))
                    }
                    className="text-rose-600"
                  >
                    <Trash2 />
                  </button>
                </div>
              ))}
            </div>
            <button
              onClick={() =>
                setS((v) => ({
                  ...v,
                  pricing: {
                    ...v.pricing,
                    services: [
                      ...v.pricing.services,
                      {
                        id: crypto.randomUUID(),
                        name: "New service",
                        price: 0,
                      },
                    ],
                  },
                }))
              }
              className="mt-4 inline-flex items-center gap-2 rounded-xl border px-4 py-2 text-sm font-bold"
            >
              <Plus size={16} /> Add service
            </button>
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <label className="block text-sm font-semibold">
                ID Card Copy — B&W sheet rate (₹)
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  className={field}
                  value={s.pricing.blackWhite}
                  onChange={(e) =>
                    setS((v) => ({
                      ...v,
                      pricing: {
                        ...v.pricing,
                        blackWhite: Number(e.target.value),
                      },
                    }))
                  }
                />
              </label>
              <label className="block text-sm font-semibold">
                ID Card Copy — Colour sheet rate (₹)
                <input
                  type="number"
                  min="0"
                  step="0.5"
                  className={field}
                  value={s.pricing.colour}
                  onChange={(e) =>
                    setS((v) => ({
                      ...v,
                      pricing: {
                        ...v.pricing,
                        colour: Number(e.target.value),
                      },
                    }))
                  }
                />
              </label>
              <label className="block text-sm font-semibold">
                A4 B&W page rate (₹, blank = A4 service price)
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  className={field}
                  value={s.pricing.a4BlackWhite ?? ""}
                  placeholder="Service price"
                  onChange={(e) =>
                    setS((v) => ({
                      ...v,
                      pricing: {
                        ...v.pricing,
                        a4BlackWhite:
                          e.target.value === "" ? null : Number(e.target.value),
                      },
                    }))
                  }
                />
              </label>
              <label className="block text-sm font-semibold">
                A4 Colour page rate (₹, blank = A4 service price)
                <input
                  type="number"
                  min="0"
                  step="0.1"
                  className={field}
                  value={s.pricing.a4Colour ?? ""}
                  placeholder="Service price"
                  onChange={(e) =>
                    setS((v) => ({
                      ...v,
                      pricing: {
                        ...v.pricing,
                        a4Colour:
                          e.target.value === "" ? null : Number(e.target.value),
                      },
                    }))
                  }
                />
              </label>
            </div>
            <label className="mt-4 block text-sm font-semibold">
              Minimum copies
              <input
                type="number"
                min="1"
                className={field}
                value={s.pricing.minimumCopies}
                onChange={(e) =>
                  setS((v) => ({
                    ...v,
                    pricing: {
                      ...v.pricing,
                      minimumCopies: Number(e.target.value),
                    },
                  }))
                }
              />
            </label>
            <button
              onClick={save}
              disabled={saving}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 font-bold text-white"
            >
              <Save size={16} />
              {saving ? "Saving…" : "Save pricing"}
            </button>
          </section>
        )}
        {tab === "payment" && isAdmin && (
          <section className={card}>
            <h2 className="mb-1 text-lg font-black">Payment options</h2>
            <p className="mb-4 text-sm text-slate-500">
              Customer order-ന്റെ അവസാനം ഈ payment options കാണും. Charge
              pricing-ൽ നിന്ന് തന്നെ കാണിക്കും.
            </p>
            <div className="space-y-3">
              <label className="flex items-center justify-between rounded-2xl border border-violet-100 bg-white p-4 text-sm font-bold">
                Cash · കയ്യിൽ
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-violet-600"
                  checked={s.payment.cashEnabled}
                  onChange={(e) =>
                    setS((v) => ({
                      ...v,
                      payment: { ...v.payment, cashEnabled: e.target.checked },
                    }))
                  }
                />
              </label>
              <label className="flex items-center justify-between rounded-2xl border border-violet-100 bg-white p-4 text-sm font-bold">
                Google Pay
                <input
                  type="checkbox"
                  className="h-5 w-5 accent-violet-600"
                  checked={s.payment.gpayEnabled}
                  onChange={(e) =>
                    setS((v) => ({
                      ...v,
                      payment: { ...v.payment, gpayEnabled: e.target.checked },
                    }))
                  }
                />
              </label>
              {!s.payment.cashEnabled && !s.payment.gpayEnabled && (
                <p className="rounded-xl bg-amber-50 p-3 text-sm font-bold text-amber-900">
                  ഒരു payment option എങ്കിലും ON ആക്കൂ — ഇല്ലെങ്കിൽ Cash തന്നെ
                  കാണിക്കും.
                </p>
              )}
              <label className="block text-sm font-semibold">
                Google Pay name (customer-ന് കാണിക്കും, optional)
                <input
                  className={field}
                  value={s.payment.gpayName}
                  placeholder="ഉദാ: AKSHAYA POOKIPARAMB"
                  onChange={(e) =>
                    setS((v) => ({
                      ...v,
                      payment: { ...v.payment, gpayName: e.target.value },
                    }))
                  }
                />
              </label>
              <label className="block text-sm font-semibold">
                Google Pay UPI ID (optional — ഇട്ടാൽ മാത്രം customer-ന് കാണിക്കും)
                <input
                  className={field}
                  value={s.payment.gpayUpiId}
                  placeholder="name@okbank"
                  onChange={(e) =>
                    setS((v) => ({
                      ...v,
                      payment: { ...v.payment, gpayUpiId: e.target.value },
                    }))
                  }
                />
              </label>
              <label className="block text-sm font-semibold">
                Payment note (optional)
                <input
                  className={field}
                  value={s.payment.gpayNote}
                  placeholder="ഉദാ: Payment ചെയ്ത ശേഷം counter-ൽ കാണിക്കൂ"
                  onChange={(e) =>
                    setS((v) => ({
                      ...v,
                      payment: { ...v.payment, gpayNote: e.target.value },
                    }))
                  }
                />
              </label>
              <p className="text-xs text-slate-500">
                UPI ID ഒഴിച്ചിട്ടാൽ customer-ന് counter-ലെ QR scan ചെയ്യാൻ
                പറയും. Payment method Live Jobs-ൽ കാണും.
              </p>
            </div>
            <button
              onClick={save}
              disabled={saving}
              className="mt-5 inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 font-bold text-white"
            >
              <Save size={16} />
              {saving ? "Saving…" : "Save payment"}
            </button>
          </section>
        )}
        {tab === "qr" && isAdmin && (
          <section className={card}>
            <style>{`
              @media print {
                body * { visibility: hidden !important; }
                #print-station-poster, #print-station-poster * {
                  visibility: visible !important;
                }
                #print-station-poster {
                  position: fixed !important;
                  inset: 0 !important;
                  margin: 0 !important;
                  box-shadow: none !important;
                  border: none !important;
                }
                @page { size: ${"${posterSize}"} portrait; margin: 10mm; }
              }
            `}</style>
            <h2 className="text-lg font-black">Customer QR Poster</h2>
            <p className="mt-1 text-sm text-slate-500">
              Counter-ൽ ഒട്ടിക്കാൻ print ചെയ്യൂ. QR എപ്പോഴും live website-ലേക്ക് തന്നെ
              പോകും.
            </p>
            <div className="mt-4 flex flex-wrap items-center gap-2">
              {(["A4", "A5"] as const).map((size) => (
                <button
                  key={size}
                  onClick={() => setPosterSize(size)}
                  className={
                    "rounded-full px-4 py-2 text-sm font-bold " +
                    (posterSize === size
                      ? "bg-violet-600 text-white"
                      : "bg-slate-100 text-slate-600")
                  }
                >
                  {size}
                </button>
              ))}
              <button
                onClick={() => window.print()}
                className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-4 py-2.5 text-sm font-bold text-white"
              >
                <Printer size={16} /> Print poster
              </button>
              <button
                onClick={downloadPosterPng}
                className="inline-flex items-center gap-2 rounded-xl border border-violet-200 px-4 py-2.5 text-sm font-bold text-violet-800"
              >
                <Download size={16} /> Download PNG
              </button>
              <button
                onClick={async () => {
                  await navigator.clipboard.writeText(customerUrl);
                  setCopied(true);
                  window.setTimeout(() => setCopied(false), 2000);
                }}
                className="inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold"
              >
                {copied ? <Check size={16} /> : <Copy size={16} />}
                {copied ? "Copied" : "Copy link"}
              </button>
              <a
                href={customerUrl}
                target="_blank"
                rel="noreferrer"
                className="inline-flex items-center gap-2 rounded-xl border px-4 py-2.5 text-sm font-bold"
              >
                Open portal <ExternalLink size={16} />
              </a>
            </div>
            <label className="mt-4 block text-sm font-semibold">
              Customer portal URL (live website only)
              <input
                className={field}
                value={s.qr.customerUrl}
                onChange={(e) =>
                  setS((v) => ({
                    ...v,
                    qr: { ...v.qr, customerUrl: e.target.value },
                  }))
                }
                onBlur={() =>
                  setS((v) => ({
                    ...v,
                    qr: {
                      ...v.qr,
                      customerUrl: canonicalCustomerUrl(v.qr.customerUrl),
                    },
                  }))
                }
              />
              <span className="mt-1 block text-xs font-normal text-slate-500">
                QR points to: {customerUrl}
              </span>
            </label>
            <div
              id="print-station-poster"
              className="mx-auto mt-6 w-full max-w-[520px] rounded-3xl border border-violet-100 bg-white p-8 text-center shadow-lg"
              style={{
                aspectRatio: posterSize === "A4" ? "210 / 297" : "148 / 210",
              }}
            >
              <img
                src="/akshaya-pookiparamb-logo-violet.svg"
                alt="AKSHAYA POOKIPARAMB"
                className="mx-auto h-20 w-20 object-contain"
              />
              <h3 className="mt-2 text-2xl font-black tracking-tight text-violet-950">
                AKSHAYA POOKIPARAMB
              </h3>
              <p className="text-sm font-bold text-violet-700">
                അക്ഷയ പൂക്കിപ്പറമ്പ് · Print Station
              </p>
              <div className="mx-auto my-6 inline-block rounded-3xl border-4 border-violet-600 bg-white p-4">
                <QRCodeSVG
                  value={customerUrl}
                  size={240}
                  level="H"
                  includeMargin
                />
                <span className="hidden">
                  <QRCodeCanvas
                    id="print-station-qr-canvas"
                    value={customerUrl}
                    size={760}
                    level="H"
                    includeMargin
                  />
                </span>
              </div>
              <p className="text-2xl font-black text-slate-900">
                Scan ചെയ്ത് print ചെയ്യൂ
              </p>
              <ol className="mx-auto mt-4 max-w-sm space-y-1 text-left text-base font-semibold text-slate-700">
                <li>1. QR scan ചെയ്യൂ</li>
                <li>2. File / photo അയക്കൂ</li>
                <li>3. Counter-ൽ print വാങ്ങൂ</li>
              </ol>
              <p className="mt-5 break-all text-xs text-slate-500">
                {customerUrl.replace("https://", "")}
              </p>
            </div>
          </section>
        )}
        {tab === "location" && isAdmin && (
          <section className={card}>
            <h2 className="mb-1 flex items-center gap-2 text-lg font-black">
              <MapPin /> Centre
            </h2>
            <p className="mb-4 text-sm text-slate-500">
              Location verification ഒഴിവാക്കിയിട്ടുണ്ട് — customer-ന് GPS
              permission വേണ്ട. Centre name customer portal-ൽ കാണും.
            </p>
            <label className="block text-sm font-semibold">
              Centre name
              <input
                className={field}
                value={s.location.name}
                onChange={(e) =>
                  setS((v) => ({
                    ...v,
                    location: { ...v.location, name: e.target.value },
                  }))
                }
              />
            </label>
            <label className="mt-3 block text-sm font-semibold">
              Address
              <textarea
                className={field}
                value={s.location.address}
                onChange={(e) =>
                  setS((v) => ({
                    ...v,
                    location: { ...v.location, address: e.target.value },
                  }))
                }
              />
            </label>
            <button
              onClick={save}
              disabled={saving}
              className="mt-4 rounded-xl bg-violet-600 px-5 py-3 font-bold text-white"
            >
              Save centre
            </button>
          </section>
        )}
        {tab === "storage" && isAdmin && (
          <div className="grid gap-4 lg:grid-cols-2">
            <section className={card}>
              <h2 className="flex items-center gap-2 text-lg font-black">
                <Cloud className="text-violet-600" /> Google Drive storage
              </h2>
              {drive.connected ? (
                <>
                  <p className="mt-3 font-bold text-emerald-700">
                    Connected: {drive.account?.email}
                  </p>
                  <p className="mt-1 text-sm text-slate-500">
                    {drive.account?.folderName}
                  </p>
                  <a
                    className="mt-3 inline-flex items-center gap-2 text-sm font-bold text-violet-700"
                    target="_blank"
                    href={
                      "https://drive.google.com/drive/folders/" +
                      drive.account?.folderId
                    }
                  >
                    Open folder <Link2 size={15} />
                  </a>
                  <div className="mt-4 flex flex-wrap gap-2">
                    <button
                      onClick={testDrive}
                      disabled={driveTesting}
                      className="rounded-xl border border-violet-200 px-4 py-3 text-sm font-bold text-violet-700"
                    >
                      {driveTesting ? "Checking…" : "Test connection"}
                    </button>
                    <button
                      onClick={() =>
                        (location.href = "/api/print-station/drive/auth")
                      }
                      className="rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white"
                    >
                      Connect another account
                    </button>
                    <button
                      onClick={disconnect}
                      className="rounded-xl border border-rose-200 px-4 py-3 text-sm font-bold text-rose-600"
                    >
                      <Unplug size={15} />
                    </button>
                  </div>
                </>
              ) : (
                <>
                  <p className="mt-3 text-sm text-slate-500">
                    Connect the Google account where customer documents should
                    be stored.
                  </p>
                  <button
                    onClick={() =>
                      (location.href = "/api/print-station/drive/auth")
                    }
                    className="mt-4 rounded-xl bg-violet-600 px-5 py-3 font-bold text-white"
                  >
                    Connect Google Drive
                  </button>
                </>
              )}
            </section>
            <section className={card}>
              <CloudOff className="mb-2 text-slate-400" />
              <h3 className="font-bold">Automatic customer file storage</h3>
              <p className="mt-2 text-sm text-slate-500">
                Customer uploads are sent to the connected Print Station
                folder, inside a folder named for that day&apos;s date (IST,
                e.g. 2026-12-29) — created automatically each day. Printer
                and Windows Agent are not required.
              </p>
            </section>
            <section className={card + " lg:col-span-2"}>
              <h3 className="flex items-center gap-2 font-bold">
                <Trash2 className="text-violet-600" /> Auto-delete old date
                folders
              </h3>
              <p className="mt-2 text-sm text-slate-500">
                Date folders older than the keep-days move to Google Drive{" "}
                <b>Trash</b> automatically (daily) — recoverable from Drive
                Trash for a period, never permanent delete. Keep 2 days =
                today + previous 2 days stay, older folders go to Trash.
                Folders with pending (not yet printed) jobs are skipped.
                <br />
                പഴയ date folder-കൾ automatic ആയി Drive Trash-ലേക്ക്
                മാറ്റും. Permanent delete അല്ല, Trash-ൽ നിന്ന് തിരിച്ചെടുക്കാം.
                Print ചെയ്യാത്ത job ഉള്ള folder ഒഴിവാക്കും.
              </p>
              <div className="mt-4 flex flex-wrap items-center gap-4">
                <label className="flex items-center gap-2 font-bold">
                  <input
                    type="checkbox"
                    checked={s.driveCleanup.enabled}
                    onChange={(e) =>
                      setS((v) => ({
                        ...v,
                        driveCleanup: {
                          ...v.driveCleanup,
                          enabled: e.target.checked,
                        },
                      }))
                    }
                    className="h-5 w-5 accent-violet-600"
                  />
                  Auto-delete {s.driveCleanup.enabled ? "ON" : "OFF"}
                </label>
                <label className="flex items-center gap-2 font-bold">
                  Keep
                  <select
                    value={s.driveCleanup.keepDays}
                    onChange={(e) =>
                      setS((v) => ({
                        ...v,
                        driveCleanup: {
                          ...v.driveCleanup,
                          keepDays: Number(e.target.value),
                        },
                      }))
                    }
                    className="rounded-lg border border-slate-300 px-3 py-2"
                  >
                    {[1, 2, 3, 7].map((d) => (
                      <option key={d} value={d}>
                        {d} day{d > 1 ? "s" : ""}
                      </option>
                    ))}
                  </select>
                </label>
                <span className="text-sm text-slate-500">
                  Change ചെയ്താൽ താഴെയുള്ള Save all settings അമർത്തുക.
                </span>
              </div>
              <div className="mt-4 flex flex-wrap gap-2">
                <button
                  onClick={() => cleanupAction("preview")}
                  disabled={!!cleanupBusy || !drive.connected}
                  className="rounded-xl border border-violet-200 px-4 py-3 text-sm font-bold text-violet-700 disabled:opacity-50"
                >
                  {cleanupBusy === "preview"
                    ? "Checking…"
                    : "Preview — what will be deleted?"}
                </button>
                <button
                  onClick={() => cleanupAction("clean")}
                  disabled={!!cleanupBusy || !drive.connected}
                  className="rounded-xl bg-violet-600 px-4 py-3 text-sm font-bold text-white disabled:opacity-50"
                >
                  {cleanupBusy === "clean" ? "Cleaning…" : "Clean now"}
                </button>
              </div>
              {cleanupPreview !== null && (
                <div className="mt-4 rounded-xl bg-slate-50 p-4 text-sm">
                  {cleanupPreview.length === 0 ? (
                    <p className="font-bold text-emerald-700">
                      No old date folders — nothing to delete.
                    </p>
                  ) : (
                    <ul className="space-y-1">
                      {cleanupPreview.map((r: any) => (
                        <li key={r.id} className="flex flex-wrap gap-2">
                          <b>{r.name}</b>
                          <span className="text-slate-500">
                            {r.fileCount} file(s)
                          </span>
                          <span
                            className={
                              r.action === "skipped-pending"
                                ? "font-bold text-amber-600"
                                : r.action === "error"
                                  ? "font-bold text-rose-600"
                                  : "font-bold text-violet-700"
                            }
                          >
                            {r.action === "would-trash"
                              ? "→ Drive Trash"
                              : r.action === "trashed"
                                ? "✓ Moved to Trash"
                                : r.action === "skipped-pending"
                                  ? `Skipped — ${r.pendingCount} pending job file(s)`
                                  : `Error: ${r.error || ""}`}
                          </span>
                        </li>
                      ))}
                    </ul>
                  )}
                </div>
              )}
              {cleanupLog.length > 0 && (
                <div className="mt-4 text-sm">
                  <p className="font-bold">
                    Last cleanup:{" "}
                    {new Date(cleanupLog[0].at).toLocaleString("en-IN", {
                      timeZone: "Asia/Kolkata",
                    })}{" "}
                    ({cleanupLog[0].trigger}, keep {cleanupLog[0].keepDays}{" "}
                    days)
                  </p>
                  <ul className="mt-2 space-y-1 text-slate-500">
                    {cleanupLog.slice(0, 5).map((entry: any, i: number) => (
                      <li key={i}>
                        {new Date(entry.at).toLocaleDateString("en-IN", {
                          timeZone: "Asia/Kolkata",
                        })}{" "}
                        · {entry.trigger} · {entry.actor} ·{" "}
                        {
                          (entry.results || []).filter(
                            (x: any) => x.action === "trashed",
                          ).length
                        }{" "}
                        folder(s) to Trash
                        {(entry.results || []).some(
                          (x: any) => x.action === "skipped-pending",
                        )
                          ? " · pending-job folder(s) skipped"
                          : ""}
                      </li>
                    ))}
                  </ul>
                </div>
              )}
            </section>
          </div>
        )}
        {settingsMode && isAdmin && (
          <div className="mt-5 flex justify-end">
            <button
              onClick={save}
              disabled={saving}
              className="inline-flex items-center gap-2 rounded-xl bg-violet-600 px-5 py-3 font-bold text-white"
            >
              <Save size={16} />
              Save all settings
            </button>
          </div>
        )}
      </div>
    </main>
  );
}
