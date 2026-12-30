"use client";

/* Quick Hub — staff announcements + quick links (new-version style,
 * 2026-12-30). Announcements published here appear in the dashboard
 * notification bell for the targeted staff; data syncs to every
 * centre computer via lib/quick-hub-store.ts (localStorage cache
 * fallback). Site shortcuts come from the central registry, so
 * they always point at current paths. */

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Rocket, Megaphone, Plus, Trash2, Globe, ExternalLink, X, Pencil,
  FileText, Settings, Users, Wallet, Star, Shield, Check, Eye, EyeOff,
  Bell, Link2, CloudUpload, MonitorSmartphone, CalendarClock,
  LayoutGrid, ArrowUp, ArrowDown, GripVertical, RotateCcw, Lock, Search,
} from "lucide-react";
import { confirmPopup } from "@/lib/components/AppPopup";
import {
  MAX_DASHBOARD_CARDS, dashboardCardTargets, dashboardCardsForUser,
  dashboardCardsOrDefault, isExternalCardHref, moveDashboardCard,
  normalizeDashboardCardHref, personalCardsKey, withPersonalDashboardCards,
  normalizeQuickLinkUrl, reorderDashboardCard, siteShortcuts,
  upsertAnnouncement, upsertDashboardCard, upsertQuickLink,
  type Announcement, type DashboardCard, type HubData, type QuickLink,
} from "@/lib/quick-hub";
import { loadHubData, saveHubData } from "@/lib/quick-hub-store";
import { hasFeatureAccess, mergePermissions } from "@/lib/feature-permissions";
import { featureIcon } from "@/app/components/feature-icons";

const COLORS = [
  "bg-blue-600", "bg-teal-600", "bg-emerald-600", "bg-purple-600",
  "bg-pink-600", "bg-rose-600", "bg-amber-600", "bg-indigo-600",
];

const ICONS = [
  { name: "Globe", component: Globe },
  { name: "Rocket", component: Rocket },
  { name: "FileText", component: FileText },
  { name: "Settings", component: Settings },
  { name: "Users", component: Users },
  { name: "Wallet", component: Wallet },
  { name: "Star", component: Star },
  { name: "Shield", component: Shield },
];

const toolIcon = (iconName: string) =>
  ICONS.find((i) => i.name === iconName)?.component ?? Globe;

const inputCls =
  "w-full rounded-xl border border-slate-200 bg-slate-50/70 px-3 py-2.5 text-sm font-semibold text-slate-800 outline-none transition focus:border-cyan-400 focus:bg-white focus:ring-4 focus:ring-cyan-500/10 dark:border-slate-700 dark:bg-slate-800/70 dark:text-slate-100 dark:focus:bg-slate-800";
const labelCls =
  "mb-1 block text-[10px] font-black uppercase tracking-wider text-slate-500 dark:text-slate-400";

/* Icon choices for external / custom dashboard cards (registry keys). */
const CARD_ICON_KEYS = [
  "globe", "rocket", "file-text", "calendar-days", "bell", "star",
  "shield-check", "wallet", "users-round", "printer", "scan-text",
  "layout-grid", "receipt", "home", "bot", "image-plus",
];

