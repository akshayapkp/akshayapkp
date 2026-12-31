"use client";

/* Tools page — the dashboard's Quick Launch Tools, moved to their
   own page (Irfan, 2026-12-29, Step 1 of the dashboard update).
   Same tools, same order, same destinations, same icons/colours,
   same NEW badges, and the same Customize Layout drag-rearrange
   with the same saved-layout storage/migration
   (app/dashboard/lib/quickTools.ts), so an existing custom order
   carries over unchanged. Staff theme variables apply via the
   dashboard shell + dashboard-home styles, light and dark. */

import React, { useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowUpRight,
  ExternalLink,
  FileText,
  Globe,
  GripHorizontal,
  LayoutGrid,
  Save,
  Search,
  Settings,
  Star,
  X,
} from "lucide-react";
import styles from "../dashboard-home.module.css";
import hub from "./tools-hub.module.css";
import { useFeaturePermissions } from "@/app/components/FeatureGate";
import { featureIcon } from "@/app/components/feature-icons";
import { canAccessTool, registryEntry, toolPermissionForUrl } from "@/lib/feature-permissions";
import {
  MAX_DASHBOARD_CARDS, dashboardCardsForUser, dashboardCardsOrDefault,
  withPersonalDashboardCards, type HubData,
} from "@/lib/quick-hub";
import { loadHubData, saveHubData } from "@/lib/quick-hub-store";
import {
  isRecentlyAdded,
  loadQuickTools,
  saveQuickToolsOrder,
  toolDescriptionFor,
  type QuickLinkItem,
} from "../lib/quickTools";
import { toolPictureFor } from "@/lib/tool-card-pictures";
import { useUserPreferences } from "@/app/components/useUserPreferences";
import PrefScopeToggle from "@/app/components/PrefScopeToggle";
import { FestivalCardDecor, useFestivalState } from "../../FestivalCelebration";
import type { PrefScope, ToolsLayout } from "@/lib/user-preferences";

/* Distinct icon per tool — from the central feature registry, the
   same icon Feature Permissions shows for that tool. Staff-added
   external links keep the globe. */
function toolIconFor(tool: QuickLinkItem) {
  const permission = toolPermissionForUrl(tool.url);
  return permission ? featureIcon(registryEntry(permission)?.icon) : Globe;
}

/* Mouse-follow 3D tilt for tool cards (same as the dashboard panel). */
function handleToolTilt(event: React.MouseEvent<HTMLAnchorElement>) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const el = event.currentTarget;
  const rect = el.getBoundingClientRect();
  const px = (event.clientX - rect.left) / rect.width;
  const py = (event.clientY - rect.top) / rect.height;
  el.style.setProperty("--ry", `${((px - 0.5) * 13).toFixed(2)}deg`);
  el.style.setProperty("--rx", `${((0.5 - py) * 11).toFixed(2)}deg`);
  el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
  el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
}

function resetToolTilt(event: React.MouseEvent<HTMLAnchorElement>) {
  const el = event.currentTarget;
  el.style.setProperty("--rx", "0deg");
  el.style.setProperty("--ry", "0deg");
}

