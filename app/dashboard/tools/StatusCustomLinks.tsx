"use client";

/* Custom Status Links cards + manager (2026-12-30).
   Staff add official-site link cards to Status Center; clicking a card
   opens that site in a new tab. Built-in statuses stay in-site — these
   cards are Irfan's explicit exception. Simple small cards, no long text. */

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import {
  ArrowDown,
  ArrowUp,
  ArrowUpRight,
  Car,
  ChevronDown,
  ClipboardCheck,
  FileText,
  Globe,
  IdCard,
  Landmark,
  Link2,
  Pencil,
  Plus,
  ShieldCheck,
  Trash2,
  X,
} from "lucide-react";
import { confirmPopup } from "@/lib/components/AppPopup";
import {
  SEED_STATUS_LINKS,
  STATUS_LINK_COLOURS,
  STATUS_LINK_ICONS,
  validateStatusLinkFields,
  visibleStatusLinks,
  type StatusCustomLink,
} from "@/lib/status-custom-links";

const ICONS: Record<string, React.ReactNode> = {
  link: <Link2 size={19} />,
  car: <Car size={19} />,
  "id-card": <IdCard size={19} />,
  landmark: <Landmark size={19} />,
  "shield-check": <ShieldCheck size={19} />,
  "file-text": <FileText size={19} />,
  globe: <Globe size={19} />,
  "clipboard-check": <ClipboardCheck size={19} />,
};

const ICON_LABELS: Record<string, string> = {
  link: "Link",
  car: "Vehicle",
  "id-card": "Licence / ID",
  landmark: "Office",
  "shield-check": "Certificate",
  "file-text": "Document",
  globe: "Website",
  "clipboard-check": "Status",
};

interface CustomLinksState {
  links: StatusCustomLink[];
  loading: boolean;
  loadError: string;
  refresh: () => Promise<void>;
  setLinks: (links: StatusCustomLink[]) => void;
}

const CustomLinksContext = createContext<CustomLinksState>({
  links: SEED_STATUS_LINKS,
  loading: true,
  loadError: "",
  refresh: async () => undefined,
  setLinks: () => undefined,
});

