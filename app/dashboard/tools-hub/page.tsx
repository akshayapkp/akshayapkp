"use client";

/* Tools page (Toolbox) — redesigned 2026-12-30 after the reference
   webadmin#favBlock layout (Irfan's direction): sticky search +
   category pills with scroll-spy, tinted category sections,
   portrait illustrated cards, star-to-Favourites (saved on this
   computer), wide favourite cards. Preserved from before: Feature
   Permissions filtering, live search, Ctrl+K, tool count, NEW
   badges (21 days), external-link handling, and Customize Layout
   drag-rearrange with the same saved-order storage/migration
   (app/dashboard/lib/quickTools.ts) — dragging now works within
   and across sections and reorders the one saved list, so an
   existing custom order carries over unchanged. New registry tools
   appear automatically (app/dashboard/lib/toolCategories.ts).
   Merged 2026-12-31 with jan1: poster pictures on cards,
   dashboard pin (pin icon, separate from favourite star),
   per-login layout prefs, festival decor, screen-fit shell.
   Scroll container note: the dashboard <main class=
   "dashboard-content"> scrolls, not the window — sticky toolbar,
   scroll-margin and the IntersectionObserver root all target it. */

import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import {
  ArrowRight,
  ExternalLink,
  Globe,
  GripHorizontal,
  FileText,
  LayoutGrid,
  Pin,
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
  isRecentlyAdded,
  loadQuickTools,
  saveQuickToolsOrder,
  toolDescriptionFor,
  type QuickLinkItem,
} from "../lib/quickTools";
import {
  MAX_DASHBOARD_CARDS, dashboardCardsForUser, dashboardCardsOrDefault,
  withPersonalDashboardCards, type HubData,
} from "@/lib/quick-hub";
import { loadHubData, saveHubData } from "@/lib/quick-hub-store";
import { toolPictureFor } from "@/lib/tool-card-pictures";
import { useUserPreferences } from "@/app/components/useUserPreferences";
import PrefScopeToggle from "@/app/components/PrefScopeToggle";
import { FestivalCardDecor, useFestivalState } from "../../FestivalCelebration";
import type { PrefScope, ToolsFavourites, ToolsLayout } from "@/lib/user-preferences";
import {
  TOOL_CATEGORIES,
  categoryById,
  gradientForTool,
  homeCategoryForTool,
  patternForTool,
  type ToolCategoryId,
} from "../lib/toolCategories";

const FAVOURITES_KEY = "tools_hub_favourites_v1";

/* Distinct icon per tool — from the central feature registry, the
   same icon Feature Permissions shows for that tool. Staff-added
   external links keep the globe. */
function toolIconFor(tool: QuickLinkItem) {
  const permission = toolPermissionForUrl(tool.url);
  return permission ? featureIcon(registryEntry(permission)?.icon) : undefined;
}


