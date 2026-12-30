"use client";

/**
 * AppPopup — the one in-site replacement for native alert()/confirm().
 *
 * Imperative API, usable from any client component (no hook needed):
 *
 *   import { showPopup, confirmPopup } from "@/lib/components/AppPopup";
 *
 *   showPopup("Saved successfully.", "success");        // animated OK popup
 *   showPopup("Could not save. Please try again.", "error");
 *   if (!(await confirmPopup("Delete this bill?", { danger: true }))) return;
 *
 * - showPopup(message, type?) -> Promise<void>, resolves when OK/Esc/backdrop
 *   dismisses it. Types: "success" | "error" | "warning" | "info".
 *   Every message gets an OK button (Irfan's spec) — success included, so a
 *   result is never missed; there is deliberately no auto-dismiss toast.
 * - confirmPopup(message, { danger?, confirmLabel?, cancelLabel? })
 *   -> Promise<boolean>. True only on the confirm button; Cancel, Esc and
 *   backdrop click all resolve false, so a destructive action can never be
 *   confirmed by accident. `danger: true` = red confirm button, Cancel is
 *   focused first (Enter then cancels instead of deleting).
 * - Popups queue: several calls in a row show one at a time, in order.
 * - <AppPopupProvider /> is mounted once in app/layout.tsx, so customer
 *   pages, login and every staff tool share the same popup.
 * - Keyboard: Esc dismisses/cancels, Enter activates the focused button,
 *   Tab is trapped between the buttons, focus returns to the element that
 *   opened the popup. Dark/light follows the site's `.dark` class, the card
 *   fits phone widths, and entrance animation respects
 *   prefers-reduced-motion (also covered by the global rule in globals.css).
 */

import React, { useCallback, useEffect, useRef, useState } from "react";
import { createPortal } from "react-dom";
import {
  AlertTriangle,
  CheckCircle2,
  HelpCircle,
  Info,
  Trash2,
  XCircle,
} from "lucide-react";

export type PopupType = "success" | "error" | "warning" | "info";

type PopupRequest = {
  id: number;
  kind: "alert" | "confirm";
  type: PopupType;
  danger: boolean;
  message: string;
  confirmLabel: string;
  cancelLabel: string;
  resolve: (value: boolean) => void;
};

let nextId = 1;
const queue: PopupRequest[] = [];
const listeners = new Set<() => void>();

function notify() {
  listeners.forEach((listener) => listener());
}

function enqueue(request: Omit<PopupRequest, "id">): Promise<boolean> {
  return new Promise<boolean>((resolve) => {
    queue.push({ ...request, id: nextId++, resolve });
    notify();
  });
}

export function showPopup(
  message: string,
  type: PopupType = "info",
): Promise<void> {
  return enqueue({
    kind: "alert",
    type,
    danger: false,
    message: String(message ?? ""),
    confirmLabel: "OK",
    cancelLabel: "Cancel",
    resolve: () => undefined,
  }).then(() => undefined);
}

export function confirmPopup(
  message: string,
  options?: { danger?: boolean; confirmLabel?: string; cancelLabel?: string },
): Promise<boolean> {
  return enqueue({
    kind: "confirm",
    type: "warning",
    danger: Boolean(options?.danger),
    message: String(message ?? ""),
    confirmLabel: options?.confirmLabel ?? "OK",
    cancelLabel: options?.cancelLabel ?? "Cancel",
    resolve: () => undefined,
  });
}

const TYPE_STYLE: Record<
  PopupType,
  { title: string; icon: typeof Info; iconClass: string; barClass: string; buttonClass: string }
> = {
  success: {
    title: "Success",
    icon: CheckCircle2,
    iconClass: "bg-emerald-100 text-emerald-600 dark:bg-emerald-500/15 dark:text-emerald-400",
    barClass: "from-emerald-400 via-teal-500 to-emerald-600",
    buttonClass:
      "from-emerald-500 to-teal-600 shadow-emerald-500/30 hover:from-emerald-600 hover:to-teal-700 focus-visible:ring-emerald-400",
  },
  error: {
    title: "Something went wrong",
    icon: XCircle,
    iconClass: "bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400",
    barClass: "from-rose-400 via-red-500 to-rose-600",
    buttonClass:
      "from-rose-500 to-red-600 shadow-rose-500/30 hover:from-rose-600 hover:to-red-700 focus-visible:ring-rose-400",
  },
  warning: {
    title: "Please check",
    icon: AlertTriangle,
    iconClass: "bg-amber-100 text-amber-600 dark:bg-amber-500/15 dark:text-amber-400",
    barClass: "from-amber-400 via-orange-500 to-amber-600",
    buttonClass:
      "from-amber-500 to-orange-600 shadow-amber-500/30 hover:from-amber-600 hover:to-orange-700 focus-visible:ring-amber-400",
  },
  info: {
    title: "Information",
    icon: Info,
    iconClass: "bg-sky-100 text-sky-600 dark:bg-sky-500/15 dark:text-sky-400",
    barClass: "from-sky-400 via-blue-500 to-indigo-600",
    buttonClass:
      "from-sky-500 to-blue-600 shadow-sky-500/30 hover:from-sky-600 hover:to-blue-700 focus-visible:ring-sky-400",
  },
};

