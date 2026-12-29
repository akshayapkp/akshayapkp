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
  BadgeCheck,
  Banknote,
  Calculator,
  Camera,
  CircleUserRound,
  ImagePlus,
  ClipboardCheck,
  ContactRound,
  Crop,
  ExternalLink,
  FileSignature,
  FileText,
  FileType2,
  FileUser,
  Globe,
  GraduationCap,
  GripHorizontal,
  IdCard,
  Languages,
  LayoutGrid,
  PenLine,
  Ruler,
  Save,
  ScanText,
  Search,
  Settings,
  UserCheck,
  X,
} from "lucide-react";
import styles from "../dashboard-home.module.css";
import hub from "./tools-hub.module.css";
import {
  isRecentlyAdded,
  loadQuickTools,
  saveQuickToolsOrder,
  toolDescriptionFor,
  type QuickLinkItem,
} from "../lib/quickTools";

/* Distinct 3D icon per tool — same mapping the dashboard panel used. */
function toolIconFor(tool: QuickLinkItem) {
  const url = String(tool.url || "");
  const name = tool.name.toLowerCase();
  if (url === "/sslc-percentage" || name.includes("sslc")) return GraduationCap;
  if (url === "/photo-studio" || name.includes("photo")) return Camera;
  if (url === "/calculator" || name.includes("calculator")) return Calculator;
  if (url === "/cash-counter" || name.includes("cash")) return Banknote;
  if (url === "/passport-size" || name.includes("passport")) return IdCard;
  if (url === "/translator" || name.includes("translator")) return Languages;
  if (url === "/document-auto-crop" || name.includes("auto crop")) return Crop;
  if (url === "/pdf-signer" || name.includes("pdf signer")) return FileSignature;
  if (url === "/pdf-editor" || name.includes("pdf")) return FileType2;
  if (url === "/converter" || name.includes("converter")) return Ruler;
  if (url === "/image-to-text" || name.includes("image")) return ScanText;
  if (url === "/resume-builder" || name.includes("resume")) return FileUser;
  if (url === "/customer-forms-staff" || name.includes("customer forms")) return ContactRound;
  if (url === "/affidavit-writer" || url === "/application-writer" || name.includes("affidavit") || name.includes("writer")) return PenLine;
  if (url === "/aadhaar-enrollment") return BadgeCheck;
  if (url === "/aadhaar-name-check" || name.includes("name check")) return UserCheck;
  if (name.includes("aadhaar")) return BadgeCheck;
  if (url === "/status-center" || name === "status") return ClipboardCheck;
  if (url === "/dp-creator" || name.includes("dp creator")) return CircleUserRound;
  if (url === "/ai-poster" || name.includes("ai poster")) return ImagePlus;
  return Globe;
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
  const [quickLinks, setQuickLinks] = useState<QuickLinkItem[]>([]);
  const [searchQuery, setSearchQuery] = useState("");
  const [isCustomizing, setIsCustomizing] = useState(false);
  const draggedItemIndex = useRef<number | null>(null);
  const draggedOverItemIndex = useRef<number | null>(null);
  const searchRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    setQuickLinks(loadQuickTools());
  }, []);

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
    const indexed = quickLinks.map((tool, index) => ({ tool, index }));
    if (!query) return indexed;
    return indexed.filter(
      ({ tool }) =>
        tool.name.toLowerCase().includes(query) ||
        toolDescriptionFor(tool).toLowerCase().includes(query)
    );
  }, [quickLinks, searchQuery]);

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
    saveQuickToolsOrder(quickLinks);
    setIsCustomizing(false);
  };

  const startCustomizing = () => {
    // Rearranging works on the full list, so clear any search first.
    setSearchQuery("");
    setIsCustomizing(true);
  };

  return (
    <div className={`${styles.root} relative min-h-full overflow-x-hidden bg-transparent p-2 sm:p-3 lg:p-4 xl:p-5`}>
      <div className="flex flex-col gap-4">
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
              {quickLinks.length} tools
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
              <button
                type="button"
                onClick={handleSaveLayout}
                className={`${styles.actionButton} flex items-center gap-1.5 rounded-xl bg-emerald-600 px-3.5 py-2 text-xs font-bold text-white shadow-md transition hover:bg-emerald-700`}
              >
                <Save size={14} />
                Save Layout
              </button>
            )}
          </div>
        </div>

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

        {visibleTools.length === 0 ? (
          <div className={`${hub.empty} px-5 py-12 text-center`}>
            <p className="text-base font-bold">No tools match “{searchQuery.trim()}”</p>
            <p className="mt-1 text-sm">Try a shorter word — for example “photo”, “pdf” or “aadhaar”.</p>
            <button
              type="button"
              onClick={() => setSearchQuery("")}
              className="mt-4 rounded-xl bg-gradient-to-br from-violet-600 to-fuchsia-600 px-4 py-2 text-xs font-extrabold text-white shadow-sm transition hover:brightness-110"
            >
              Show all tools
            </button>
          </div>
        ) : (
          <div className={`${styles.toolGrid} grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4`}>
            {visibleTools.map(({ tool, index }) => {
              // Every internal tool is a standalone full-page route;
              // tiles simply follow their href.
              const showNewBadge = isRecentlyAdded(tool.addedOn);
              return (
                <div
                  key={`${tool.id}-${index}`}
                  draggable={isCustomizing}
                  onDragStart={() => (draggedItemIndex.current = index)}
                  onDragEnter={() => (draggedOverItemIndex.current = index)}
                  onDragEnd={handleDragSort}
                  onDragOver={(e) => e.preventDefault()}
                  className={`${styles.toolWrap} relative flex flex-col ${isCustomizing ? "cursor-grab active:cursor-grabbing" : ""}`}
                  style={{ "--delay": `${140 + index * 45}ms` } as React.CSSProperties}
                >
                  {showNewBadge && (
                    <span className="pointer-events-none absolute -right-1.5 -top-1.5 z-10 rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-900 shadow-[0_4px_12px_rgba(245,158,11,0.4)]">
                      New
                    </span>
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
                    aria-label={tool.name}
                    className={`${styles.toolCard} flex h-[10.25rem] flex-col justify-between p-4 bg-gradient-to-br ${
                      tool.bgColor || "from-indigo-500 to-violet-600"
                    } text-white ${
                      isCustomizing ? "ring-2 ring-blue-400 ring-offset-2 opacity-95" : ""
                    }`}
                    style={{ animationDelay: `${(index % 10) * 45}ms` }}
                  >
                    <div className="relative z-10 flex justify-between items-start">
                      <span className={styles.iconChip} aria-hidden="true" style={{ "--icon-delay": `${index * 0.37}s` } as React.CSSProperties}>
                        {React.createElement(toolIconFor(tool), { size: 24, strokeWidth: 2.2 })}
                      </span>
                      {isCustomizing ? (
                        <GripHorizontal size={20} className="text-white/80" />
                      ) : (
                        !tool.isInternal && <ExternalLink size={16} className="opacity-75" />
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
                  </a>
                </div>
              );
            })}
          </div>
        )}

        <p className="flex items-center gap-1.5 px-1 text-xs font-semibold text-slate-400 dark:text-slate-500">
          <FileText size={13} aria-hidden="true" />
          Tip: use Customize Layout to arrange these tools in your own order — your saved order is kept.
        </p>
      </div>
    </div>
  );
}