/* Gentle mouse-follow 3D tilt + art highlight (reduced-motion safe). */
function handleTilt(event: React.MouseEvent<HTMLElement>) {
  if (window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
  const el = event.currentTarget;
  const rect = el.getBoundingClientRect();
  const px = (event.clientX - rect.left) / rect.width;
  const py = (event.clientY - rect.top) / rect.height;
  el.style.setProperty("--ry", `${((px - 0.5) * 9).toFixed(2)}deg`);
  el.style.setProperty("--rx", `${((0.5 - py) * 8).toFixed(2)}deg`);
  el.style.setProperty("--mx", `${(px * 100).toFixed(1)}%`);
  el.style.setProperty("--my", `${(py * 100).toFixed(1)}%`);
}
function resetTilt(event: React.MouseEvent<HTMLElement>) {
  event.currentTarget.style.setProperty("--rx", "0deg");
  event.currentTarget.style.setProperty("--ry", "0deg");
}

interface Section {
  id: ToolCategoryId;
  label: string;
  accent: string;
  tools: { tool: QuickLinkItem; index: number }[];
}

export default function ToolsHubPage() {
  const festivalState = useFestivalState();
  const prefs = useUserPreferences();
  const [layoutScope, setLayoutScope] = useState<PrefScope>("own");
  const layoutAppliedRef = useRef(false);
  /* Pin a tool to the dashboard quick boxes (pin icon). Staff pin
     to their own panel only; admin pins to the common dashboard. */
  const [hubData, setHubData] = useState<HubData | null>(null);
  const [hubSyncOk, setHubSyncOk] = useState(false);
  const [pinNotice, setPinNotice] = useState("");
  const [pinUsername, setPinUsername] = useState("");
  const [quickLinks, setQuickLinks] = useState<QuickLinkItem[]>([]);
  const [favourites, setFavourites] = useState<string[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isCustomizing, setIsCustomizing] = useState(false);
  const [activeCategory, setActiveCategory] = useState<ToolCategoryId>("favourites");
  const [draggingIndex, setDraggingIndex] = useState<number | null>(null);
  const [dragOverIndex, setDragOverIndex] = useState<number | null>(null);
  const [starPopUrl, setStarPopUrl] = useState<string | null>(null);
  const customizeSnapshot = useRef<QuickLinkItem[] | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);
  const pillsRef = useRef<HTMLDivElement>(null);
  const sectionRefs = useRef(new Map<ToolCategoryId, HTMLElement>());
  const spyLockUntil = useRef(0);
  const hashScrolled = useRef(false);
  const { permissions, role, checking: permissionsChecking } = useFeaturePermissions();

  /* Feature Permissions: a tool card shows only when its own switch
     (and the Tools master switch) is ON for this role. Hidden tools
     stay in quickLinks so Customize Layout saving preserves their
     saved position; search/favourites cannot resurrect them. */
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
      const username = String(JSON.parse(localStorage.getItem("loggedInUser") || "{}")?.username || "");
      const ownKey = username ? `${FAVOURITES_KEY}:${username}` : FAVOURITES_KEY;
      const saved = JSON.parse(
        localStorage.getItem(ownKey) ?? localStorage.getItem(FAVOURITES_KEY) ?? "[]",
      );
      if (Array.isArray(saved)) setFavourites(saved.filter((u) => typeof u === "string"));
    } catch {
      /* corrupted favourites: start empty, never break the page */
    }
    try {
      setPinUsername(String(JSON.parse(localStorage.getItem("loggedInUser") || "{}")?.username || ""));
    } catch { /* pin stays common-scope only */ }
    void loadHubData().then((hub) => {
      setHubData(hub.data);
      setHubSyncOk(hub.synced);
    });
  }, []);

  /* Per-login saved layout (server copy keyed by login) applies
     once ready; local order above is the instant-paint cache. */
  useEffect(() => {
    if (!prefs.ready || layoutAppliedRef.current || isCustomizing) return;
    layoutAppliedRef.current = true;
    const saved = prefs.get<ToolsLayout>("toolsLayout");
    if (saved?.order?.length) setQuickLinks(loadQuickTools(saved.order));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.ready, isCustomizing]);

  const favouritesAppliedRef = useRef(false);
  useEffect(() => {
    if (!prefs.ready || favouritesAppliedRef.current) return;
    favouritesAppliedRef.current = true;
    const saved = prefs.get<ToolsFavourites>("toolsFavourites");
    if (saved?.urls) setFavourites(saved.urls);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.ready]);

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

  const toggleFavourite = useCallback((url: string) => {
    setFavourites((prev) => {
      const next = prev.includes(url) ? prev.filter((u) => u !== url) : [...prev, url];
      try {
        const username = String(JSON.parse(localStorage.getItem("loggedInUser") || "{}")?.username || "");
        localStorage.setItem(
          username ? `${FAVOURITES_KEY}:${username}` : FAVOURITES_KEY,
          JSON.stringify(next),
        );
      } catch {
        /* storage full/blocked: favourite still applies this visit */
      }
      void prefs.save("toolsFavourites", { urls: next }, "own");
      return next;
    });
    setStarPopUrl(url);
    window.setTimeout(() => setStarPopUrl((u) => (u === url ? null : u)), 450);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  // Ctrl+K focuses the tool search on this page.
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

  /* Sections: Favourites + New overlay the home categories; every
     allowed tool appears in its home section, in saved order.
     Search live-filters every section (duplicates included). */
  const sections = useMemo<Section[]>(() => {
    const query = searchQuery.trim().toLowerCase();
    const indexed = allowedTools
      .map((tool) => ({ tool, index: quickLinks.indexOf(tool) }))
      .filter(
        ({ tool }) =>
          !query ||
          tool.name.toLowerCase().includes(query) ||
          toolDescriptionFor(tool).toLowerCase().includes(query) ||
          categoryById(homeCategoryForTool(tool)).label.toLowerCase().includes(query)
      );
    const favouriteSet = new Set(favourites);
    return TOOL_CATEGORIES.map((category) => {
      let tools: Section["tools"];
      if (category.id === "favourites") {
        tools = indexed.filter(({ tool }) => favouriteSet.has(tool.url));
      } else if (category.id === "new") {
        tools = indexed
          .filter(({ tool }) => isRecentlyAdded(tool.addedOn))
          .sort((a, b) => String(b.tool.addedOn).localeCompare(String(a.tool.addedOn)));
      } else {
        tools = indexed.filter(({ tool }) => homeCategoryForTool(tool) === category.id);
      }
      return { ...category, tools };
    }).filter(
      (section) =>
        section.tools.length > 0 || (section.id === "favourites" && !query)
    );
  }, [allowedTools, quickLinks, favourites, searchQuery]);

  const sectionsKey = sections.map((s) => `${s.id}:${s.tools.length}`).join("|");
  const anyVisible = sections.some((s) => s.tools.length > 0);

  /* Scroll-spy: highlight the pill of the section under the toolbar.
     Root is the dashboard scroll container (<main>), found from a
     section element; falls back to the viewport. */
  useEffect(() => {
    const elements = [...sectionRefs.current.values()].filter((el) => el.isConnected);
    if (!elements.length) return;
    const root = elements[0].closest(".dashboard-content") as Element | null;
    const observer = new IntersectionObserver(
      (entries) => {
        if (Date.now() < spyLockUntil.current) return;
        const hit = entries
          .filter((e) => e.isIntersecting)
          .sort((a, b) => a.boundingClientRect.top - b.boundingClientRect.top)[0];
        if (hit) {
          const id = hit.target.getAttribute("data-category") as ToolCategoryId | null;
          if (id) setActiveCategory(id);
        }
      },
      { root, rootMargin: "-110px 0px -62% 0px", threshold: 0 }
    );
    elements.forEach((el) => observer.observe(el));
    return () => observer.disconnect();
  }, [sectionsKey]);

  /* Keep the active pill visible in the horizontally scrolling bar
     (scroll the bar itself only, never the page). */
  useEffect(() => {
    const bar = pillsRef.current;
    const pill = bar?.querySelector<HTMLElement>(`[data-pill="${activeCategory}"]`);
    if (!bar || !pill) return;
    bar.scrollTo({
      left: pill.offsetLeft - bar.clientWidth / 2 + pill.clientWidth / 2,
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });
  }, [activeCategory]);

  const scrollToCategory = useCallback((id: ToolCategoryId) => {
    const el = sectionRefs.current.get(id);
    if (!el) return;
    setActiveCategory(id);
    spyLockUntil.current = Date.now() + 1000;
    el.scrollIntoView({
      behavior: window.matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
      block: "start",
    });
    try {
      history.replaceState(null, "", `#cat-${id}`);
    } catch {
      /* hash is a nicety only */
    }
  }, []);

  /* Arriving with #cat-<id> (pill click in a previous visit / link):
     jump to that section once tools are on screen. */
  useEffect(() => {
    if (hashScrolled.current || !quickLinks.length) return;
    hashScrolled.current = true;
    const match = window.location.hash.match(/^#cat-([a-z]+)$/);
    if (match && sectionRefs.current.has(match[1] as ToolCategoryId)) {
      requestAnimationFrame(() => scrollToCategory(match[1] as ToolCategoryId));
    }
  }, [quickLinks.length, scrollToCategory]);

  /* Customize Layout: drag any card (Favourites/New duplicates
     included) onto another; the one saved list reorders, so the
     saved order — and each section's order inside it — is kept. */
  const handleDragSort = () => {
    if (draggingIndex !== null && dragOverIndex !== null && draggingIndex !== dragOverIndex) {
      const next = [...quickLinks];
      const [moved] = next.splice(draggingIndex, 1);
      next.splice(dragOverIndex, 0, moved);
      setQuickLinks(next);
    }
    setDraggingIndex(null);
    setDragOverIndex(null);
  };

  const startCustomizing = () => {
    setSearchQuery("");
    customizeSnapshot.current = quickLinks;
    setIsCustomizing(true);
  };
  const handleSaveLayout = () => {
    saveQuickToolsOrder(quickLinks); // this computer's instant-paint cache
    /* Server copy keyed by login: staff = own panel only; admin
       picks common vs own with the toggle while customizing. */
    void prefs.save(
      "toolsLayout",
      { order: quickLinks },
      prefs.isAdmin ? layoutScope : "own"
    );
    customizeSnapshot.current = null;
    setIsCustomizing(false);
  };
  const handleResetLayout = () => {
    void prefs.reset("toolsLayout", prefs.isAdmin ? layoutScope : "own");
    layoutAppliedRef.current = false;
    customizeSnapshot.current = null;
    setQuickLinks(loadQuickTools(null));
    setIsCustomizing(false);
  };
  const cancelCustomizing = () => {
    if (customizeSnapshot.current) setQuickLinks(customizeSnapshot.current);
    customizeSnapshot.current = null;
    setIsCustomizing(false);
  };

  const renderArt = (tool: QuickLinkItem, accent: string, wide: boolean) => {
    /* Poster picture per tool (jan1 2026-12-31): original artwork
       fills the art area, exact tool name as overlay lettering on
       portrait cards (never baked into artwork); tools without a
       picture keep the gradient/icon art below. */
    const picture = toolPictureFor(tool.url);
    if (picture) {
      return (
        <div className={`${hub.art} ${wide ? hub.favArt : ""}`} aria-hidden="true">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={picture} alt="" loading="lazy" draggable={false} className={hub.picImg} />
          <span className={hub.picScrim} />
          {!wide && <span className={hub.picTitle}>{tool.name}</span>}
        </div>
      );
    }
    const Icon = toolIconFor(tool) || Globe;
    const [g1, g2] = gradientForTool(tool.bgColor, accent);
    return (
      <div
        className={`${hub.art} ${wide ? hub.favArt : ""}`}
        style={{ "--g1": g1, "--g2": g2 } as React.CSSProperties}
        aria-hidden="true"
      >
        <span className={`${hub.artPattern} ${hub[`pattern${patternForTool(tool.url)}`]}`} />
        <span className={hub.artBlob} />
        <Icon size={104} strokeWidth={1.4} className={hub.artWatermark} />
        <span className={hub.artIcon} style={{ "--icon-delay": `${(patternForTool(tool.url) * 0.9).toFixed(1)}s` } as React.CSSProperties}>
          <Icon size={wide ? 27 : 34} strokeWidth={2.1} />
        </span>
      </div>
    );
  };

  const renderCard = (section: Section, tool: QuickLinkItem, index: number, position: number) => {
    const isFavourite = favourites.includes(tool.url);
    const showNew = isRecentlyAdded(tool.addedOn);
    const [g1, g2] = gradientForTool(tool.bgColor, section.accent);
    const wide = section.id === "favourites";
    const dragProps = {
      draggable: isCustomizing,
      onDragStart: () => setDraggingIndex(index),
      onDragEnter: () => setDragOverIndex(index),
      onDragEnd: handleDragSort,
      onDragOver: (e: React.DragEvent) => e.preventDefault(),
      onDrop: (e: React.DragEvent) => e.preventDefault(),
    };
    const stateClass = `${draggingIndex === index ? hub.dragging : ""} ${
      isCustomizing && dragOverIndex === index && draggingIndex !== null && draggingIndex !== index
        ? hub.dropTarget
        : ""
    }`;
    const star = (
      <button
        type="button"
        draggable={false}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          toggleFavourite(tool.url);
        }}
        title={isFavourite ? "Remove from Favourites" : "Add to Favourites"}
        aria-label={`${isFavourite ? "Remove" : "Add"} ${tool.name} ${isFavourite ? "from" : "to"} Favourites`}
        aria-pressed={isFavourite}
        className={`${hub.starBtn} ${isFavourite ? hub.starOn : ""} ${starPopUrl === tool.url ? hub.starPop : ""}`}
      >
        <Star size={18} fill={isFavourite ? "currentColor" : "none"} strokeWidth={2.2} />
      </button>
    );
    const pin = !isCustomizing && hubData ? (
      <button
        type="button"
        draggable={false}
        onClick={(e) => {
          e.preventDefault();
          e.stopPropagation();
          void togglePin(tool);
        }}
        aria-pressed={pinnedHrefs.has(tool.url)}
        aria-label={pinnedHrefs.has(tool.url)
          ? `Remove ${tool.name} from dashboard boxes`
          : `Pin ${tool.name} to dashboard boxes`}
        title={pinnedHrefs.has(tool.url)
          ? "Pinned to dashboard — tap to remove"
          : isAdmin
            ? "Pin to common dashboard boxes"
            : "Pin to my dashboard boxes"}
        className={`${hub.pinBtn} ${pinnedHrefs.has(tool.url) ? hub.pinOn : ""}`}
      >
        <Pin size={16} fill={pinnedHrefs.has(tool.url) ? "currentColor" : "none"} strokeWidth={2.2} />
      </button>
    ) : null;
    const linkProps = {
      href: isCustomizing ? undefined : tool.url,
      onClick: (e: React.MouseEvent) => {
        if (isCustomizing) e.preventDefault();
      },
      target: tool.isInternal ? "_self" : "_blank",
      rel: "noopener noreferrer",
      "aria-label": tool.name,
    };

    if (wide) {
      return (
        <article
          key={`${section.id}-${tool.url}-${index}`}
          {...dragProps}
          onMouseMove={isCustomizing ? undefined : handleTilt}
          onMouseLeave={resetTilt}
          data-tool-card=""
        className={`${hub.favCard} ${stateClass}`}
          style={{ "--cat": section.accent, "--g1": g1, "--g2": g2, "--delay": `${Math.min(position, 10) * 50}ms` } as React.CSSProperties}
        >
          <a {...linkProps} className={hub.favLink}>
            {renderArt(tool, section.accent, true)}
            <span className={hub.favBody}>
              <span className={hub.favTitle}>
                {tool.name}
                {!tool.isInternal && <ExternalLink size={13} className={hub.extIcon} aria-hidden="true" />}
              </span>
              <span className={hub.favDesc}>{toolDescriptionFor(tool)}</span>
              {!isCustomizing && (
                <span className={hub.openPill}>
                  Open <ArrowRight size={13} aria-hidden="true" />
                </span>
              )}
            </span>
          </a>
          {showNew && <span className={hub.newBadge}>NEW</span>}
          {isCustomizing && <GripHorizontal size={19} className={hub.grip} aria-hidden="true" />}
          {star}
          {pin}
        </article>
      );
    }

    return (
      <article
        key={`${section.id}-${tool.url}-${index}`}
        {...dragProps}
        onMouseMove={isCustomizing ? undefined : handleTilt}
        onMouseLeave={resetTilt}
        data-tool-card=""
        className={`${hub.card} ${stateClass}`}
        style={{ "--cat": section.accent, "--g1": g1, "--g2": g2, "--delay": `${Math.min(position, 12) * 45}ms` } as React.CSSProperties}
      >
        <a {...linkProps} className={hub.cardLink}>
          {renderArt(tool, section.accent, false)}
          <span className={`${hub.cardBody} block`}>
            <span className={hub.cardTitle}>
              {tool.name}
              {!tool.isInternal && <ExternalLink size={13} className={hub.extIcon} aria-hidden="true" />}
            </span>
            <span className={hub.cardDesc}>{toolDescriptionFor(tool)}</span>
          </span>
        </a>
        {showNew && <span className={hub.newBadge}>NEW</span>}
        {isCustomizing && <GripHorizontal size={19} className={hub.grip} aria-hidden="true" />}
        {star}
        {pin}
      </article>
    );
  };

  return (
    <div className={`${styles.root} ${hub.page} staff-fill relative overflow-x-hidden bg-transparent p-2 sm:p-3 lg:p-4 xl:p-5`}>
      <FestivalCardDecor state={festivalState} selector="[data-tool-card]" placement="edge" />
      <div className={`staff-fill-main flex flex-col gap-3 ${isCustomizing ? hub.customizing : ""}`}>
        <div className={`${hub.hero} ${styles.rise} relative overflow-hidden px-5 py-4 sm:px-7 sm:py-4`}>
          <div className="relative z-10 flex flex-wrap items-center gap-4">
            <span className={styles.panelIcon} aria-hidden="true" style={{ width: 54, height: 54, borderRadius: 18 }}>
              <LayoutGrid size={26} />
            </span>
            <div className="min-w-0 flex-1">
              <h2 className="text-2xl font-black tracking-tight sm:text-[26px]">Tools</h2>
              <p className={`${hub.heroSub} mt-0.5 text-sm font-semibold`}>
                {isCustomizing
                  ? "Drag cards to rearrange — order is kept inside every category. Then Save Layout."
                  : "All tools in one place, by category — tap the star to keep favourites on top"}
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
                  onClick={cancelCustomizing}
                  className="flex items-center gap-1.5 rounded-xl bg-white/15 px-3.5 py-2 text-xs font-bold text-white backdrop-blur transition hover:bg-white/25"
                >
                  Cancel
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
            📌 {pinNotice}
          </p>
        )}
        <div className={`${hub.toolbar} ${styles.rise}`} style={{ "--delay": "70ms" } as React.CSSProperties}>
          <div className={hub.searchBox}>
            <Search size={18} className={`${hub.searchIcon} pointer-events-none absolute left-3.5`} aria-hidden="true" />
            <input
              ref={searchRef}
              type="text"
              value={searchQuery}
              onChange={(event) => setSearchQuery(event.target.value)}
              placeholder="Search tools…  (e.g. passport, pdf, resume)"
              aria-label="Search tools"
              className={`${hub.searchInput} w-full bg-transparent py-2.5 pl-11 pr-20 text-sm font-semibold outline-none`}
            />
            {searchQuery ? (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                aria-label="Clear search"
                className="absolute right-2.5 flex h-7 w-7 items-center justify-center rounded-full bg-slate-500/10 text-slate-500 transition hover:bg-slate-500/20 dark:text-slate-300"
              >
                <X size={15} />
              </button>
            ) : (
              <span className={`${hub.kbd} pointer-events-none absolute right-2.5 hidden rounded-md px-2 py-1 text-[10px] font-extrabold sm:block`}>
                Ctrl+K
              </span>
            )}
          </div>
          <nav ref={pillsRef} className={hub.pills} aria-label="Tool categories">
            {sections.map((section) => (
              <button
                key={section.id}
                type="button"
                data-pill={section.id}
                onClick={() => scrollToCategory(section.id)}
                aria-current={activeCategory === section.id ? "true" : undefined}
                className={`${hub.pill} ${activeCategory === section.id ? hub.pillActive : ""}`}
                style={{ "--cat": section.accent } as React.CSSProperties}
              >
                <span className={hub.pillDot} aria-hidden="true" />
                {section.label}
                <span className={hub.pillCount}>{section.tools.length}</span>
              </button>
            ))}
            {isCustomizing && (
              <button
                type="button"
                onClick={handleSaveLayout}
                className="flex shrink-0 items-center gap-1.5 rounded-full bg-emerald-600 px-4 py-2 text-xs font-extrabold text-white shadow-md transition hover:bg-emerald-700"
              >
                <Save size={14} /> Save Layout
              </button>
            )}
          </nav>
        </div>

        {permissionsChecking ? (
          <div className={`${hub.empty} staff-fill-main flex flex-col items-center justify-center px-5 py-12 text-center`}>
            <p className="text-base font-bold">Loading tools…</p>
          </div>
        ) : !anyVisible ? (
          <div className={`${hub.empty} staff-fill-main flex flex-col items-center justify-center px-5 py-12 text-center`}>
            <p className="text-base font-bold">
              {searchQuery.trim() ? <>No tools match “{searchQuery.trim()}”</> : "No tools are enabled for your role"}
            </p>
            <p className="mt-1 text-sm">
              {searchQuery.trim()
                ? "Try a shorter word — for example “photo”, “pdf” or “aadhaar”."
                : "Ask admin to enable tools for your role in Feature Permissions."}
            </p>
            {searchQuery.trim() && (
              <button
                type="button"
                onClick={() => setSearchQuery("")}
                className="mt-4 rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-110"
              >
                Show all tools
              </button>
            )}
          </div>
        ) : (
          sections.map((section) => (
            <section
              key={section.id}
              id={`cat-${section.id}`}
              data-category={section.id}
              ref={(el) => {
                if (el) sectionRefs.current.set(section.id, el);
                else sectionRefs.current.delete(section.id);
              }}
              className={hub.section}
              style={{ "--cat": section.accent } as React.CSSProperties}
              aria-label={`${section.label} tools`}
            >
              <div className={hub.sectionHead}>
                <span className={hub.sectionDot} aria-hidden="true" />
                <h3 className={hub.sectionTitle}>{section.label}</h3>
                <span className={hub.sectionCount}>{section.tools.length}</span>
                {section.id === "favourites" && section.tools.length > 0 && (
                  <span className={hub.sectionHint}>saved on this computer</span>
                )}
                {section.id === "new" && <span className={hub.sectionHint}>added in the last 21 days</span>}
              </div>
              {section.id === "favourites" && section.tools.length === 0 ? (
                <div className={hub.favEmpty} style={{ "--cat": section.accent } as React.CSSProperties}>
                  <Star size={22} className="shrink-0 text-amber-500" aria-hidden="true" />
                  <span>
                    No favourites yet — tap the <strong>star</strong> on any tool card and it will stay here on
                    top, on this computer.
                  </span>
                </div>
              ) : (
                <div className={section.id === "favourites" ? hub.favGrid : hub.grid}>
                  {section.tools.map(({ tool, index }, position) => renderCard(section, tool, index, position))}
                </div>
              )}
            </section>
          ))
        )}

        <p className="flex items-center gap-1.5 px-1 text-xs font-semibold text-slate-400 dark:text-slate-500">
          <FileText size={13} aria-hidden="true" />
          Tip: ★ star keeps a tool in Favourites on this computer, 📌 pin puts it in your dashboard quick
          boxes, and Customize Layout arranges tools in your own order — your saved order is kept.
          {hiddenCount > 0 && (
            <> {hiddenCount} tool{hiddenCount === 1 ? " is" : "s are"} hidden by Feature Permissions for your role.</>
          )}
        </p>
      </div>
    </div>
  );
}