export default function ToolsHubPage() {
  const festivalState = useFestivalState();
  const [quickLinks, setQuickLinks] = useState<QuickLinkItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isCustomizing, setIsCustomizing] = useState(false);
  /* Star/pin a tool to the dashboard quick boxes. Staff pin to
     their own panel only; admin pins to the common dashboard
     (own-panel choice lives in Quick Hub / dashboard Arrange). */
  const [hubData, setHubData] = useState<HubData | null>(null);
  const [hubSyncOk, setHubSyncOk] = useState(false);
  const [pinNotice, setPinNotice] = useState("");
  const [pinUsername, setPinUsername] = useState("");
  const draggedItemIndex = useRef<number | null>(null);
  const draggedOverItemIndex = useRef<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const { permissions, role, checking: permissionsChecking } = useFeaturePermissions();
  /* Per-login layout (Area 10): staff rearrange only their own panel;
     admin chooses common-for-everyone vs only-my-panel when saving. */
  const prefs = useUserPreferences();
  const [layoutScope, setLayoutScope] = useState<PrefScope>("own");
  const layoutAppliedRef = useRef(false);

  /* Feature Permissions: a tool card shows only when its own switch
     (and the Tools master switch) is ON for this role. Hidden tools
     stay in quickLinks so Customize Layout saving preserves their
     saved position; search cannot resurrect them. */
  const allowedTools = useMemo(
    () =>
      quickLinks.filter((tool) => {
        const permission = toolPermissionForUrl(tool.url);
        return !permission || canAccessTool(permissions, permission, role);
      }),
    [quickLinks, permissions, role]
  );
  const hiddenCount = quickLinks.length - allowedTools.length;

  useEffect(() => {
    setQuickLinks(loadQuickTools());
    try {
      setPinUsername(String(JSON.parse(localStorage.getItem("loggedInUser") || "{}")?.username || ""));
    } catch { /* pin stays common-scope only */ }
    void loadHubData().then((hub) => {
      setHubData(hub.data);
      setHubSyncOk(hub.synced);
    });
  }, []);

  useEffect(() => {
    if (!prefs.ready || layoutAppliedRef.current || isCustomizing) return;
    layoutAppliedRef.current = true;
    const saved = prefs.get<ToolsLayout>("toolsLayout");
    if (saved?.order?.length) setQuickLinks(loadQuickTools(saved.order));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.ready, isCustomizing]);

  const isAdmin = role.trim().toLowerCase() === "admin";
  const pinnedHrefs = new Set(
    (!hubData
      ? []
      : isAdmin
        ? dashboardCardsOrDefault(hubData)
        : dashboardCardsForUser(hubData, pinUsername).cards
    ).map((c) => c.href),
  );
  const togglePin = async (tool: QuickLinkItem) => {
    if (!hubData) return;
    const permission = toolPermissionForUrl(tool.url);
    const current = isAdmin
      ? dashboardCardsOrDefault(hubData)
      : dashboardCardsForUser(hubData, pinUsername).cards;
    const pinned = current.some((c) => c.href === tool.url);
    let nextCards;
    if (pinned) {
      nextCards = current.filter((c) => c.href !== tool.url);
    } else {
      if (current.length >= MAX_DASHBOARD_CARDS) {
        setPinNotice(`Dashboard already has ${MAX_DASHBOARD_CARDS} boxes — remove one first.`);
        return;
      }
      nextCards = [...current, {
        id: `card-${Date.now()}`,
        label: tool.name,
        sub: toolDescriptionFor(tool),
        href: tool.url,
        icon: permission ? (registryEntry(permission)?.icon ?? "globe") : "globe",
        ...(permission ? { permissionName: permission } : {}),
      }];
    }
    const next = isAdmin
      ? { ...hubData, dashboardCards: nextCards }
      : withPersonalDashboardCards(hubData, pinUsername, nextCards);
    setHubData(next);
    const synced = await saveHubData(next, hubSyncOk);
    setHubSyncOk(synced);
    setPinNotice(
      pinned
        ? `"${tool.name}" removed from ${isAdmin ? "the common dashboard" : "your dashboard"}.`
        : `"${tool.name}" pinned to ${isAdmin ? "the common dashboard" : "your dashboard"}${synced ? "" : " (this computer only — sync will retry)"}.`,
    );
    window.setTimeout(() => setPinNotice(""), 4200);
  };

  // Ctrl+K focuses the tool search on this page (Portal Websites
  // keeps its own Ctrl+K service search on its page).
  useEffect(() => {
    const onKeyDown = (event: KeyboardEvent) => {
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === "k") {
        event.preventDefault();
        searchRef.current?.focus();
        searchRef.current?.select();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const visibleTools = useMemo(() => {
    const query = searchQuery.trim().toLowerCase();
    const indexed = allowedTools.map((tool) => ({ tool, index: quickLinks.indexOf(tool) }));
    if (!query) return indexed;
    return indexed.filter(
      ({ tool }) =>
        tool.name.toLowerCase().includes(query) ||
        toolDescriptionFor(tool).toLowerCase().includes(query)
    );
  }, [allowedTools, quickLinks, searchQuery]);

  const handleDragSort = () => {
    if (draggedItemIndex.current !== null && draggedOverItemIndex.current !== null) {
      const newQuickLinks = [...quickLinks];
      const draggedItemContent = newQuickLinks[draggedItemIndex.current];
      newQuickLinks.splice(draggedItemIndex.current, 1);
      newQuickLinks.splice(draggedOverItemIndex.current, 0, draggedItemContent);
      draggedItemIndex.current = null;
      draggedOverItemIndex.current = null;
      setQuickLinks(newQuickLinks);
    }
  };

  const handleSaveLayout = () => {
    saveQuickToolsOrder(quickLinks); // this computer's instant-paint cache
    /* Server copy keyed by login: staff = own panel only; admin picks
       common vs own with the toggle shown while customizing. */
    void prefs.save(
      "toolsLayout",
      { order: quickLinks },
      prefs.isAdmin ? layoutScope : "own"
    );
    setIsCustomizing(false);
  };

  const handleResetLayout = () => {
    void prefs.reset("toolsLayout", prefs.isAdmin ? layoutScope : "own");
    layoutAppliedRef.current = false;
    setQuickLinks(loadQuickTools(null));
    setIsCustomizing(false);
  };

  const startCustomizing = () => {
    // Rearranging works on the full list, so clear any search first.
    setSearchQuery("");
    setIsCustomizing(true);
  };

  return (
    <div className={`${styles.root} staff-fill relative overflow-x-hidden bg-transparent p-2 sm:p-3 lg:p-4 xl:p-5`}>
      <FestivalCardDecor state={festivalState} selector="[data-tool-card]" placement="edge" />
      <div className="staff-fill-main flex flex-col gap-4">
        <div className={`${hub.hero} ${styles.rise} relative overflow-hidden px-5 py-5 sm:px-7 sm:py-6`}>
          <div className="relative z-10 flex flex-wrap items-center gap-4">
            <span className={styles.panelIcon} aria-hidden="true" style={{ width: 54, height: 54, borderRadius: 18 }}>
              <LayoutGrid size={26} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-2xl font-black tracking-tight sm:text-3xl">Tools</h2>
              <p className={`${hub.heroSub} mt-0.5 text-sm font-semibold`}>
                {isCustomizing
                  ? "Drag and drop cards using your mouse to rearrange"
                  : "All Quick Launch tools in one place — tap a card to open it full page"}
              </p>
            </div>
            <span className={`${hub.countChip} rounded-full px-3.5 py-1.5 text-xs font-extrabold`}>
              {allowedTools.length} tools
            </span>
            {!isCustomizing ? (
              <button
                type="button"
                onClick={startCustomizing}
                className={`${styles.actionButton} flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold text-white backdrop-blur transition hover:bg-white/25`}
              >
                <Settings size={14} />
                Customize Layout
              </button>
            ) : (
              <span className="flex flex-wrap items-center gap-2">
                <PrefScopeToggle
                  isAdmin={prefs.isAdmin}
                  scope={layoutScope}
                  onChange={setLayoutScope}
                  compact
                />
                <button
                  type="button"
                  onClick={handleResetLayout}
                  className="rounded-xl bg-white/15 px-3 py-2 text-xs font-bold text-white backdrop-blur transition hover:bg-white/25"
                >
                  Reset
                </button>
                <button
                  type="button"
                  onClick={handleSaveLayout}
                  className={`${styles.actionButton} flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-md transition hover:bg-emerald-700`}
                >
                  <Save size={14} />
                  Save Layout
                </button>
              </span>
            )}
          </div>
        </div>

        {pinNotice && (
          <p role="status" className="rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-2.5 text-sm font-bold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
            ★ {pinNotice}
          </p>
        )}
        <div className={`${hub.searchBox} ${styles.rise} relative flex items-center`} style={{ "--delay": "90ms" } as React.CSSProperties}>
          <Search size={19} className={`${hub.searchIcon} pointer-events-none absolute left-4`} aria-hidden="true" />
          <input
            ref={searchRef}
            type="text"
            value={searchQuery}
            onChange={(event) => setSearchQuery(event.target.value)}
            placeholder="Search tools…  (e.g. passport, pdf, resume)"
            aria-label="Search tools"
            className={`${hub.searchInput} w-full bg-transparent py-3.5 pl-12 pr-24 text-sm font-semibold outline-none`}
          />
          {searchQuery ? (
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              aria-label="Clear search"
              className="absolute right-3 flex h-7 w-7 items-center justify-center rounded-full bg-slate-500/10 text-slate-500 transition hover:bg-slate-500/20 dark:text-slate-300"
            >
              <X size={15} />
            </button>
          ) : (
            <span className={`${hub.kbd} pointer-events-none absolute right-3 hidden rounded-md px-2 py-1 text-[10px] font-extrabold sm:block`}>
              Ctrl+K
            </span>
          )}
        </div>

        {permissionsChecking ? (
          <div className={`${hub.empty} staff-fill-main flex flex-col items-center justify-center px-5 py-12 text-center`}>
            <p className="text-base font-bold">Loading tools…</p>
          </div>
        ) : visibleTools.length === 0 ? (
          <div className={`${hub.empty} staff-fill-main flex flex-col items-center justify-center px-5 py-12 text-center`}>
            <p className="text-base font-bold">{searchQuery.trim() ? <>No tools match “{searchQuery.trim()}”</> : "No tools are enabled for your role"}</p>
            <p className="mt-1 text-sm">{searchQuery.trim() ? "Try a shorter word — for example “photo”, “pdf” or “aadhaar”." : "Ask admin to enable tools for your role in Feature Permissions."}</p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="mt-4 rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-110"
            >
              Show all tools
            </button>
          </div>
        ) : (
          <div className={`${styles.toolGrid} staff-fill-main grid grid-cols-1 gap-3.5 [grid-auto-rows:1fr] sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-5 2xl:grid-cols-6`}>
            {visibleTools.map(({ tool, index }) => {
              // Every internal tool is a standalone full-page route;
              // tiles simply follow their href.
              const showNewBadge = isRecentlyAdded(tool.addedOn);
              /* Poster picture per tool (2026-12-31): original artwork
                 from the central mapping; tools/links without one keep
                 the icon/gradient card below. */
              const picture = toolPictureFor(tool.url);
              return (
                <div
                  key={`${tool.id}-${index}`}
                  draggable={isCustomizing}
                  onDragStart={() => (draggedItemIndex.current = index)}
                  onDragEnter={() => (draggedOverItemIndex.current = index)}
                  onDragEnd={handleDragSort}
                  onDragOver={(e) => e.preventDefault()}
                  data-tool-card=""
                  className={`${styles.toolWrap} relative flex flex-col ${isCustomizing ? "cursor-grab active:cursor-grabbing" : ""}`}
                  style={{ "--delay": `${140 + index * 45}ms` } as React.CSSProperties}
                >
                  {showNewBadge && (
                    <span className="pointer-events-none absolute left-3 top-3 z-20 rounded-full bg-amber-400 px-2.5 py-1 text-[10px] font-black uppercase tracking-wider text-slate-900 shadow-[0_4px_12px_rgba(245,158,11,0.45)]">
                      New
                    </span>
                  )}
                  {!isCustomizing && hubData && (
                    <button
                      type="button"
                      onClick={() => void togglePin(tool)}
                      aria-pressed={pinnedHrefs.has(tool.url)}
                      aria-label={pinnedHrefs.has(tool.url)
                        ? `Remove ${tool.name} from dashboard boxes`
                        : `Pin ${tool.name} to dashboard boxes`}
                      title={pinnedHrefs.has(tool.url)
                        ? "Pinned to dashboard — tap to remove"
                        : isAdmin
                          ? "Pin to common dashboard boxes"
                          : "Pin to my dashboard boxes"}
                      className={`absolute right-3 top-3 z-20 flex h-9 w-9 items-center justify-center rounded-full border shadow-md backdrop-blur transition hover:scale-110 active:scale-95 ${
                        pinnedHrefs.has(tool.url)
                          ? "border-amber-300 bg-amber-400 text-slate-900"
                          : "border-white/50 bg-white/20 text-white hover:bg-white/35"
                      }`}
                    >
                      <Star size={17} fill={pinnedHrefs.has(tool.url) ? "currentColor" : "none"} />
                    </button>
                  )}
                  <a
                    href={isCustomizing ? undefined : tool.url}
                    onClick={(e) => {
                      if (isCustomizing) e.preventDefault();
                    }}
                    target={tool.isInternal ? "_self" : "_blank"}
                    rel="noopener noreferrer"
                    onMouseMove={isCustomizing ? undefined : handleToolTilt}
                    onMouseLeave={resetToolTilt}
                    aria-label={`${tool.name} — ${toolDescriptionFor(tool)}`}
                    title={`${tool.name} — ${toolDescriptionFor(tool)}`}
                    className={`${styles.toolCard} flex h-full flex-col bg-gradient-to-br ${
                      tool.bgColor || "from-indigo-500 to-violet-600"
                    } text-white ${picture ? "p-0" : "min-h-[10.25rem] justify-between p-4"} ${
                      isCustomizing ? "ring-2 ring-blue-400 ring-offset-2 opacity-95" : ""
                    }`}
                    style={{ animationDelay: `${(index % 10) * 45}ms` }}
                  >
                    {picture ? (
                      <>
                        {/* Poster picture filling the card top, exact tool
                           name as designed overlay lettering (never baked
                           into the artwork), white name strip below.
                           Description stays searchable + in title/aria. */}
                        <span className={hub.picBanner}>
                          {/* eslint-disable-next-line @next/next/no-img-element */}
                          <img
                            src={picture}
                            alt={tool.name}
                            loading="lazy"
                            draggable={false}
                            className={hub.picImg}
                          />
                          <span className={hub.picScrim} aria-hidden="true" />
                          <span className={hub.picTitle} aria-hidden="true">{tool.name}</span>
                          {isCustomizing && (
                            <span className="absolute right-3 top-3 z-10 flex h-9 w-9 items-center justify-center rounded-full border border-white/50 bg-black/25 text-white backdrop-blur">
                              <GripHorizontal size={18} />
                            </span>
                          )}
                        </span>
                        <span className={hub.picStrip}>
                          <span className="block truncate">{tool.name}</span>
                          {!isCustomizing && (
                            <ArrowUpRight size={17} className={hub.picArrow} aria-hidden="true" />
                          )}
                        </span>
                      </>
                    ) : (
                      <>
                        <div className="relative z-10 flex justify-between items-start">
                          <span className={styles.iconChip} aria-hidden="true" style={{ "--icon-delay": `${index * 0.37}s` } as React.CSSProperties}>
                            {React.createElement(toolIconFor(tool), { size: 24, strokeWidth: 2.2 })}
                          </span>
                          {isCustomizing ? (
                            <GripHorizontal size={20} className="text-white/80" />
                          ) : (
                            !tool.isInternal && !hubData && <ExternalLink size={16} className="opacity-75" />
                          )}
                        </div>
                        <div className={`${styles.toolText} relative z-10 pr-6`}>
                          <span className="text-base font-bold block leading-tight line-clamp-2">{tool.name}</span>
                          <span className={`${hub.desc} mt-1 block text-xs font-medium leading-snug line-clamp-2`}>
                            {toolDescriptionFor(tool)}
                          </span>
                        </div>
                        {!isCustomizing && (
                          <ArrowUpRight size={19} className={`${styles.toolArrow} absolute bottom-3.5 right-3.5 z-10`} aria-hidden="true" />
                        )}
                      </>
                    )}
                  </a>
                </div>
              );
            })}
          </div>
        )}

        <p className="flex items-center gap-1.5 px-1 text-xs font-semibold text-slate-400 dark:text-slate-500">
          <FileText size={13} aria-hidden="true" />
          Tip: ★ pins a tool to your dashboard quick boxes. Customize Layout arranges these tools in your own order — your saved order is kept.
          {hiddenCount > 0 && <> {hiddenCount} tool{hiddenCount === 1 ? " is" : "s are"} hidden by Feature Permissions for your role.</>}
        </p>
      </div>
    </div>
  );
}