const POPUP_CSS = `
@keyframes app-popup-backdrop-in { from { opacity: 0; } to { opacity: 1; } }
@keyframes app-popup-card-in {
  0% { opacity: 0; transform: translateY(26px) scale(.92); }
  60% { opacity: 1; transform: translateY(-4px) scale(1.015); }
  100% { opacity: 1; transform: translateY(0) scale(1); }
}
@keyframes app-popup-card-out {
  from { opacity: 1; transform: translateY(0) scale(1); }
  to { opacity: 0; transform: translateY(14px) scale(.95); }
}
@keyframes app-popup-icon-pop {
  0% { transform: scale(.4) rotate(-14deg); opacity: 0; }
  60% { transform: scale(1.18) rotate(4deg); opacity: 1; }
  100% { transform: scale(1) rotate(0deg); opacity: 1; }
}
@keyframes app-popup-ring {
  0% { transform: scale(.75); opacity: .55; }
  100% { transform: scale(1.65); opacity: 0; }
}
.app-popup-backdrop { animation: app-popup-backdrop-in .22s ease-out both; }
.app-popup-card { animation: app-popup-card-in .38s cubic-bezier(.2,.9,.25,1.2) both; }
.app-popup-card-leaving { animation: app-popup-card-out .16s ease-in both; }
.app-popup-icon { animation: app-popup-icon-pop .45s cubic-bezier(.2,.9,.3,1.4) .06s both; }
.app-popup-ring { animation: app-popup-ring .8s ease-out .1s both; }
@media (prefers-reduced-motion: reduce) {
  .app-popup-backdrop, .app-popup-card, .app-popup-card-leaving,
  .app-popup-icon, .app-popup-ring { animation: none !important; }
}
@media print { .app-popup-layer { display: none !important; } }
`;

