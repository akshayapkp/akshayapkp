"use client";

/**
 * Malayalam calendar — dashboard topbar icon beside the notification bell.
 * Click opens a popup month calendar: Gregorian date prominent, Malayalam
 * (Kollavarsham) date small under it, Sundays/second Saturdays/Kerala
 * government holidays in red, holiday list below, day detail with
 * nakshatra. Conversion via the MIT `kollavarsham` package, dynamically
 * imported on first open so it never weighs down dashboard load.
 * Holidays: built-in Gazette list (Dec 2026 + 2027) merged with the
 * automatic feeds from /api/calendar-holidays; feed failure = fallback.
 * Staff dashboard only; homepage untouched.
 */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { useFeatureAccess } from "@/app/components/FeatureGate";
import {
  BellRing,
  CalendarDays,
  Check,
  ChevronLeft,
  ChevronRight,
  Pencil,
  Plus,
  Trash2,
} from "lucide-react";
import { confirmPopup } from "@/lib/components/AppPopup";
import {
  BUILTIN_HOLIDAYS,
  GREGORIAN_MONTHS_ML,
  WEEKDAYS_ML,
  WEEKDAYS_ML_SHORT,
  buildMonthGrid,
  dateStr,
  eraSpanLabel,
  fullMalayalamDateLabel,
  holidaysOn,
  isSecondSaturday,
  isSunday,
  mergeHolidays,
  monthHolidayList,
  parseDateStr,
  sanitiseHolidays,
  shiftMonth,
  weekdayOf,
  type CalendarHoliday,
  type MalayalamDateInfo,
} from "@/lib/malayalam-calendar";
import { todayInKerala } from "@/lib/notices-bell";
import {
  REMINDER_TYPES,
  addCustomType,
  addReminder,
  dueToday,
  overdueReminders,
  reminderBadgeCount,
  reminderCountsByDate,
  reminderHeading,
  remindersOn,
  removeReminder,
  sanitiseCustomTypes,
  sanitiseReminders,
  setReminderDone,
  updateReminder,
  validateReminder,
  type CalendarReminder,
  type CustomReminderType,
  type ReminderType,
} from "@/lib/calendar-reminders";

const LOCAL_REMINDERS_KEY = "calendar_reminders_local_v1";

type Converter = (date: string) => MalayalamDateInfo | null;

let converterPromise: Promise<Converter> | null = null;
const conversionCache = new Map<string, MalayalamDateInfo | null>();

function loadConverter(): Promise<Converter> {
  if (!converterPromise) {
    converterPromise = import("kollavarsham").then((mod) => {
      const kv = new mod.Kollavarsham({
        system: "SuryaSiddhanta",
        latitude: 10.0, // Kerala
        longitude: 76.3,
      });
      return (date: string) => {
        if (conversionCache.has(date)) return conversionCache.get(date) ?? null;
        const p = parseDateStr(date);
        let info: MalayalamDateInfo | null = null;
        if (p) {
          try {
            // Midday IST (06:00 UTC) so the civil date is unambiguous.
            const r = kv.fromGregorianDate(new Date(Date.UTC(p.year, p.month0, p.day, 6, 0)));
            info = {
              year: r.year,
              masaMl: String(r.mlMasaName || "").trim(),
              day: r.date,
              nakshatraMl: String(r.mlNaksatraName || "").trim() || undefined,
            };
            if (!info.masaMl || !info.day) info = null;
          } catch {
            info = null;
          }
        }
        conversionCache.set(date, info);
        return info;
      };
    });
  }
  return converterPromise;
}