export default function QuickHub() {
  const [activeTab, setActiveTab] = useState<"cards" | "links" | "announcements">("announcements");
  const [data, setData] = useState<HubData>({ announcements: [], quickLinks: [] });
  const [syncOk, setSyncOk] = useState<boolean | null>(null);
  const [notice, setNotice] = useState("");

  const [toolModal, setToolModal] = useState(false);
  const [editingLink, setEditingLink] = useState<QuickLink | null>(null);
  const [toolName, setToolName] = useState("");
  const [toolUrl, setToolUrl] = useState("");
  const [toolColor, setToolColor] = useState("bg-blue-600");
  const [toolIconName, setToolIconName] = useState("Globe");
  const [toolError, setToolError] = useState("");

  const [annModal, setAnnModal] = useState(false);
  const [editingAnn, setEditingAnn] = useState<Announcement | null>(null);
  const [annTitle, setAnnTitle] = useState("");
  const [annSubtitle, setAnnSubtitle] = useState("");
  const [annContent, setAnnContent] = useState("");
  const [annExpires, setAnnExpires] = useState("");
  const [targetAll, setTargetAll] = useState(true);
  const [selectedStaff, setSelectedStaff] = useState<string[]>([]);
  const [annError, setAnnError] = useState("");

  const [staffList, setStaffList] = useState<string[]>([]);
  const [role, setRole] = useState("");
  const [permissions, setPermissions] = useState(() => mergePermissions([]));

  /* Dashboard cards editor (admin only; staff see the result). */
  const [cardModal, setCardModal] = useState(false);
  const [editingCard, setEditingCard] = useState<DashboardCard | null>(null);
  const [cardMode, setCardMode] = useState<"internal" | "external">("internal");
  const [cardTargetHref, setCardTargetHref] = useState("");
  const [cardCustomPath, setCardCustomPath] = useState("");
  const [cardLabel, setCardLabel] = useState("");
  const [cardSub, setCardSub] = useState("");
  const [cardUrl, setCardUrl] = useState("");
  const [cardIcon, setCardIcon] = useState("globe");
  const [cardSearch, setCardSearch] = useState("");
  const [cardError, setCardError] = useState("");
  const [dragCardId, setDragCardId] = useState<string | null>(null);
  const [username, setUsername] = useState("");
  /* Card edit scope: "common" = admin's list for everyone;
     "personal" = only this login's panel. Staff are personal-only. */
  const [cardScope, setCardScope] = useState<"common" | "personal">("common");

  useEffect(() => {
    let cancelled = false;
    (async () => {
      const result = await loadHubData();
      if (cancelled) return;
      setData(result.data);
      setSyncOk(result.synced);
    })();
    try {
      const tab = new URLSearchParams(window.location.search).get("tab");
      if (tab === "cards" || tab === "links" || tab === "announcements") {
        setActiveTab(tab);
      }
      const user = JSON.parse(localStorage.getItem("loggedInUser") || "{}");
      setRole(String(user.role || ""));
      setUsername(String(user.username || ""));
      if (String(user.role || "").trim().toLowerCase() !== "admin") {
        setCardScope("personal");
      }
      setPermissions(mergePermissions(JSON.parse(localStorage.getItem("role_feature_permissions") || "[]")));
      const staff = JSON.parse(localStorage.getItem("staff_members") || "[]");
      if (Array.isArray(staff)) {
        const names = staff
          .map((s: any) => String(s?.name || s?.username || s?.firstName || "").trim())
          .filter(Boolean);
        setStaffList(Array.from(new Set(names)));
      }
    } catch {}
    return () => { cancelled = true; };
  }, []);

  const persist = async (next: HubData, message: string) => {
    setData(next);
    const synced = await saveHubData(next, syncOk === true);
    setSyncOk(synced);
    setNotice(synced ? message : `${message} Saved on this computer only — sync will retry next time.`);
  };

  /* Site shortcuts from the registry, filtered by this role's
     Feature Permissions so nobody sees a shortcut they cannot open. */
  const shortcuts = useMemo(
    () => siteShortcuts().filter((s) => hasFeatureAccess(permissions, s.permissionName, role)),
    [permissions, role],
  );

  const openAddLink = () => {
    setEditingLink(null); setToolName(""); setToolUrl("");
    setToolColor("bg-blue-600"); setToolIconName("Globe"); setToolError("");
    setToolModal(true);
  };
  const openEditLink = (link: QuickLink) => {
    setEditingLink(link); setToolName(link.name); setToolUrl(link.url);
    setToolColor(link.bgColor); setToolIconName(link.iconName); setToolError("");
    setToolModal(true);
  };
  const saveLink = (e: React.FormEvent) => {
    e.preventDefault();
    const url = normalizeQuickLinkUrl(toolUrl);
    if (!toolName.trim()) { setToolError("Give the link a name."); return; }
    if (!url) { setToolError("That link does not look right. Paste a full website address, e.g. https://example.com"); return; }
    const link: QuickLink = {
      id: editingLink?.id ?? Date.now(),
      name: toolName.trim(), url, bgColor: toolColor, iconName: toolIconName,
    };
    void persist(
      { ...data, quickLinks: upsertQuickLink(data.quickLinks, link) },
      editingLink ? "Quick link updated." : "Quick link added.",
    );
    setToolModal(false);
  };
  const deleteLink = async (link: QuickLink) => {
    if (!await confirmPopup(`Delete quick link "${link.name}"?`, { danger: true })) return;
    void persist(
      { ...data, quickLinks: data.quickLinks.filter((l) => l.id !== link.id) },
      "Quick link deleted.",
    );
  };

  /* ---- Dashboard cards ---- */
  const isAdmin = role.trim().toLowerCase() === "admin";
  const effectiveScope = isAdmin ? cardScope : "personal";
  const personalKey = personalCardsKey(username);
  const hasPersonalCards =
    !!personalKey && data.personalDashboardCards?.[personalKey] !== undefined;
  /* Personal editor starts from the login's effective cards, so the
     first change copies the common list into their own panel and
     leaves everyone else untouched. */
  const cards = effectiveScope === "common"
    ? dashboardCardsOrDefault(data)
    : dashboardCardsForUser(data, username).cards;
  const cardsCustomized = effectiveScope === "common"
    ? data.dashboardCards !== undefined
    : hasPersonalCards;
  const canEditCards = effectiveScope === "personal" ? !!personalKey : isAdmin;
  const cardTargets = useMemo(() => dashboardCardTargets(), []);

  const persistCards = (next: DashboardCard[] | undefined, message: string) => {
    if (!canEditCards) return;
    if (effectiveScope === "personal") {
      void persist(
        withPersonalDashboardCards(data, username, next),
        `${message} Only your panel changed.`,
      );
    } else {
      void persist({ ...data, dashboardCards: next }, message);
    }
  };

  const applyTarget = (href: string) => {
    const target = cardTargets.find((t) => t.href === href);
    setCardTargetHref(href);
    setCardCustomPath("");
    if (target) {
      setCardLabel(target.label);
      setCardSub(target.sub);
      setCardIcon(target.icon);
    }
  };

  const openAddCard = () => {
    setEditingCard(null);
    setCardMode("internal");
    setCardUrl(""); setCardSearch(""); setCardError("");
    const first = cardTargets[0];
    setCardTargetHref(first?.href || "");
    setCardCustomPath("");
    setCardLabel(first?.label || "");
    setCardSub(first?.sub || "");
    setCardIcon(first?.icon || "globe");
    setCardModal(true);
  };
  const openEditCard = (card: DashboardCard) => {
    setEditingCard(card);
    setCardLabel(card.label); setCardSub(card.sub); setCardIcon(card.icon);
    setCardSearch(""); setCardError("");
    if (isExternalCardHref(card.href)) {
      setCardMode("external"); setCardUrl(card.href);
      setCardTargetHref(""); setCardCustomPath("");
    } else {
      setCardMode("internal"); setCardUrl("");
      const known = cardTargets.some((t) => t.href === card.href);
      setCardTargetHref(known ? card.href : "");
      setCardCustomPath(known ? "" : card.href);
    }
    setCardModal(true);
  };
  const saveCard = (e: React.FormEvent) => {
    e.preventDefault();
    if (!cardLabel.trim()) { setCardError("Give the card a name."); return; }
    let card: DashboardCard;
    if (cardMode === "external") {
      const href = normalizeDashboardCardHref(cardUrl);
      if (!href || !isExternalCardHref(href)) {
        setCardError("Paste a full https website address, e.g. https://example.gov.in");
        return;
      }
      card = {
        id: editingCard?.id ?? `card-${Date.now()}`,
        label: cardLabel.trim(), sub: cardSub.trim(), href, icon: cardIcon,
      };
    } else {
      const rawHref = cardCustomPath.trim() || cardTargetHref;
      const href = normalizeDashboardCardHref(rawHref);
      if (!href || isExternalCardHref(href)) {
        setCardError("Choose a page from the list, or type an internal path like /dashboard/tools-hub");
        return;
      }
      const target = cardTargets.find((t) => t.href === href);
      card = {
        id: editingCard?.id ?? `card-${Date.now()}`,
        label: cardLabel.trim(), sub: cardSub.trim(), href, icon: cardIcon,
        ...(target?.permissionName ? { permissionName: target.permissionName } : {}),
      };
    }
    if (!editingCard && cards.length >= MAX_DASHBOARD_CARDS) {
      setCardError(`Maximum ${MAX_DASHBOARD_CARDS} dashboard cards. Remove one first.`);
      return;
    }
    persistCards(
      upsertDashboardCard(cards, card),
      editingCard
        ? effectiveScope === "common" ? "Dashboard card updated — it shows on every centre computer." : "Dashboard card updated."
        : effectiveScope === "common" ? "Dashboard card added — it shows on every centre computer." : "Dashboard card added.",
    );
    setCardModal(false);
  };
  const deleteCard = async (card: DashboardCard) => {
    if (!await confirmPopup(`Remove dashboard card "${card.label}"?`)) return;
    persistCards(
      cards.filter((c) => c.id !== card.id),
      "Dashboard card removed.",
    );
  };
  const moveCard = (card: DashboardCard, direction: -1 | 1) => {
    persistCards(moveDashboardCard(cards, card.id, direction), "Card order saved.");
  };
  const resetCards = async () => {
    if (effectiveScope === "personal") {
      if (!await confirmPopup("Remove your personal cards and go back to the common dashboard cards?")) return;
      persistCards(undefined, "Back to common dashboard cards.");
      return;
    }
    if (!await confirmPopup("Reset common dashboard cards to the original five? Custom common cards will be removed (personal panels stay).")) return;
    persistCards(undefined, "Common dashboard cards reset to the original five.");
  };

  const openAddAnn = () => {
    setEditingAnn(null); setAnnTitle(""); setAnnSubtitle(""); setAnnContent("");
    setAnnExpires(""); setTargetAll(true); setSelectedStaff([]); setAnnError("");
    setAnnModal(true);
  };
  const openEditAnn = (ann: Announcement) => {
    setEditingAnn(ann); setAnnTitle(ann.title); setAnnSubtitle(ann.subtitle || "");
    setAnnContent(ann.content || ""); setAnnExpires(ann.expiresOn || "");
    setTargetAll(ann.targetAll);
    setSelectedStaff(ann.targetAll ? [] : ann.selectedStaff);
    setAnnError(""); setAnnModal(true);
  };
  const saveAnn = (e: React.FormEvent) => {
    e.preventDefault();
    if (!annTitle.trim()) { setAnnError("Give the announcement a title."); return; }
    if (!targetAll && selectedStaff.length === 0) {
      setAnnError("Select at least one staff member, or choose All Staff.");
      return;
    }
    const ann: Announcement = {
      id: editingAnn?.id ?? Date.now(),
      title: annTitle.trim(),
      subtitle: annSubtitle.trim() || undefined,
      content: annContent.trim() || undefined,
      date: editingAnn?.date || new Date().toLocaleDateString("en-IN"),
      unread: true,
      targetAll,
      selectedStaff: targetAll ? ["All Staff"] : selectedStaff,
      active: editingAnn?.active,
      expiresOn: annExpires || undefined,
    };
    void persist(
      { ...data, announcements: upsertAnnouncement(data.announcements, ann) },
      editingAnn
        ? "Announcement updated — staff see the new text in the bell."
        : "Announcement published — it now shows in the staff notification bell.",
    );
    setAnnModal(false);
  };
  const toggleAnnActive = (ann: Announcement) => {
    const next = { ...ann, active: ann.active === false ? undefined : false };
    void persist(
      { ...data, announcements: upsertAnnouncement(data.announcements, next) },
      ann.active === false ? "Announcement shown again in the bell." : "Announcement hidden from the bell.",
    );
  };
  const deleteAnn = async (ann: Announcement) => {
    if (!await confirmPopup(`Delete announcement "${ann.title}"?`, { danger: true })) return;
    void persist(
      { ...data, announcements: data.announcements.filter((a) => a.id !== ann.id) },
      "Announcement deleted.",
    );
  };

  const tabCls = (tab: string) =>
    `flex items-center gap-2 rounded-xl px-4 py-2.5 text-sm font-black transition-all ${
      activeTab === tab
        ? "bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-lg shadow-cyan-500/20"
        : "border border-slate-200 bg-white text-slate-600 shadow-sm hover:-translate-y-0.5 hover:border-cyan-200 hover:bg-cyan-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300 dark:hover:bg-slate-800"
    }`;

  return (
    <div className="staff-fill mx-auto w-full max-w-[1500px] space-y-5 bg-gradient-to-br from-slate-50 via-white to-cyan-50/40 p-4 dark:from-slate-950 dark:via-slate-900 dark:to-cyan-950/40 sm:p-5 lg:p-6">
      {/* Header */}
      <div className="animate-in fade-in slide-in-from-bottom-2 flex flex-col gap-4 rounded-3xl border border-slate-200/80 bg-white/90 p-5 shadow-[0_12px_35px_rgba(15,23,42,0.06)] backdrop-blur-xl dark:border-slate-700/60 dark:bg-slate-900/90 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex items-center gap-4">
          <div className="rounded-2xl bg-gradient-to-br from-rose-500 to-orange-500 p-3 text-white shadow-lg shadow-rose-500/25">
            <Megaphone size={24} />
          </div>
          <div>
            <h1 className="text-2xl font-black tracking-tight text-slate-900 dark:text-white sm:text-3xl">
              Quick Hub &amp; Announcements
            </h1>
            <p className="text-xs font-medium text-slate-500 dark:text-slate-400 sm:text-sm">
              Choose the dashboard top cards, publish staff announcements (dashboard bell) and keep quick links for the team.
            </p>
          </div>
        </div>
        <span className={`inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-1.5 text-[11px] font-black ${
          syncOk
            ? "bg-emerald-50 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300"
            : "bg-amber-50 text-amber-700 dark:bg-amber-950 dark:text-amber-300"
        }`}>
          {syncOk ? <CloudUpload size={13} /> : <MonitorSmartphone size={13} />}
          {syncOk === null ? "Loading…" : syncOk ? "Synced to all computers" : "This computer only"}
        </span>
      </div>

      {notice && (
        <div role="status" className="animate-in fade-in rounded-2xl border border-emerald-200 bg-emerald-50 px-4 py-3 text-sm font-semibold text-emerald-800 dark:border-emerald-800 dark:bg-emerald-950/60 dark:text-emerald-200">
          {notice}
        </div>
      )}

      {/* Tabs */}
      <div className="flex flex-wrap gap-3">
        <button onClick={() => setActiveTab("cards")} className={tabCls("cards")}>
          <LayoutGrid size={18} /> Dashboard Cards
          <span className="rounded-full bg-white/25 px-2 py-0.5 text-[11px]">{cards.length}</span>
        </button>
        <button onClick={() => setActiveTab("announcements")} className={tabCls("announcements")}>
          <Megaphone size={18} /> Announcements
          <span className="rounded-full bg-white/25 px-2 py-0.5 text-[11px]">{data.announcements.length}</span>
        </button>
        <button onClick={() => setActiveTab("links")} className={tabCls("links")}>
          <Link2 size={18} /> Quick Links
          <span className="rounded-full bg-white/25 px-2 py-0.5 text-[11px]">{data.quickLinks.length}</span>
        </button>
      </div>

      {activeTab === "cards" ? (
        <section className="animate-in fade-in slide-in-from-bottom-2 staff-fill-main flex flex-col gap-4">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <div>
              <h2 className="flex items-center gap-2 text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">
                <LayoutGrid size={19} className="text-violet-600" /> Dashboard top cards
              </h2>
              <p className="mt-0.5 max-w-2xl text-xs font-medium text-slate-500 dark:text-slate-400">
                These cards sit at the top of the dashboard. Add any tool or page from
                this site, or an outside https link (seasonal services) — outside links
                open in a new tab. Cards a role has no Feature Permission for stay hidden.
                {isAdmin
                  ? " Choose Common to change everyone's dashboard, or My panel to change only yours."
                  : " Your changes affect only your own panel — nobody else's dashboard changes."}
              </p>
            </div>
            {canEditCards && (
              <div className="flex shrink-0 flex-wrap gap-2">
                {cardsCustomized && (
                  <button onClick={resetCards} className="flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs font-black text-slate-600 shadow-sm transition-all hover:-translate-y-0.5 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                    <RotateCcw size={15} />
                    {effectiveScope === "personal" ? "Back to common cards" : "Reset to original five"}
                  </button>
                )}
                <button onClick={openAddCard} disabled={cards.length >= MAX_DASHBOARD_CARDS}
                  className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-xs font-black text-white shadow-lg shadow-violet-500/20 transition-all hover:-translate-y-0.5 disabled:cursor-not-allowed disabled:opacity-50">
                  <Plus size={16} /> Add Card
                </button>
              </div>
            )}
          </div>

          {/* Scope: admin chooses common vs own panel; staff personal-only */}
          {isAdmin ? (
            <div className="flex flex-wrap items-center gap-2" role="tablist" aria-label="Card scope">
              <button onClick={() => setCardScope("common")} aria-pressed={cardScope === "common"}
                className={`rounded-xl px-4 py-2.5 text-xs font-black transition ${
                  cardScope === "common"
                    ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-500/20"
                    : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                }`}>
                Common — everyone
              </button>
              <button onClick={() => setCardScope("personal")} aria-pressed={cardScope === "personal"}
                className={`rounded-xl px-4 py-2.5 text-xs font-black transition ${
                  cardScope === "personal"
                    ? "bg-gradient-to-r from-violet-600 to-fuchsia-600 text-white shadow-lg shadow-violet-500/20"
                    : "border border-slate-200 bg-white text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300"
                }`}>
                My panel only{username ? ` (${username})` : ""}
              </button>
              <span className="text-xs font-semibold text-slate-500 dark:text-slate-400">
                {cardScope === "common"
                  ? "Changes show on every staff dashboard (personal panels keep their own list)."
                  : "Changes show only on your dashboard."}
              </span>
            </div>
          ) : (
            <p className="flex items-center gap-2 rounded-2xl border border-violet-200 bg-violet-50 px-4 py-3 text-sm font-semibold text-violet-800 dark:border-violet-800 dark:bg-violet-950/60 dark:text-violet-200">
              <Lock size={16} className="shrink-0" />
              {hasPersonalCards
                ? "These are your personal cards — only your panel shows them."
                : "You are seeing the common cards. Your first change makes your own personal copy; everyone else keeps the common cards."}
            </p>
          )}
          {effectiveScope === "personal" && isAdmin && !hasPersonalCards && (
            <p className="text-xs font-semibold text-slate-500 dark:text-slate-400">
              No personal list yet — showing the common cards. Your first change creates your own panel copy.
            </p>
          )}
          {cards.length >= MAX_DASHBOARD_CARDS && canEditCards && (
            <p className="text-xs font-bold text-slate-500 dark:text-slate-400">
              Maximum {MAX_DASHBOARD_CARDS} cards reached — remove one to add another.
            </p>
          )}

          {/* Live preview, same order as the dashboard strip */}
          <div className="rounded-3xl border border-slate-200/80 bg-white/90 p-4 shadow-sm dark:border-slate-700/60 dark:bg-slate-900/90">
            <p className="mb-3 text-[10px] font-black uppercase tracking-wider text-slate-400">
              Preview — {effectiveScope === "personal" ? "my panel" : "common"} dashboard top strip{cardsCustomized ? "" : effectiveScope === "common" ? " (original five, not customized yet)" : " (common cards)"}
            </p>
            {cards.length === 0 ? (
              <p className="py-4 text-center text-sm font-semibold text-slate-500 dark:text-slate-400">
                No cards — the dashboard top strip is hidden for staff.
              </p>
            ) : (
              <div className="grid gap-2.5" style={{ gridTemplateColumns: "repeat(auto-fit, minmax(min(170px, 100%), 1fr))" }}>
                {cards.map((card) => {
                  const Icon = featureIcon(card.icon);
                  const external = isExternalCardHref(card.href);
                  return (
                    <a key={card.id} href={card.href}
                      {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                      className="flex items-center gap-2.5 rounded-2xl border border-violet-100 bg-gradient-to-br from-white to-violet-50/70 px-3.5 py-3 shadow-sm transition hover:-translate-y-0.5 dark:border-slate-700 dark:from-slate-900 dark:to-slate-800">
                      <span className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 text-white">
                        <Icon size={17} />
                      </span>
                      <span className="min-w-0">
                        <span className="block truncate text-[13px] font-black text-slate-800 dark:text-slate-100">{card.label}</span>
                        <span className="block truncate text-[11px] font-semibold text-slate-500 dark:text-slate-400">
                          {card.sub || (external ? "Opens new tab" : card.href)}
                        </span>
                      </span>
                      {external && <ExternalLink size={13} className="ml-auto shrink-0 text-slate-400" />}
                    </a>
                  );
                })}
              </div>
            )}
          </div>

          {/* Ordered editor list */}
          <div className="space-y-2">
            {cards.map((card, index) => {
              const Icon = featureIcon(card.icon);
              const external = isExternalCardHref(card.href);
              return (
                <article key={card.id}
                  draggable={canEditCards}
                  onDragStart={() => setDragCardId(card.id)}
                  onDragEnd={() => setDragCardId(null)}
                  onDragOver={(e) => { if (canEditCards && dragCardId) e.preventDefault(); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    if (canEditCards && dragCardId && dragCardId !== card.id) {
                      persistCards(reorderDashboardCard(cards, dragCardId, card.id), "Card order saved.");
                    }
                    setDragCardId(null);
                  }}
                  className={`flex items-center gap-3 rounded-2xl border bg-white/95 p-3 shadow-sm transition dark:bg-slate-900/95 ${
                    dragCardId === card.id
                      ? "border-violet-400 opacity-60"
                      : "border-slate-200/80 dark:border-slate-700/60"
                  }`}>
                  {canEditCards && (
                    <span className="shrink-0 cursor-grab text-slate-300 active:cursor-grabbing dark:text-slate-600" title="Drag to reorder">
                      <GripVertical size={18} />
                    </span>
                  )}
                  <span className="w-6 shrink-0 text-center text-xs font-black text-slate-400">{index + 1}</span>
                  <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-violet-50 text-violet-600 dark:bg-violet-950 dark:text-violet-300">
                    <Icon size={18} />
                  </span>
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-center gap-2">
                      <span className="font-black text-slate-800 dark:text-slate-100">{card.label}</span>
                      <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        external
                          ? "bg-sky-100 text-sky-700 dark:bg-sky-950 dark:text-sky-300"
                          : "bg-violet-100 text-violet-700 dark:bg-violet-950 dark:text-violet-300"
                      }`}>
                        {external ? "Outside link · new tab" : "This site"}
                      </span>
                      <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                        {external || !card.permissionName
                          ? "All staff"
                          : `Needs: ${card.permissionName}`}
                      </span>
                    </span>
                    <span className="block truncate text-xs font-medium text-slate-500 dark:text-slate-400">
                      {card.sub ? `${card.sub} · ` : ""}{card.href}
                    </span>
                  </span>
                  {canEditCards && (
                    <span className="flex shrink-0 items-center gap-1">
                      <button onClick={() => moveCard(card, -1)} disabled={index === 0}
                        title="Move earlier" aria-label={`Move ${card.label} earlier`}
                        className="rounded-xl p-2 text-slate-500 transition hover:bg-violet-50 hover:text-violet-700 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800">
                        <ArrowUp size={16} />
                      </button>
                      <button onClick={() => moveCard(card, 1)} disabled={index === cards.length - 1}
                        title="Move later" aria-label={`Move ${card.label} later`}
                        className="rounded-xl p-2 text-slate-500 transition hover:bg-violet-50 hover:text-violet-700 disabled:cursor-not-allowed disabled:opacity-30 dark:text-slate-400 dark:hover:bg-slate-800">
                        <ArrowDown size={16} />
                      </button>
                      <button onClick={() => openEditCard(card)} title="Edit / replace"
                        aria-label={`Edit ${card.label}`}
                        className="rounded-xl p-2 text-slate-500 transition hover:bg-cyan-50 hover:text-cyan-700 dark:text-slate-400 dark:hover:bg-slate-800">
                        <Pencil size={16} />
                      </button>
                      <button onClick={() => deleteCard(card)} title="Remove"
                        aria-label={`Remove ${card.label}`}
                        className="rounded-xl p-2 text-rose-500 transition hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950">
                        <Trash2 size={16} />
                      </button>
                    </span>
                  )}
                </article>
              );
            })}
          </div>
        </section>
      ) : activeTab === "announcements" ? (
        <section className="animate-in fade-in slide-in-from-bottom-2 staff-fill-main flex flex-col gap-4">
          <div className="flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
            <h2 className="flex items-center gap-2 text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">
              <Bell size={19} className="text-amber-500" /> Staff announcements
            </h2>
            <button onClick={openAddAnn} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-xs font-black text-white shadow-lg shadow-amber-500/20 transition-all hover:-translate-y-0.5">
              <Plus size={16} /> New Announcement
            </button>
          </div>

          {data.announcements.length === 0 ? (
            <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white/90 p-12 text-center shadow-sm dark:border-slate-700 dark:bg-slate-900/90">
              <Megaphone size={48} className="mx-auto mb-3 text-cyan-300" />
              <h3 className="text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">No announcements yet</h3>
              <p className="mx-auto mb-4 max-w-md text-sm text-slate-500 dark:text-slate-400">
                Add one here and it appears in the notification bell on the dashboard for the staff you choose.
              </p>
              <button onClick={openAddAnn} className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-xs font-black text-white shadow-lg transition-all hover:-translate-y-0.5">
                Create Announcement
              </button>
            </div>
          ) : (
            <div className="grid flex-1 gap-4 lg:grid-cols-2">
              {data.announcements.map((ann) => (
                <article key={ann.id} className={`rounded-3xl border bg-white/95 p-5 shadow-[0_10px_30px_rgba(15,23,42,0.05)] transition-all hover:-translate-y-0.5 hover:border-cyan-200 dark:bg-slate-900/95 dark:hover:border-cyan-800 ${
                  ann.active === false ? "border-slate-200 opacity-60 dark:border-slate-700" : "border-slate-200/80 dark:border-slate-700/60"
                }`}>
                  <div className="flex items-start gap-4">
                    <div className="h-fit rounded-2xl border border-amber-100 bg-amber-50 p-3 text-amber-600 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-400">
                      <Megaphone size={20} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <h3 className="text-base font-black text-slate-800 dark:text-slate-100">{ann.title}</h3>
                        <span className={`rounded-full px-2 py-0.5 text-[10px] font-black ${ann.targetAll ? "bg-emerald-100 text-emerald-700 dark:bg-emerald-950 dark:text-emerald-300" : "bg-purple-100 text-purple-700 dark:bg-purple-950 dark:text-purple-300"}`}>
                          {ann.targetAll ? "All Staff" : `${ann.selectedStaff.length} Staff`}
                        </span>
                        {ann.active === false && (
                          <span className="rounded-full bg-slate-200 px-2 py-0.5 text-[10px] font-black text-slate-600 dark:bg-slate-700 dark:text-slate-300">Hidden</span>
                        )}
                      </div>
                      {ann.subtitle && <p className="mt-0.5 text-xs font-semibold text-slate-500 dark:text-slate-400">{ann.subtitle}</p>}
                      {ann.content && <p className="mt-2 whitespace-pre-line text-sm leading-6 text-slate-600 dark:text-slate-300">{ann.content}</p>}
                      <p className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-xs text-slate-400">
                        <span>Published: {ann.date}</span>
                        {!ann.targetAll && <span className="font-semibold text-purple-600 dark:text-purple-400">{ann.selectedStaff.join(", ")}</span>}
                        {ann.expiresOn && (
                          <span className="inline-flex items-center gap-1"><CalendarClock size={12} /> Shows until {ann.expiresOn}</span>
                        )}
                      </p>
                    </div>
                    <div className="flex shrink-0 flex-col gap-1">
                      <button onClick={() => openEditAnn(ann)} title="Edit" className="rounded-xl p-2 text-slate-500 transition hover:bg-cyan-50 hover:text-cyan-700 dark:text-slate-400 dark:hover:bg-slate-800">
                        <Pencil size={17} />
                      </button>
                      <button onClick={() => toggleAnnActive(ann)} title={ann.active === false ? "Show in bell" : "Hide from bell"} className="rounded-xl p-2 text-slate-500 transition hover:bg-amber-50 hover:text-amber-700 dark:text-slate-400 dark:hover:bg-slate-800">
                        {ann.active === false ? <Eye size={17} /> : <EyeOff size={17} />}
                      </button>
                      <button onClick={() => deleteAnn(ann)} title="Delete" className="rounded-xl p-2 text-rose-500 transition hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950">
                        <Trash2 size={17} />
                      </button>
                    </div>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>
      ) : (
        <section className="animate-in fade-in slide-in-from-bottom-2 staff-fill-main flex flex-col gap-6">
          <div>
            <div className="mb-4 flex flex-col items-start justify-between gap-3 sm:flex-row sm:items-center">
              <h2 className="flex items-center gap-2 text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">
                <Rocket size={19} className="text-cyan-600" /> Team quick links
              </h2>
              <button onClick={openAddLink} className="flex items-center gap-2 rounded-xl bg-gradient-to-r from-slate-900 to-blue-950 px-4 py-2.5 text-xs font-black text-white shadow-lg transition-all hover:-translate-y-0.5 dark:from-cyan-600 dark:to-blue-600">
                <Plus size={16} /> Add Link
              </button>
            </div>
            {data.quickLinks.length === 0 ? (
              <div className="flex flex-1 flex-col items-center justify-center rounded-3xl border border-dashed border-slate-300 bg-white/90 p-10 text-center text-sm text-slate-500 shadow-sm dark:border-slate-700 dark:bg-slate-900/90 dark:text-slate-400">
                No quick links yet. Add a website the team opens often — it also appears on the Tools page.
              </div>
            ) : (
              <div className="grid flex-1 gap-4 sm:grid-cols-2 xl:grid-cols-3">
                {data.quickLinks.map((link) => {
                  const Icon = toolIcon(link.iconName);
                  const external = /^https?:\/\//i.test(link.url);
                  return (
                    <article key={link.id} className="group rounded-3xl border border-slate-200/80 bg-white/95 p-5 shadow-[0_10px_30px_rgba(15,23,42,0.05)] transition-all hover:-translate-y-0.5 hover:border-cyan-200 dark:border-slate-700/60 dark:bg-slate-900/95 dark:hover:border-cyan-800">
                      <div className="flex items-start gap-3">
                        <div className={`rounded-2xl p-3 text-white shadow-md ${link.bgColor}`}>
                          <Icon size={20} />
                        </div>
                        <div className="min-w-0 flex-1">
                          <h3 className="truncate font-black text-slate-800 dark:text-slate-100">{link.name}</h3>
                          <a href={link.url} {...(external ? { target: "_blank", rel: "noopener noreferrer" } : {})}
                             className="mt-0.5 flex items-center gap-1 truncate text-xs font-semibold text-cyan-700 hover:underline dark:text-cyan-300">
                            <span className="truncate">{link.url}</span>
                            <ExternalLink size={12} className="shrink-0" />
                          </a>
                        </div>
                        <div className="flex shrink-0 gap-1">
                          <button onClick={() => openEditLink(link)} title="Edit" className="rounded-xl p-2 text-slate-500 transition hover:bg-cyan-50 hover:text-cyan-700 dark:text-slate-400 dark:hover:bg-slate-800">
                            <Pencil size={16} />
                          </button>
                          <button onClick={() => deleteLink(link)} title="Delete" className="rounded-xl p-2 text-rose-500 transition hover:bg-rose-50 hover:text-rose-700 dark:hover:bg-rose-950">
                            <Trash2 size={16} />
                          </button>
                        </div>
                      </div>
                    </article>
                  );
                })}
              </div>
            )}
          </div>

          <div>
            <h2 className="mb-1 flex items-center gap-2 text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">
              <Shield size={19} className="text-violet-600" /> Site shortcuts
            </h2>
            <p className="mb-4 text-xs font-medium text-slate-500 dark:text-slate-400">
              Every part of this website you can open, straight from the site list — links always stay correct when pages move.
            </p>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
              {shortcuts.map((s) => {
                const Icon = featureIcon(s.icon);
                return (
                  <Link key={s.path} href={s.path}
                    className="flex items-center gap-3 rounded-2xl border border-slate-200/80 bg-white/95 p-4 shadow-sm transition-all hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md dark:border-slate-700/60 dark:bg-slate-900/95 dark:hover:border-violet-700">
                    <span className="rounded-xl bg-violet-50 p-2.5 text-violet-600 dark:bg-violet-950 dark:text-violet-300">
                      <Icon size={18} />
                    </span>
                    <span className="min-w-0">
                      <span className="block truncate text-sm font-black text-slate-800 dark:text-slate-100">{s.label}</span>
                      <span className="block truncate text-[11px] font-medium text-slate-400">{s.path}</span>
                    </span>
                  </Link>
                );
              })}
            </div>
          </div>
        </section>
      )}

      {/* Add / edit dashboard card modal */}
      {cardModal && canEditCards && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md">
          <div className="animate-in fade-in zoom-in-95 relative max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/80 bg-white/95 p-6 shadow-[0_30px_80px_rgba(15,23,42,0.2)] backdrop-blur-2xl dark:border-slate-700 dark:bg-slate-900/95">
            <button onClick={() => setCardModal(false)} className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><X size={20} /></button>
            <h3 className="mb-4 text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">
              {editingCard ? "Edit Dashboard Card" : "Add Dashboard Card"}
            </h3>
            <form onSubmit={saveCard} className="space-y-4">
              <div className="grid grid-cols-2 gap-2" role="tablist" aria-label="Card type">
                <button type="button" onClick={() => setCardMode("internal")}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-black transition ${
                    cardMode === "internal"
                      ? "border-violet-600 bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-200"
                      : "border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400"
                  }`}>
                  Tool / page on this site
                </button>
                <button type="button" onClick={() => setCardMode("external")}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-black transition ${
                    cardMode === "external"
                      ? "border-sky-600 bg-sky-50 text-sky-700 dark:bg-sky-950 dark:text-sky-200"
                      : "border-slate-200 text-slate-500 dark:border-slate-700 dark:text-slate-400"
                  }`}>
                  Outside link (https)
                </button>
              </div>

              {cardMode === "internal" ? (
                <>
                  <div>
                    <label className={labelCls}>Choose tool / page</label>
                    <div className="relative mb-2">
                      <Search size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-slate-400" />
                      <input value={cardSearch} onChange={(e) => setCardSearch(e.target.value)}
                        placeholder="Search tools and pages…" className={`${inputCls} pl-9`} />
                    </div>
                    <div className="max-h-52 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-1.5 dark:border-slate-700 dark:bg-slate-800/60">
                      {cardTargets
                        .filter((t) => {
                          const q = cardSearch.trim().toLowerCase();
                          return !q || `${t.label} ${t.href} ${t.group}`.toLowerCase().includes(q);
                        })
                        .map((target) => {
                          const Icon = featureIcon(target.icon);
                          const selected = !cardCustomPath && cardTargetHref === target.href;
                          return (
                            <button key={target.href} type="button" onClick={() => applyTarget(target.href)}
                              aria-pressed={selected}
                              className={`flex w-full items-center gap-2.5 rounded-lg px-2.5 py-2 text-left transition ${
                                selected
                                  ? "bg-violet-600 text-white shadow"
                                  : "hover:bg-white dark:hover:bg-slate-800"
                              }`}>
                              <Icon size={16} className="shrink-0" />
                              <span className="min-w-0 flex-1">
                                <span className={`block truncate text-[13px] font-bold ${selected ? "text-white" : "text-slate-700 dark:text-slate-200"}`}>{target.label}</span>
                                <span className={`block truncate text-[11px] ${selected ? "text-violet-100" : "text-slate-400"}`}>{target.group} · {target.href}</span>
                              </span>
                              {selected && <Check size={15} className="shrink-0" />}
                            </button>
                          );
                        })}
                    </div>
                    <p className="mt-1.5 text-[11px] font-medium text-slate-400">
                      Staff see this card only when Feature Permissions allow that tool/page.
                    </p>
                  </div>
                  <div>
                    <label className={labelCls}>Or type an internal path (optional)</label>
                    <input value={cardCustomPath}
                      onChange={(e) => { setCardCustomPath(e.target.value); if (e.target.value.trim()) setCardTargetHref(""); }}
                      placeholder="/dashboard/tools-hub" className={inputCls} />
                  </div>
                </>
              ) : (
                <div>
                  <label className={labelCls}>Website address (https)</label>
                  <input value={cardUrl} onChange={(e) => setCardUrl(e.target.value)}
                    placeholder="https://example.gov.in" className={inputCls} required />
                  <p className="mt-1.5 text-[11px] font-medium text-slate-400">
                    Opens in a new tab. Shown to every staff login — good for seasonal services.
                  </p>
                </div>
              )}

              <div className="grid gap-3 sm:grid-cols-2">
                <div>
                  <label className={labelCls}>Card name</label>
                  <input value={cardLabel} onChange={(e) => setCardLabel(e.target.value)}
                    placeholder="e.g. Scholarship Apply" className={inputCls} required />
                </div>
                <div>
                  <label className={labelCls}>Small line under name</label>
                  <input value={cardSub} onChange={(e) => setCardSub(e.target.value)}
                    placeholder="e.g. Last date soon" className={inputCls} />
                </div>
              </div>
              <div>
                <label className={labelCls}>Icon</label>
                <div className="mt-1 grid grid-cols-8 gap-1.5">
                  {CARD_ICON_KEYS.map((key) => {
                    const Icon = featureIcon(key);
                    return (
                      <button key={key} type="button" onClick={() => setCardIcon(key)}
                        aria-label={key} aria-pressed={cardIcon === key} title={key}
                        className={`flex items-center justify-center rounded-xl border p-2 transition ${
                          cardIcon === key
                            ? "border-violet-600 bg-violet-50 text-violet-700 dark:bg-violet-950 dark:text-violet-200"
                            : "border-slate-200 text-slate-500 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-400 dark:hover:bg-slate-800"
                        }`}>
                        <Icon size={17} />
                      </button>
                    );
                  })}
                </div>
              </div>
              {cardError && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300">{cardError}</p>}
              <div className="flex justify-end gap-3 pt-1">
                <button type="button" onClick={() => setCardModal(false)} className="rounded-xl px-4 py-2.5 text-xs font-black text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">Cancel</button>
                <button type="submit" className="rounded-xl bg-gradient-to-r from-violet-600 to-fuchsia-600 px-4 py-2.5 text-xs font-black text-white shadow-lg shadow-violet-500/20 transition-all hover:-translate-y-0.5">
                  {editingCard ? "Save Card" : "Add Card"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / edit link modal */}
      {toolModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md">
          <div className="animate-in fade-in zoom-in-95 relative max-h-[90vh] w-full max-w-md overflow-y-auto rounded-3xl border border-white/80 bg-white/95 p-6 shadow-[0_30px_80px_rgba(15,23,42,0.2)] backdrop-blur-2xl dark:border-slate-700 dark:bg-slate-900/95">
            <button onClick={() => setToolModal(false)} className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><X size={20} /></button>
            <h3 className="mb-4 text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">
              {editingLink ? "Edit Quick Link" : "Add Quick Link"}
            </h3>
            <form onSubmit={saveLink} className="space-y-4">
              <div>
                <label className={labelCls}>Link name</label>
                <input value={toolName} onChange={(e) => setToolName(e.target.value)} placeholder="e.g. ChatGPT" className={inputCls} required />
              </div>
              <div>
                <label className={labelCls}>Website address</label>
                <input value={toolUrl} onChange={(e) => setToolUrl(e.target.value)} placeholder="https://example.com" className={inputCls} required />
              </div>
              <div>
                <label className={labelCls}>Icon</label>
                <div className="mt-1 grid grid-cols-4 gap-2">
                  {ICONS.map((item) => {
                    const Icon = item.component;
                    return (
                      <button key={item.name} type="button" onClick={() => setToolIconName(item.name)}
                        className={`flex flex-col items-center justify-center rounded-xl border p-2 transition ${
                          toolIconName === item.name
                            ? "border-emerald-600 bg-emerald-50 text-emerald-600 dark:bg-emerald-950"
                            : "border-slate-200 text-slate-600 hover:bg-slate-50 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                        }`}>
                        <Icon size={20} />
                        <span className="mt-1 text-[10px]">{item.name}</span>
                      </button>
                    );
                  })}
                </div>
              </div>
              <div>
                <label className={labelCls}>Colour</label>
                <div className="mt-2 flex flex-wrap gap-2">
                  {COLORS.map((color) => (
                    <button key={color} type="button" onClick={() => setToolColor(color)} aria-label={color}
                      className={`h-8 w-8 rounded-full ${color} ${toolColor === color ? "ring-4 ring-emerald-500 ring-offset-2 dark:ring-offset-slate-900" : ""}`} />
                  ))}
                </div>
              </div>
              {toolError && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300">{toolError}</p>}
              <div className="flex justify-end gap-3 pt-2">
                <button type="button" onClick={() => setToolModal(false)} className="rounded-xl px-4 py-2.5 text-xs font-black text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">Cancel</button>
                <button type="submit" className="rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-4 py-2.5 text-xs font-black text-white shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5">
                  {editingLink ? "Save Changes" : "Add Link"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Add / edit announcement modal */}
      {annModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md">
          <div className="animate-in fade-in zoom-in-95 relative max-h-[90vh] w-full max-w-lg overflow-y-auto rounded-3xl border border-white/80 bg-white/95 p-6 shadow-[0_30px_80px_rgba(15,23,42,0.2)] backdrop-blur-2xl dark:border-slate-700 dark:bg-slate-900/95">
            <button onClick={() => setAnnModal(false)} className="absolute right-4 top-4 text-slate-400 hover:text-slate-600 dark:hover:text-slate-200"><X size={20} /></button>
            <h3 className="mb-1 text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">
              {editingAnn ? "Edit Announcement" : "New Announcement"}
            </h3>
            <p className="mb-4 flex items-center gap-1.5 text-xs font-medium text-slate-500 dark:text-slate-400">
              <Bell size={13} className="text-amber-500" /> This appears in the dashboard notification bell for the staff you choose.
            </p>
            <form onSubmit={saveAnn} className="space-y-4">
              <div>
                <label className={labelCls}>Title</label>
                <input value={annTitle} onChange={(e) => setAnnTitle(e.target.value)} placeholder="e.g. Staff meeting tomorrow" className={inputCls} required />
              </div>
              <div>
                <label className={labelCls}>Subtitle (optional)</label>
                <input value={annSubtitle} onChange={(e) => setAnnSubtitle(e.target.value)} placeholder="e.g. 9:30 AM, centre office" className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Details</label>
                <textarea value={annContent} onChange={(e) => setAnnContent(e.target.value)} placeholder="Write the message for staff…" rows={4} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Show until (optional)</label>
                <input type="date" value={annExpires} onChange={(e) => setAnnExpires(e.target.value)} className={inputCls} />
              </div>
              <div>
                <label className={labelCls}>Who should see it?</label>
                <button type="button" onClick={() => setTargetAll(!targetAll)}
                  className={`mb-2 flex w-full items-center justify-between rounded-xl border p-3 transition ${
                    targetAll ? "border-emerald-500 bg-emerald-50 dark:bg-emerald-950/60" : "border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
                  }`}>
                  <span className="flex items-center gap-3 text-sm font-bold text-slate-800 dark:text-slate-100">
                    <span className={`flex h-5 w-5 items-center justify-center rounded border ${targetAll ? "border-emerald-600 bg-emerald-600 text-white" : "border-slate-300 dark:border-slate-600"}`}>
                      {targetAll && <Check size={14} />}
                    </span>
                    <Users size={16} className="text-blue-500" /> All Staff
                  </span>
                  <span className="rounded bg-emerald-100 px-2 py-0.5 text-[10px] font-black text-emerald-800 dark:bg-emerald-900 dark:text-emerald-200">Everyone</span>
                </button>
                {!targetAll && (
                  <div className="max-h-44 space-y-1 overflow-y-auto rounded-xl border border-slate-200 bg-slate-50/70 p-2 dark:border-slate-700 dark:bg-slate-800/60">
                    {staffList.length === 0 ? (
                      <p className="px-2 py-2 text-xs font-semibold text-slate-500 dark:text-slate-400">
                        No staff list found on this computer — choose All Staff, or add staff in Staff Management first.
                      </p>
                    ) : staffList.map((staff) => {
                      const checked = selectedStaff.includes(staff);
                      return (
                        <button key={staff} type="button"
                          onClick={() => setSelectedStaff(checked ? selectedStaff.filter((s) => s !== staff) : [...selectedStaff, staff])}
                          className={`flex w-full items-center gap-3 rounded-lg p-2 text-left transition ${
                            checked ? "border border-amber-300 bg-amber-50 dark:bg-amber-950/60" : "hover:bg-white dark:hover:bg-slate-800"
                          }`}>
                          <span className={`flex h-4 w-4 items-center justify-center rounded border ${checked ? "border-amber-500 bg-amber-500 text-white" : "border-slate-300 bg-white dark:border-slate-600 dark:bg-slate-900"}`}>
                            {checked && <Check size={12} />}
                          </span>
                          <span className="text-sm font-semibold text-slate-700 dark:text-slate-200">{staff}</span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
              {annError && <p className="rounded-xl bg-rose-50 px-3 py-2 text-xs font-bold text-rose-700 dark:bg-rose-950 dark:text-rose-300">{annError}</p>}
              <div className="flex justify-end gap-3 border-t border-slate-100 pt-4 dark:border-slate-800">
                <button type="button" onClick={() => setAnnModal(false)} className="rounded-xl px-4 py-2.5 text-xs font-black text-slate-500 transition hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800">Cancel</button>
                <button type="submit" className="rounded-xl bg-gradient-to-r from-amber-500 to-orange-500 px-4 py-2.5 text-xs font-black text-white shadow-lg shadow-amber-500/20 transition-all hover:-translate-y-0.5">
                  {editingAnn ? "Save Changes" : "Publish to Bell"}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}