export function AppPopupProvider() {
  const [, setTick] = useState(0);
  const [leavingId, setLeavingId] = useState<number | null>(null);
  const confirmRef = useRef<HTMLButtonElement>(null);
  const cancelRef = useRef<HTMLButtonElement>(null);
  const previouslyFocused = useRef<Element | null>(null);

  useEffect(() => {
    const listener = () => setTick((tick) => tick + 1);
    listeners.add(listener);
    return () => {
      listeners.delete(listener);
    };
  }, []);

  const current = queue[0] ?? null;
  const leaving = current !== null && leavingId === current.id;

  const close = useCallback(
    (value: boolean) => {
      const request = queue[0];
      if (!request || leavingId === request.id) return;
      setLeavingId(request.id);
      window.setTimeout(() => {
        const index = queue.findIndex((item) => item.id === request.id);
        if (index >= 0) queue.splice(index, 1);
        setLeavingId(null);
        request.resolve(value);
        notify();
        const previous = previouslyFocused.current;
        previouslyFocused.current = null;
        if (previous instanceof HTMLElement && document.contains(previous)) {
          previous.focus({ preventScroll: true });
        }
      }, 150);
    },
    [leavingId],
  );

  // Focus the safe/default button whenever a new popup becomes current.
  useEffect(() => {
    if (!current || leaving) return;
    if (!previouslyFocused.current) {
      previouslyFocused.current = document.activeElement;
    }
    const target =
      current.kind === "confirm" && current.danger
        ? cancelRef.current
        : confirmRef.current;
    target?.focus({ preventScroll: true });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [current?.id, leaving]);

  useEffect(() => {
    if (!current) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === "Escape") {
        event.preventDefault();
        close(false);
      } else if (event.key === "Tab") {
        // Keep Tab inside the popup's buttons.
        const buttons = [cancelRef.current, confirmRef.current].filter(
          (button): button is HTMLButtonElement => Boolean(button),
        );
        if (buttons.length === 0) return;
        const index = buttons.indexOf(
          document.activeElement as HTMLButtonElement,
        );
        event.preventDefault();
        const next = event.shiftKey
          ? buttons[(index - 1 + buttons.length) % buttons.length]
          : buttons[(index + 1) % buttons.length];
        next.focus();
      }
    };
    document.addEventListener("keydown", onKeyDown, true);
    return () => document.removeEventListener("keydown", onKeyDown, true);
  }, [current, close]);

  if (!current || typeof document === "undefined") return null;

  const style = TYPE_STYLE[current.type];
  const Icon =
    current.kind === "confirm"
      ? current.danger
        ? Trash2
        : HelpCircle
      : style.icon;
  const title = current.kind === "confirm" ? "Are you sure?" : style.title;
  const iconClass =
    current.kind === "confirm" && current.danger
      ? "bg-rose-100 text-rose-600 dark:bg-rose-500/15 dark:text-rose-400"
      : style.iconClass;
  const barClass =
    current.kind === "confirm" && current.danger
      ? "from-rose-400 via-red-500 to-rose-600"
      : style.barClass;
  const confirmButtonClass =
    current.kind === "confirm" && current.danger
      ? "from-rose-500 to-red-600 shadow-rose-500/30 hover:from-rose-600 hover:to-red-700 focus-visible:ring-rose-400"
      : current.kind === "confirm"
        ? "from-blue-500 to-indigo-600 shadow-blue-500/30 hover:from-blue-600 hover:to-indigo-700 focus-visible:ring-blue-400"
        : style.buttonClass;

  return createPortal(
    <div
      className="app-popup-layer fixed inset-0 z-[9999] flex items-center justify-center p-4"
      role="presentation"
    >
      <style>{POPUP_CSS}</style>
      <button
        type="button"
        aria-label="Close popup"
        tabIndex={-1}
        onClick={() => close(false)}
        className="app-popup-backdrop absolute inset-0 h-full w-full cursor-default bg-slate-950/55 backdrop-blur-[3px]"
      />
      <div
        role={current.kind === "confirm" ? "alertdialog" : "dialog"}
        aria-modal="true"
        aria-label={title}
        aria-describedby="app-popup-message"
        className={`relative w-full max-w-[400px] overflow-hidden rounded-[26px] bg-white shadow-[0_28px_70px_-18px_rgba(2,6,23,0.55)] ring-1 ring-slate-900/5 dark:bg-slate-900 dark:ring-white/10 ${
          leaving ? "app-popup-card-leaving" : "app-popup-card"
        }`}
      >
        <div className={`h-1.5 w-full bg-gradient-to-r ${barClass}`} />
        <div className="px-6 pb-6 pt-6 text-center sm:px-7">
          <div className="relative mx-auto mb-4 h-16 w-16">
            <span
              aria-hidden="true"
              className={`app-popup-ring absolute inset-0 rounded-full ${iconClass}`}
            />
            <span
              className={`app-popup-icon relative flex h-16 w-16 items-center justify-center rounded-full ${iconClass}`}
            >
              <Icon size={32} strokeWidth={2.2} aria-hidden="true" />
            </span>
          </div>
          <h2 className="text-lg font-extrabold tracking-tight text-slate-900 dark:text-slate-50">
            {title}
          </h2>
          <p
            id="app-popup-message"
            className="mt-2 max-h-[45vh] overflow-y-auto whitespace-pre-line break-words text-[15px] leading-relaxed text-slate-600 dark:text-slate-300"
          >
            {current.message}
          </p>
          <div
            className={`mt-6 flex gap-3 ${
              current.kind === "confirm" ? "flex-row" : "flex-col"
            }`}
          >
            {current.kind === "confirm" && (
              <button
                ref={cancelRef}
                type="button"
                onClick={() => close(false)}
                className="flex-1 rounded-2xl border border-slate-200 bg-slate-50 px-5 py-3 text-[15px] font-bold text-slate-700 transition hover:bg-slate-100 focus:outline-none focus-visible:ring-4 focus-visible:ring-slate-300 active:scale-[0.98] dark:border-white/10 dark:bg-white/5 dark:text-slate-200 dark:hover:bg-white/10 dark:focus-visible:ring-white/20"
              >
                {current.cancelLabel}
              </button>
            )}
            <button
              ref={confirmRef}
              type="button"
              onClick={() => close(true)}
              className={`flex-1 rounded-2xl bg-gradient-to-r px-5 py-3 text-[15px] font-extrabold text-white shadow-lg transition focus:outline-none focus-visible:ring-4 active:scale-[0.98] ${confirmButtonClass}`}
            >
              {current.confirmLabel}
            </button>
          </div>
        </div>
      </div>
    </div>,
    document.body,
  );
}