export default function MalayalamCalendar({ buttonClassName }: { buttonClassName?: string }) {
  const featureAccess = useFeatureAccess("Malayalam Calendar & Reminders");
  const today = todayInKerala();
  const todayParts = parseDateStr(today) ?? { year: 2026, month0: 11, day: 29 };

  const [open, setOpen] = useState(false);
  const [view, setView] = useState({ year: todayParts.year, month0: todayParts.month0 });
  const [selected, setSelected] = useState(today);
  const [convert, setConvert] = useState<Converter | null>(null);
  const [holidays, setHolidays] = useState<CalendarHoliday[]>(BUILTIN_HOLIDAYS);
  const [position, setPosition] = useState({ top: 0, left: 0 });

  const wrapRef = useRef<HTMLDivElement>(null);
  const buttonRef = useRef<HTMLButtonElement>(null);
  const feedFetchedRef = useRef(false);

  /* ---------------- reminders (shared across centre PCs) ---------------- */
  const [reminders, setReminders] = useState<CalendarReminder[]>([]);
  const [customTypes, setCustomTypes] = useState<CustomReminderType[]>([]);
  const [typeSearch, setTypeSearch] = useState("");
  const [fNewType, setFNewType] = useState("");
  const [syncError, setSyncError] = useState<string | null>(null);
  const [formOpen, setFormOpen] = useState(false);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [fType, setFType] = useState<ReminderType>("passport");
  const [fTitle, setFTitle] = useState("");
  const [fName, setFName] = useState("");
  const [fRef, setFRef] = useState("");
  const [fNote, setFNote] = useState("");
  const [fTime, setFTime] = useState("");
  const [formError, setFormError] = useState<string | null>(null);
  const [saving, setSaving] = useState(false);

  const badgeCount = reminderBadgeCount(reminders, today);
  const todayReminders = dueToday(reminders, today);
  const overdue = overdueReminders(reminders, today);
  const selectedReminders = remindersOn(reminders, selected);
  const countsByDate = useMemo(() => reminderCountsByDate(reminders), [reminders]);

  const saveLocalFallback = useCallback(
    (list: CalendarReminder[], types: CustomReminderType[] = []) => {
      try {
        localStorage.setItem(
          LOCAL_REMINDERS_KEY,
          JSON.stringify({ reminders: list, customTypes: types, pending: true }),
        );
      } catch {
        /* storage unavailable */
      }
    },
    [],
  );

  // Load reminders on dashboard mount (badge must show without opening).
  // A pending local fallback from a failed sync is pushed first.
  useEffect(() => {
    let cancelled = false;
    (async () => {
      let localPending: CalendarReminder[] | null = null;
      let localTypes: CustomReminderType[] = [];
      try {
        const raw = localStorage.getItem(LOCAL_REMINDERS_KEY);
        if (raw) {
          const parsed = JSON.parse(raw) as {
            reminders?: unknown;
            customTypes?: unknown;
            pending?: boolean;
          };
          if (parsed?.pending) {
            localPending = sanitiseReminders(parsed.reminders);
            localTypes = sanitiseCustomTypes(parsed.customTypes);
          }
        }
      } catch {
        localPending = null;
      }
      try {
        if (localPending) {
          const res = await fetch("/api/calendar-reminders", {
            method: "PUT",
            headers: { "content-type": "application/json" },
            body: JSON.stringify({ reminders: localPending, customTypes: localTypes }),
          });
          if (!res.ok) throw new Error(String(res.status));
          const data = await res.json();
          if (cancelled) return;
          setReminders(sanitiseReminders(data?.reminders));
          setCustomTypes(sanitiseCustomTypes(data?.customTypes));
          localStorage.removeItem(LOCAL_REMINDERS_KEY);
          setSyncError(null);
          return;
        }
        const res = await fetch("/api/calendar-reminders", { cache: "no-store" });
        if (!res.ok) throw new Error(String(res.status));
        const data = await res.json();
        if (!cancelled) {
          setReminders(sanitiseReminders(data?.reminders));
          setCustomTypes(sanitiseCustomTypes(data?.customTypes));
        }
      } catch {
        if (cancelled) return;
        if (localPending) {
          setReminders(localPending);
          setCustomTypes(localTypes);
          setSyncError("Reminders sync ആയില്ല — ഈ computer-ൽ save ചെയ്തിട്ടുണ്ട്, നഷ്ടപ്പെടില്ല.");
        }
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  const mutateReminders = useCallback(
    async (
      payload: Record<string, unknown>,
      optimistic: CalendarReminder[],
      optimisticTypes?: CustomReminderType[],
    ) => {
      setReminders(optimistic);
      if (optimisticTypes) setCustomTypes(optimisticTypes);
      setSaving(true);
      try {
        const res = await fetch("/api/calendar-reminders", {
          method: "POST",
          headers: { "content-type": "application/json" },
          body: JSON.stringify(payload),
        });
        const data = await res.json().catch(() => null);
        if (!res.ok) throw new Error(data?.error || String(res.status));
        setReminders(sanitiseReminders(data?.reminders));
        setCustomTypes(sanitiseCustomTypes(data?.customTypes));
        try {
          localStorage.removeItem(LOCAL_REMINDERS_KEY);
        } catch {
          /* ignore */
        }
        setSyncError(null);
        return true;
      } catch {
        // Never silently lose the entry: keep it locally, say so clearly.
        saveLocalFallback(optimistic, optimisticTypes ?? customTypes);
        setSyncError("Reminders sync ആയില്ല — ഈ computer-ൽ save ചെയ്തിട്ടുണ്ട്, നഷ്ടപ്പെടില്ല.");
        return false;
      } finally {
        setSaving(false);
      }
    },
    [saveLocalFallback, customTypes],
  );

  const resetForm = useCallback(() => {
    setEditingId(null);
    setFType("passport");
    setFTitle("");
    setFName("");
    setFRef("");
    setFNote("");
    setFTime("");
    setFNewType("");
    setTypeSearch("");
    setFormError(null);
  }, []);

  const submitReminder = useCallback(async () => {
    let effectiveType: ReminderType = fType;
    let effectiveTypeLabel: string | undefined;
    let nextCustomTypes = customTypes;
    if (fType === "__new") {
      if (!fNewType.trim()) {
        setFormError("പുതിയ തരം എഴുതൂ.");
        return;
      }
      const added = addCustomType(customTypes, fNewType);
      nextCustomTypes = added.customTypes;
      effectiveType = added.id;
      effectiveTypeLabel = added.label;
    }
    const validated = validateReminder({
      id: editingId ?? undefined,
      date: selected,
      type: effectiveType,
      typeLabel: effectiveTypeLabel,
      title: fTitle,
      name: fName,
      refNo: fRef,
      note: fNote,
      time: fTime,
      done: editingId ? (reminders.find((r) => r.id === editingId)?.done ?? false) : false,
    });
    if (!validated.ok) {
      setFormError(validated.error);
      return;
    }
    const reminder = validated.reminder;
    const optimistic = editingId
      ? updateReminder(reminders, reminder)
      : addReminder(reminders, reminder);
    await mutateReminders(
      {
        action: editingId ? "update" : "add",
        reminder,
        ...(fType === "__new" ? { customType: fNewType.trim() } : {}),
      },
      optimistic,
      nextCustomTypes,
    );
    setFormOpen(false);
    resetForm();
  }, [editingId, selected, fType, fNewType, fTitle, fName, fRef, fNote, fTime, reminders, customTypes, mutateReminders, resetForm]);

  const startEdit = useCallback((r: CalendarReminder) => {
    setSelected(r.date);
    setEditingId(r.id);
    setFType(r.type);
    setFTitle(r.title ?? "");
    setFName(r.name);
    setFRef(r.refNo ?? "");
    setFNote(r.note ?? "");
    setFTime(r.time ?? "");
    setFormError(null);
    setFormOpen(true);
  }, []);

  const deleteReminder = useCallback(
    async (r: CalendarReminder) => {
      if (!await confirmPopup(`ഈ reminder delete ചെയ്യട്ടെ?\n${reminderHeading(r, customTypes)} — ${r.name}`, { danger: true })) return;
      void mutateReminders(
        { action: "delete", id: r.id },
        removeReminder(reminders, r.id),
      );
    },
    [reminders, customTypes, mutateReminders],
  );

  const toggleDone = useCallback(
    (r: CalendarReminder) => {
      void mutateReminders(
        { action: "done", id: r.id, done: !r.done },
        setReminderDone(reminders, r.id, !r.done),
      );
    },
    [reminders, mutateReminders],
  );

  const openCalendar = useCallback(() => {
    const t = parseDateStr(todayInKerala());
    if (t) {
      setView({ year: t.year, month0: t.month0 });
      setSelected(todayInKerala());
    }
    setOpen(true);
    loadConverter().then(setConvert).catch(() => setConvert(null));
    if (!feedFetchedRef.current) {
      feedFetchedRef.current = true;
      fetch("/api/calendar-holidays", { cache: "no-store" })
        .then((res) => (res.ok ? res.json() : null))
        .then((data) => {
          const feed = sanitiseHolidays(data?.holidays);
          if (feed.length) setHolidays(mergeHolidays(BUILTIN_HOLIDAYS, feed));
        })
        .catch(() => {
          /* built-in Gazette list stays — no fake holidays */
        });
    }
  }, []);

  useEffect(() => {
    if (!open) return;
    const onMouseDown = (event: MouseEvent) => {
      if (wrapRef.current && !wrapRef.current.contains(event.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (event: KeyboardEvent) => {
      if (event.key === "Escape") setOpen(false);
    };
    document.addEventListener("mousedown", onMouseDown);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("mousedown", onMouseDown);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (!open) return;
    const update = () => {
      const button = buttonRef.current;
      if (!button) return;
      const rect = button.getBoundingClientRect();
      // Screen-fit CSS zoom: rect is visual px; fixed top/left inside
      // the zoomed tree would scale again and drift toward centre.
      // Divide by zoom so the popup anchors right under the icon.
      const zoom = parseFloat(getComputedStyle(document.documentElement).zoom) || 1;
      const popupWidth = Math.min(416, window.innerWidth - 24) * zoom;
      const left = Math.max(12, Math.min(rect.right - popupWidth, window.innerWidth - popupWidth - 12));
      setPosition({ top: (rect.bottom + 8) / zoom, left: left / zoom });
    };
    update();
    window.addEventListener("resize", update);
    window.addEventListener("scroll", update, true);
    return () => {
      window.removeEventListener("resize", update);
      window.removeEventListener("scroll", update, true);
    };
  }, [open]);

  const weeks = useMemo(() => buildMonthGrid(view.year, view.month0), [view]);
  const monthHolidays = useMemo(
    () => monthHolidayList(holidays, view.year, view.month0),
    [holidays, view],
  );
  const hasMoonHoliday = monthHolidays.some((h) => h.moon);

  const firstInfo = convert ? convert(dateStr(view.year, view.month0, 1)) : null;
  const lastDay = weeks.flat().filter(Boolean).pop();
  const lastInfo = convert && lastDay ? convert(lastDay.date) : null;
  const eraLabel = eraSpanLabel(firstInfo, lastInfo);

  const selectedInfo = convert ? convert(selected) : null;
  const selectedHolidays = holidaysOn(holidays, selected);
  const selectedParts = parseDateStr(selected);

  const renderReminderRow = (r: CalendarReminder, showDate = false) => {
    const p = parseDateStr(r.date);
    return (
      <li
        key={r.id}
        className={`flex items-start gap-2 rounded-xl border px-2.5 py-2 ${
          r.done ? "border-slate-100 bg-slate-50 opacity-60" : "border-violet-100 bg-violet-50/60"
        }`}
      >
        <button
          type="button"
          onClick={() => toggleDone(r)}
          className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-md border transition ${
            r.done
              ? "border-emerald-500 bg-emerald-500 text-white"
              : "border-violet-300 bg-white text-transparent hover:border-emerald-400"
          }`}
          aria-label={r.done ? "Done അല്ല എന്ന് അടയാളപ്പെടുത്തൂ" : "Done എന്ന് അടയാളപ്പെടുത്തൂ"}
          title={r.done ? "Done അല്ല" : "Done"}
        >
          <Check size={13} strokeWidth={3} />
        </button>
        <div className="min-w-0 flex-1">
          <p className={`text-sm font-extrabold text-slate-800 ${r.done ? "line-through" : ""}`}>
            {reminderHeading(r, customTypes)}
            {r.time ? <span className="font-bold text-violet-700"> · {r.time}</span> : null}
          </p>
          <p className="text-xs font-semibold text-slate-600">
            {r.name}
            {r.refNo ? <span className="text-slate-500"> · {r.refNo}</span> : null}
            {showDate && p ? (
              <span className="text-rose-600">
                {" · "}
                {p.day} {GREGORIAN_MONTHS_ML[p.month0]} {p.year}
              </span>
            ) : null}
          </p>
          {r.note ? <p className="text-xs text-slate-500">{r.note}</p> : null}
        </div>
        <button
          type="button"
          onClick={() => startEdit(r)}
          className="p-1.5 rounded-lg text-violet-700 hover:bg-white transition"
          aria-label="Reminder edit ചെയ്യൂ"
          title="Edit"
        >
          <Pencil size={14} />
        </button>
        <button
          type="button"
          onClick={() => deleteReminder(r)}
          className="p-1.5 rounded-lg text-rose-600 hover:bg-white transition"
          aria-label="Reminder delete ചെയ്യൂ"
          title="Delete"
        >
          <Trash2 size={14} />
        </button>
      </li>
    );
  };

  const goToday = () => {
    const t = todayInKerala();
    const p = parseDateStr(t);
    if (p) setView({ year: p.year, month0: p.month0 });
    setSelected(t);
  };

  if (featureAccess !== true) return null;

  return (
    <div className="relative" ref={wrapRef}>
      <button
        type="button"
        ref={buttonRef}
        onClick={() => (open ? setOpen(false) : openCalendar())}
        className={`${buttonClassName ?? ""} relative shrink-0`}
        aria-label={
          badgeCount > 0
            ? `മലയാളം കലണ്ടർ, ${badgeCount} reminder ഇന്ന്/കഴിഞ്ഞത് (Malayalam Calendar, ${badgeCount} reminders due)`
            : "മലയാളം കലണ്ടർ (Malayalam Calendar)"
        }
        title={
          badgeCount > 0
            ? `മലയാളം കലണ്ടർ · ${badgeCount} reminder ഇന്ന്/കഴിഞ്ഞത്`
            : "മലയാളം കലണ്ടർ · Malayalam Calendar"
        }
      >
        <CalendarDays size={19} aria-hidden="true" />
        {badgeCount > 0 && (
          <span className="absolute -top-1 -right-1 min-w-[1.15rem] h-[1.15rem] px-1 flex items-center justify-center bg-rose-500 text-white text-[10px] font-extrabold leading-none rounded-full ring-2 ring-white animate-pulse">
            {badgeCount > 99 ? "99+" : badgeCount}
          </span>
        )}
      </button>

      {open &&
        typeof document !== "undefined" &&
        createPortal(
          <div
            className="fixed z-[2147483647] w-[min(26rem,calc(100vw-1.5rem))] max-h-[calc(100vh-1.5rem)] overflow-y-auto overflow-x-hidden bg-white rounded-2xl shadow-[0_18px_45px_rgba(15,23,42,0.18)] border border-slate-100 animate-in fade-in slide-in-from-top-2"
            style={{ top: position.top, left: position.left }}
            onMouseDown={(event) => event.stopPropagation()}
            role="dialog"
            aria-label="മലയാളം കലണ്ടർ"
          >
            {/* Header */}
            <div className="px-4 pt-4 pb-3 border-b border-slate-100 bg-gradient-to-br from-violet-50 to-amber-50">
              <div className="flex items-center justify-between gap-2">
                <button
                  type="button"
                  onClick={() => setView((v) => shiftMonth(v.year, v.month0, -1))}
                  className="p-1.5 rounded-lg text-violet-700 hover:bg-white/80 transition"
                  aria-label="മുൻ മാസം (Previous month)"
                  title="മുൻ മാസം"
                >
                  <ChevronLeft size={18} />
                </button>
                <div className="text-center min-w-0">
                  <h4 className="font-extrabold text-slate-800 text-base leading-tight">
                    {GREGORIAN_MONTHS_ML[view.month0]} {view.year}
                  </h4>
                  <p className="text-xs font-semibold text-violet-700">
                    {eraLabel ? `കൊല്ലവർഷം ${eraLabel}` : "മലയാളം കലണ്ടർ"}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => setView((v) => shiftMonth(v.year, v.month0, 1))}
                  className="p-1.5 rounded-lg text-violet-700 hover:bg-white/80 transition"
                  aria-label="അടുത്ത മാസം (Next month)"
                  title="അടുത്ത മാസം"
                >
                  <ChevronRight size={18} />
                </button>
              </div>
              <div className="mt-2 flex justify-center">
                <button
                  type="button"
                  onClick={goToday}
                  className="text-xs font-bold text-violet-700 bg-white border border-violet-200 px-3 py-1 rounded-full hover:bg-violet-50 transition"
                >
                  ഇന്ന്
                </button>
              </div>
            </div>

            {syncError && (
              <p className="mx-3 mt-3 rounded-xl bg-amber-50 border border-amber-200 px-3 py-2 text-xs font-bold text-amber-800">
                {syncError}
              </p>
            )}

            {/* Overdue + today's reminders first, so nothing is missed */}
            {(overdue.length > 0 || todayReminders.length > 0) && (
              <div className="px-3 pt-3 space-y-3">
                {overdue.length > 0 && (
                  <div>
                    <h5 className="flex items-center gap-1.5 text-xs font-extrabold text-rose-600 uppercase tracking-wide">
                      <BellRing size={13} /> കഴിഞ്ഞുപോയവ ({overdue.length})
                    </h5>
                    <ul className="mt-1.5 space-y-1.5">
                      {overdue.map((r) => renderReminderRow(r, true))}
                    </ul>
                  </div>
                )}
                {todayReminders.length > 0 && (
                  <div>
                    <h5 className="flex items-center gap-1.5 text-xs font-extrabold text-violet-700 uppercase tracking-wide">
                      <BellRing size={13} /> ഇന്നത്തെ reminders ({todayReminders.length})
                    </h5>
                    <ul className="mt-1.5 space-y-1.5">
                      {todayReminders.map((r) => renderReminderRow(r))}
                    </ul>
                  </div>
                )}
              </div>
            )}

            {/* Weekday row + grid */}
            <div className="px-3 pt-3">
              <div className="grid grid-cols-7 text-center">
                {WEEKDAYS_ML_SHORT.map((d, i) => (
                  <div
                    key={d}
                    className={`text-[11px] font-extrabold py-1 ${i === 0 ? "text-rose-500" : "text-slate-400"}`}
                  >
                    {d}
                  </div>
                ))}
              </div>
              <div className="grid grid-cols-7 gap-0.5">
                {weeks.flat().map((cell, i) => {
                  if (!cell) return <div key={`blank-${i}`} />;
                  const info = convert ? convert(cell.date) : null;
                  const dayHolidays = holidaysOn(holidays, cell.date);
                  const isPublicHoliday = dayHolidays.some((h) => h.kind !== "restricted");
                  const isRestricted = !isPublicHoliday && dayHolidays.length > 0;
                  const isOff =
                    isSunday(cell.date) || isSecondSaturday(cell.date) || isPublicHoliday;
                  const isToday = cell.date === today;
                  const isSelected = cell.date === selected;
                  return (
                    <button
                      key={cell.date}
                      type="button"
                      onClick={() => setSelected(cell.date)}
                      className={`relative flex flex-col items-center justify-center rounded-xl py-1.5 leading-none transition ${
                        isToday
                          ? "bg-violet-600 text-white shadow-md shadow-violet-300"
                          : isSelected
                            ? "bg-violet-100 ring-2 ring-violet-400"
                            : "hover:bg-violet-50"
                      }`}
                      aria-label={`${cell.day} ${GREGORIAN_MONTHS_ML[view.month0]} ${view.year}${info ? `, ${fullMalayalamDateLabel(info)}` : ""}${dayHolidays.length ? `, ${dayHolidays.map((h) => h.nameMl).join(", ")}` : ""}`}
                    >
                      <span
                        className={`text-sm font-extrabold ${
                          isToday ? "text-white" : isOff ? "text-rose-600" : "text-slate-700"
                        }`}
                      >
                        {cell.day}
                      </span>
                      <span
                        className={`mt-0.5 text-[9px] font-semibold ${
                          isToday ? "text-violet-100" : isOff ? "text-rose-400" : "text-slate-400"
                        }`}
                      >
                        {info ? info.day : "·"}
                      </span>
                      {(isPublicHoliday || isRestricted) && (
                        <span
                          className={`absolute bottom-0.5 h-1 w-1 rounded-full ${
                            isToday ? "bg-amber-300" : isRestricted ? "bg-amber-500" : "bg-rose-500"
                          }`}
                        />
                      )}
                      {(countsByDate.get(cell.date) ?? 0) > 0 && (
                        <span
                          className={`absolute top-0.5 right-0.5 min-w-[0.85rem] h-[0.85rem] px-0.5 flex items-center justify-center rounded-full text-[8px] font-extrabold leading-none ${
                            isToday ? "bg-amber-300 text-violet-900" : "bg-violet-600 text-white"
                          }`}
                          title={`${countsByDate.get(cell.date)} reminder`}
                        >
                          {countsByDate.get(cell.date)}
                        </span>
                      )}
                    </button>
                  );
                })}
              </div>
              <p className="mt-1.5 text-center text-[10px] text-slate-400">
                വലിയ അക്കം ഇംഗ്ലീഷ് തീയതി · ചെറിയ അക്കം മലയാളം തീയതി · ചുവപ്പ് അവധി ദിവസം
              </p>
            </div>

            {/* Selected day detail */}
            <div className="mx-3 mt-2 rounded-xl bg-violet-50 border border-violet-100 px-3 py-2.5">
              <p className="text-sm font-extrabold text-slate-800">
                {selectedParts
                  ? `${selectedParts.day} ${GREGORIAN_MONTHS_ML[selectedParts.month0]} ${selectedParts.year}`
                  : selected}
                <span className="font-semibold text-slate-500">
                  {" · "}
                  {WEEKDAYS_ML[weekdayOf(selected)] ?? ""}
                </span>
              </p>
              <p className="text-xs font-semibold text-violet-700 mt-0.5">
                {selectedInfo
                  ? `${fullMalayalamDateLabel(selectedInfo)}${selectedInfo.nakshatraMl ? ` · നക്ഷത്രം: ${selectedInfo.nakshatraMl}` : ""}`
                  : "മലയാളം തീയതി ലോഡ് ചെയ്യുന്നു…"}
              </p>
              {(selectedHolidays.length > 0 ||
                isSunday(selected) ||
                isSecondSaturday(selected)) && (
                <p className="text-xs font-bold text-rose-600 mt-0.5">
                  {[
                    ...selectedHolidays.map(
                      (h) =>
                        `${h.nameMl}${h.moon ? "*" : ""}${h.kind === "restricted" ? " (നിയന്ത്രിത അവധി)" : ""}`,
                    ),
                    ...(isSecondSaturday(selected) &&
                    !selectedHolidays.some((h) => h.kind === "public")
                      ? ["രണ്ടാം ശനി"]
                      : []),
                    ...(isSunday(selected) && selectedHolidays.length === 0 ? ["ഞായറാഴ്ച"] : []),
                  ].join(" · ")}
                </p>
              )}
            </div>

            {/* Selected day reminders + add/edit form */}
            <div className="mx-3 mt-2">
              {selectedReminders.length > 0 && (
                <ul className="space-y-1.5">
                  {selectedReminders.map((r) => renderReminderRow(r))}
                </ul>
              )}
              {!formOpen ? (
                <button
                  type="button"
                  onClick={() => {
                    resetForm();
                    setFormOpen(true);
                  }}
                  className="mt-2 flex w-full items-center justify-center gap-1.5 rounded-xl border border-dashed border-violet-300 bg-white px-3 py-2 text-sm font-extrabold text-violet-700 hover:bg-violet-50 transition"
                >
                  <Plus size={16} /> Reminder ചേർക്കൂ / Add reminder
                </button>
              ) : (
                <div className="mt-2 rounded-xl border border-violet-200 bg-white px-3 py-3">
                  <h5 className="text-sm font-extrabold text-slate-800">
                    {editingId ? "Reminder edit ചെയ്യൂ" : "Reminder ചേർക്കൂ"}
                    <span className="font-semibold text-slate-500">
                      {" · "}
                      {selectedParts
                        ? `${selectedParts.day} ${GREGORIAN_MONTHS_ML[selectedParts.month0]} ${selectedParts.year}`
                        : selected}
                    </span>
                  </h5>
                  <div className="mt-2">
                    <span className="block text-xs font-bold text-slate-600">തരം / Type</span>
                    <input
                      value={typeSearch}
                      onChange={(e) => setTypeSearch(e.target.value)}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-1.5 text-sm font-semibold text-slate-800"
                      placeholder="തരം search ചെയ്യൂ…"
                      aria-label="Reminder തരം search"
                    />
                    <div className="mt-1.5 flex max-h-32 flex-wrap gap-1.5 overflow-y-auto pr-0.5">
                      {[
                        ...REMINDER_TYPES.map((t) => ({
                          id: t.id as string,
                          label:
                            t.labelMl === t.labelEn ? t.labelMl : `${t.labelMl} / ${t.labelEn}`,
                        })),
                        ...customTypes.map((t) => ({ id: t.id, label: t.label })),
                      ]
                        .filter(
                          (t) =>
                            !typeSearch.trim() ||
                            t.label.toLowerCase().includes(typeSearch.trim().toLowerCase()),
                        )
                        .map((t) => (
                          <button
                            key={t.id}
                            type="button"
                            onClick={() => setFType(t.id)}
                            className={`rounded-full px-2.5 py-1 text-xs font-bold transition ${
                              fType === t.id
                                ? "bg-violet-600 text-white shadow"
                                : "bg-violet-50 text-violet-800 border border-violet-200 hover:bg-violet-100"
                            }`}
                          >
                            {t.label}
                          </button>
                        ))}
                      <button
                        type="button"
                        onClick={() => setFType("__new")}
                        className={`rounded-full px-2.5 py-1 text-xs font-extrabold transition ${
                          fType === "__new"
                            ? "bg-amber-500 text-white shadow"
                            : "bg-amber-50 text-amber-800 border border-dashed border-amber-300 hover:bg-amber-100"
                        }`}
                      >
                        + പുതിയ തരം ചേർക്കൂ
                      </button>
                    </div>
                    {fType === "__new" && (
                      <input
                        value={fNewType}
                        onChange={(e) => setFNewType(e.target.value)}
                        maxLength={60}
                        className="mt-2 w-full rounded-lg border border-amber-300 px-2.5 py-2 text-sm font-semibold text-slate-800"
                        placeholder="പുതിയ തരം എഴുതൂ (എല്ലാ staff-നും കാണും)"
                        aria-label="പുതിയ reminder തരം"
                      />
                    )}
                  </div>
                  {fType === "other" && (
                    <label className="mt-2 block text-xs font-bold text-slate-600">
                      എന്താണ്? / Title
                      <input
                        value={fTitle}
                        onChange={(e) => setFTitle(e.target.value)}
                        maxLength={80}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm font-semibold text-slate-800"
                        placeholder="ഉദാ: PSC certificate കൊടുക്കൽ"
                      />
                    </label>
                  )}
                  <label className="mt-2 block text-xs font-bold text-slate-600">
                    ആളുടെ പേര് / Name
                    <input
                      value={fName}
                      onChange={(e) => setFName(e.target.value)}
                      maxLength={80}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm font-semibold text-slate-800"
                      placeholder="പേര്"
                    />
                  </label>
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    <label className="block text-xs font-bold text-slate-600">
                      {fType === "passport"
                        ? "Application Number"
                        : "Application / Reference Number (ഉണ്ടെങ്കിൽ)"}
                      <input
                        value={fRef}
                        onChange={(e) => setFRef(e.target.value)}
                        maxLength={40}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm font-semibold text-slate-800"
                        placeholder="ഉദാ: 26-0001234567"
                      />
                    </label>
                    <label className="block text-xs font-bold text-slate-600">
                      സമയം / Time (ഉണ്ടെങ്കിൽ)
                      <input
                        type="time"
                        value={fTime}
                        onChange={(e) => setFTime(e.target.value)}
                        className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm font-semibold text-slate-800"
                      />
                    </label>
                  </div>
                  <label className="mt-2 block text-xs font-bold text-slate-600">
                    കുറിപ്പ് / Note (ഉണ്ടെങ്കിൽ)
                    <input
                      value={fNote}
                      onChange={(e) => setFNote(e.target.value)}
                      maxLength={200}
                      className="mt-1 w-full rounded-lg border border-slate-200 px-2.5 py-2 text-sm font-semibold text-slate-800"
                    />
                  </label>
                  {formError && (
                    <p className="mt-2 rounded-lg bg-rose-50 border border-rose-200 px-2.5 py-1.5 text-xs font-bold text-rose-700">
                      {formError}
                    </p>
                  )}
                  <div className="mt-3 flex gap-2">
                    <button
                      type="button"
                      onClick={() => void submitReminder()}
                      disabled={saving}
                      className="flex-1 rounded-xl bg-violet-600 px-3 py-2 text-sm font-extrabold text-white hover:bg-violet-700 transition disabled:opacity-60"
                    >
                      {saving ? "Save ചെയ്യുന്നു…" : editingId ? "Save ചെയ്യൂ" : "Reminder ചേർക്കൂ"}
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setFormOpen(false);
                        resetForm();
                      }}
                      className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-bold text-slate-600 hover:bg-slate-50 transition"
                    >
                      വേണ്ട
                    </button>
                  </div>
                </div>
              )}
            </div>

            {/* Month holiday list */}
            <div className="px-4 py-3">
              <h5 className="text-xs font-extrabold text-slate-500 uppercase tracking-wide">
                ഈ മാസത്തെ അവധികൾ
              </h5>
              {monthHolidays.length === 0 ? (
                <p className="text-xs text-slate-400 mt-1.5">
                  ഞായറാഴ്ചകളും രണ്ടാം ശനിയും ഒഴികെ മറ്റ് അവധികൾ ഇല്ല.
                </p>
              ) : (
                <ul className="mt-1.5 space-y-1">
                  {monthHolidays.map((h, i) => {
                    const p = parseDateStr(h.date);
                    return (
                      <li
                        key={`${h.date}-${h.nameMl}-${i}`}
                        className="flex items-baseline gap-2 text-sm"
                      >
                        <span className="shrink-0 w-16 text-xs font-extrabold text-rose-600">
                          {p ? `${p.day} ${GREGORIAN_MONTHS_ML[p.month0].slice(0, 4)}` : h.date}
                        </span>
                        <span className="text-slate-700 font-semibold">
                          {h.nameMl}
                          {h.moon ? "*" : ""}
                          {h.kind === "restricted" && (
                            <span className="ml-1.5 align-middle text-[10px] font-extrabold text-amber-700 bg-amber-100 px-1.5 py-0.5 rounded-full">
                              നിയന്ത്രിത അവധി
                            </span>
                          )}
                          {h.kind === "observance" && (
                            <span className="ml-1.5 align-middle text-[10px] font-bold text-slate-400">
                              ({WEEKDAYS_ML[weekdayOf(h.date)] ?? ""})
                            </span>
                          )}
                        </span>
                      </li>
                    );
                  })}
                </ul>
              )}
              {hasMoonHoliday && (
                <p className="mt-2 text-[11px] text-slate-400">
                  * ചന്ദ്രക്കല കാണുന്നതനുസരിച്ച് തീയതി മാറാം.
                </p>
              )}
              <p className="mt-1 text-[11px] text-slate-400">
                എല്ലാ ഞായറാഴ്ചയും രണ്ടാം ശനിയും സർക്കാർ ഓഫീസ് അവധിയാണ്.
              </p>
            </div>
          </div>,
          document.body,
        )}
    </div>
  );
}