export function CustomStatusLinksProvider({ children }: { children: React.ReactNode }) {
  const [links, setLinks] = useState<StatusCustomLink[]>(SEED_STATUS_LINKS);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  const refresh = useCallback(async () => {
    try {
      const response = await fetch("/api/status-links", { cache: "no-store" });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false || !Array.isArray(data.links)) {
        throw new Error(data.error || "Custom links എടുക്കാൻ കഴിഞ്ഞില്ല.");
      }
      setLinks(data.links);
      setLoadError("");
    } catch {
      // Built-in statuses keep working; seed cards stay as fallback.
      setLoadError("Custom links load ആയില്ല. RC / Licence card മാത്രം കാണിക്കുന്നു.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  return (
    <CustomLinksContext.Provider value={{ links, loading, loadError, refresh, setLinks }}>
      {children}
    </CustomLinksContext.Provider>
  );
}

export function CustomStatusLinkCards() {
  const { links } = useContext(CustomLinksContext);
  return (
    <>
      {visibleStatusLinks(links).map((link) => (
        <a
          key={link.id}
          href={link.url}
          target="_blank"
          rel="noopener noreferrer"
          className="group min-h-[104px] rounded-2xl border border-dashed border-amber-300 bg-gradient-to-br from-amber-50 to-white p-3.5 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-amber-400 hover:shadow-md dark:border-amber-700 dark:bg-slate-900 dark:bg-none"
        >
          <div className="flex items-start justify-between gap-2">
            <div
              className="flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm"
              style={{ backgroundColor: link.colour }}
            >
              {ICONS[link.icon] ?? ICONS.link}
            </div>
            <span className="inline-flex items-center gap-0.5 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-extrabold text-amber-800 dark:bg-amber-950 dark:text-amber-300">
              Official site <ArrowUpRight size={11} />
            </span>
          </div>
          <h3 className="mt-3 text-sm font-black text-slate-800 dark:text-slate-100">{link.name}</h3>
          {link.desc ? (
            <p className="mt-0.5 text-xs leading-4 text-slate-500 dark:text-slate-400">{link.desc}</p>
          ) : null}
        </a>
      ))}
    </>
  );
}

const inputClass =
  "h-10 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100";
const labelClass = "mb-1 block text-xs font-bold text-slate-500 dark:text-slate-400";

export function CustomStatusLinkManager() {
  const { links, loading, loadError, setLinks } = useContext(CustomLinksContext);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [url, setUrl] = useState("");
  const [desc, setDesc] = useState("");
  const [colour, setColour] = useState<string>(STATUS_LINK_COLOURS[0]);
  const [icon, setIcon] = useState<string>("link");
  const [error, setError] = useState("");
  const [saving, setSaving] = useState(false);
  const [open, setOpen] = useState(false);

  function resetForm() {
    setEditingId(null);
    setName("");
    setUrl("");
    setDesc("");
    setColour(STATUS_LINK_COLOURS[0]);
    setIcon("link");
    setError("");
  }

  function startEdit(link: StatusCustomLink) {
    setEditingId(link.id);
    setName(link.name);
    setUrl(link.url);
    setDesc(link.desc);
    setColour(link.colour);
    setIcon(link.icon);
    setError("");
  }

  async function callApi(method: string, payload: Record<string, unknown>) {
    const response = await fetch("/api/status-links", {
      method,
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify(payload),
    });
    const data = await response.json().catch(() => ({}));
    if (!response.ok || data.success === false) {
      throw new Error(data.error || "Save ചെയ്യാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.");
    }
    if (Array.isArray(data.links)) setLinks(data.links);
  }

  async function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const fields = validateStatusLinkFields({ name, url, desc, colour, icon });
    if (!fields.ok) {
      setError(fields.error);
      return;
    }
    setSaving(true);
    setError("");
    try {
      if (editingId) {
        const current = links.find((link) => link.id === editingId);
        await callApi("PUT", { id: editingId, ...fields, on: current?.on ?? true });
      } else {
        await callApi("POST", { ...fields });
      }
      resetForm();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save ചെയ്യാൻ കഴിഞ്ഞില്ല.");
    } finally {
      setSaving(false);
    }
  }

  async function act(action: () => Promise<void>) {
    setSaving(true);
    setError("");
    try {
      await action();
    } catch (err) {
      setError(err instanceof Error ? err.message : "Save ചെയ്യാൻ കഴിഞ്ഞില്ല.");
    } finally {
      setSaving(false);
    }
  }

  return (
    <section className="mt-3 shrink-0 overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
      <button
        type="button"
        onClick={() => setOpen((value) => !value)}
        aria-expanded={open}
        className="flex w-full items-center justify-between gap-3 px-4 py-3 text-left transition-colors hover:bg-slate-50 dark:hover:bg-slate-800/60 sm:px-5"
      >
        <span className="flex items-center gap-2.5">
          <span className="flex h-8 w-8 items-center justify-center rounded-lg bg-amber-100 text-amber-700 dark:bg-amber-950 dark:text-amber-300">
            <Link2 size={16} />
          </span>
          <span className="text-sm font-black text-slate-800 dark:text-slate-100">
            Custom Status Links
          </span>
        </span>
        <ChevronDown
          size={18}
          className={`shrink-0 text-slate-400 transition-transform duration-300 ${open ? "rotate-180" : ""}`}
        />
      </button>
      <div
        className="grid transition-[grid-template-rows] duration-300 ease-in-out"
        style={{ gridTemplateRows: open ? "1fr" : "0fr" }}
      >
        <div className="overflow-hidden">
          <div className="px-4 pb-4 sm:px-5 sm:pb-5">
      <p className="text-xs text-slate-500 dark:text-slate-400">
        പുതിയ status link add ചെയ്യാം. Card click ചെയ്താൽ official site തുറക്കും.
      </p>
      {loadError ? (
        <p className="mt-3 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-xs font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
          {loadError}
        </p>
      ) : null}
      {error ? (
        <p className="mt-3 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-xs font-semibold text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      ) : null}

      <div className="mt-4 space-y-2">
        {loading ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">Custom links load ചെയ്യുന്നു…</p>
        ) : links.length === 0 ? (
          <p className="text-xs text-slate-500 dark:text-slate-400">Custom link ഒന്നുമില്ല. താഴെ add ചെയ്യൂ.</p>
        ) : (
          links.map((link, index) => (
            <div
              key={link.id}
              className="flex flex-wrap items-center gap-2 rounded-xl border border-slate-200 px-3 py-2 dark:border-slate-700"
            >
              <span
                className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg text-white"
                style={{ backgroundColor: link.colour }}
              >
                {ICONS[link.icon] ?? ICONS.link}
              </span>
              <span className="min-w-0 flex-1">
                <span className="block truncate text-sm font-bold text-slate-800 dark:text-slate-100">
                  {link.name}
                  {!link.on ? (
                    <span className="ml-2 rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-extrabold text-slate-600 dark:bg-slate-700 dark:text-slate-300">
                      OFF
                    </span>
                  ) : null}
                </span>
                <span className="block truncate text-xs text-slate-500 dark:text-slate-400">
                  {link.url}
                  {link.createdBy ? ` • ${link.createdBy}` : ""}
                </span>
              </span>
              <button
                type="button"
                disabled={saving || index === 0}
                onClick={() => void act(() => callApi("PUT", { id: link.id, move: "up" }))}
                className="rounded-lg bg-slate-100 p-2 text-slate-600 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-300"
                aria-label="Move up"
              >
                <ArrowUp size={14} />
              </button>
              <button
                type="button"
                disabled={saving || index === links.length - 1}
                onClick={() => void act(() => callApi("PUT", { id: link.id, move: "down" }))}
                className="rounded-lg bg-slate-100 p-2 text-slate-600 disabled:opacity-40 dark:bg-slate-800 dark:text-slate-300"
                aria-label="Move down"
              >
                <ArrowDown size={14} />
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() =>
                  void act(() =>
                    callApi("PUT", {
                      id: link.id,
                      name: link.name,
                      url: link.url,
                      desc: link.desc,
                      colour: link.colour,
                      icon: link.icon,
                      on: !link.on,
                    })
                  )
                }
                className={`rounded-lg px-3 py-2 text-xs font-extrabold disabled:opacity-40 ${
                  link.on
                    ? "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300"
                    : "bg-slate-200 text-slate-600 dark:bg-slate-700 dark:text-slate-300"
                }`}
              >
                {link.on ? "ON" : "OFF"}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => startEdit(link)}
                className="rounded-lg bg-blue-100 p-2 text-blue-700 disabled:opacity-40 dark:bg-blue-950 dark:text-blue-300"
                aria-label="Edit"
              >
                <Pencil size={14} />
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={async () => {
                  if (!await confirmPopup(`"${link.name}" delete ചെയ്യണോ?`, { danger: true })) return;
                  void act(async () => {
                    await callApi("DELETE", { id: link.id });
                    if (editingId === link.id) resetForm();
                  });
                }}
                className="rounded-lg bg-red-100 p-2 text-red-700 disabled:opacity-40 dark:bg-red-950 dark:text-red-300"
                aria-label="Delete"
              >
                <Trash2 size={14} />
              </button>
            </div>
          ))
        )}
      </div>

      <form onSubmit={submit} className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label className={labelClass} htmlFor="custom-link-name">പേര്</label>
          <input
            id="custom-link-name"
            className={inputClass}
            value={name}
            onChange={(event) => setName(event.target.value)}
            placeholder="ഉദാ: RC Print"
            maxLength={60}
            autoComplete="off"
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="custom-link-url">Link (https://)</label>
          <input
            id="custom-link-url"
            className={inputClass}
            value={url}
            onChange={(event) => setUrl(event.target.value)}
            placeholder="https://…"
            maxLength={500}
            autoComplete="off"
            inputMode="url"
          />
        </div>
        <div>
          <label className={labelClass} htmlFor="custom-link-desc">ചെറിയ വിവരം (optional)</label>
          <input
            id="custom-link-desc"
            className={inputClass}
            value={desc}
            onChange={(event) => setDesc(event.target.value)}
            placeholder="ഉദാ: Vehicle + chassis number"
            maxLength={60}
            autoComplete="off"
          />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <span className={labelClass}>Colour</span>
            <div className="flex h-10 items-center gap-1.5">
              {STATUS_LINK_COLOURS.map((value) => (
                <button
                  key={value}
                  type="button"
                  onClick={() => setColour(value)}
                  className={`h-6 w-6 rounded-full ${colour === value ? "ring-2 ring-slate-800 ring-offset-2 dark:ring-white" : ""}`}
                  style={{ backgroundColor: value }}
                  aria-label={`Colour ${value}`}
                />
              ))}
            </div>
          </div>
          <div>
            <label className={labelClass} htmlFor="custom-link-icon">Icon</label>
            <select
              id="custom-link-icon"
              className={inputClass}
              value={icon}
              onChange={(event) => setIcon(event.target.value)}
            >
              {STATUS_LINK_ICONS.map((value) => (
                <option key={value} value={value}>
                  {ICON_LABELS[value] ?? value}
                </option>
              ))}
            </select>
          </div>
        </div>
        <div className="flex gap-2 sm:col-span-2">
          <button
            type="submit"
            disabled={saving}
            className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-blue-600 px-4 text-sm font-extrabold text-white disabled:opacity-60"
          >
            <Plus size={15} /> {editingId ? "Save ചെയ്യൂ" : "Link add ചെയ്യൂ"}
          </button>
          {editingId ? (
            <button
              type="button"
              disabled={saving}
              onClick={resetForm}
              className="inline-flex h-10 items-center gap-1.5 rounded-lg bg-slate-200 px-4 text-sm font-extrabold text-slate-700 disabled:opacity-60 dark:bg-slate-700 dark:text-slate-200"
            >
              <X size={15} /> Cancel
            </button>
          ) : null}
        </div>
      </form>
          </div>
        </div>
      </div>
    </section>
  );
}
