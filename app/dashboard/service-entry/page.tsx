"use client";

import { showPopup } from "@/lib/components/AppPopup";
import React, { useState, useEffect, Suspense, useRef } from 'react';
import { createPortal } from 'react-dom';
import { useRouter, useSearchParams } from 'next/navigation';
import QuickReceiptScan from "./components/QuickReceiptScan";
import { useUserPreferences } from "@/app/components/useUserPreferences";
import PrefScopeToggle from "@/app/components/PrefScopeToggle";
import type { PrefScope } from "@/lib/user-preferences";
import { supabase } from '@/lib/supabase';
import { captureElementCanvas } from '@/lib/screen-fit';
import { allocateShares, applyWalletEffects, adjustCustomerTotals, billStateFromEntries, currentBillVersion, finalizeBillingStore, isRowTombstoned, makeBillingTombstone, mergeBillingArrays, paymentCapError, readBillingTombstones, recordBillingTombstones, round2, walletEffectsForBill } from '@/app/dashboard/lib/billingLedger';
import { allocateBillNumber, billCreatedMs } from '@/app/dashboard/lib/billNumber';
import { gateLocalStoreForEpoch } from '@/app/dashboard/lib/freshStart';
import { ensureManagedWallets, loadWalletOptions } from '@/app/dashboard/lib/wallets';
import { QRCodeSVG } from 'qrcode.react';
import { 
  User, Phone, Search, Plus, Trash2, 
  ReceiptText, CreditCard, Calculator, Printer, Share2, QrCode, Lock, ShieldCheck, X, Palette,
  ChevronDown, Check, Copy, Minus, Banknote, Wallet, MessageCircle, Sparkles
} from "lucide-react";

interface ServiceItem {
  id: string;
  name: string;
  srvChg: number;
  deptChg: number;
}

const DEFAULT_SERVICES: ServiceItem[] = [
  { id: '1', name: 'Aadhaar [Aadhaar Redacted]', srvChg: 125, deptChg: 0 },
  { id: '2', name: 'Aadhaar [Aadhaar Redacted]', srvChg: 50, deptChg: 0 },
  { id: '3', name: 'Aadhaar [Aadhaar Redacted]', srvChg: 75, deptChg: 0 },
  { id: '4', name: 'Aadhaar online Demographic Update', srvChg: 57.5, deptChg: 83.5 },
  { id: '5', name: 'Document Printout', srvChg: 30, deptChg: 0 },
  { id: '6', name: 'PVC Card Print', srvChg: 50, deptChg: 50 },
  { id: '7', name: 'eDistrict Income Certificate', srvChg: 20, deptChg: 15 },
];

interface BillItem {
  id: string;
  name: string;
  wallet: string;
  walletChg: number;
  srvChg: number;
  qty: number;
  status: string;
}

interface StaffUser {
  id: string;
  name: string;
  pin: string;
  role?: string;
}

const DEFAULT_STAFF_MEMBERS: StaffUser[] = [
  { id: '1', name: 'Admin User', pin: '1234', role: 'Admin' },
  { id: '2', name: 'FASNIL', pin: '1234', role: 'Accountant' },
  { id: '3', name: 'SUMAYYA', pin: '1234', role: 'Staff' },
  { id: '4', name: 'SHEEJA', pin: '1234', role: 'Staff' },
  { id: '5', name: 'SAHLA', pin: '1234', role: 'Staff' },
];

const CENTRAL_STORAGE_ROW_ID = 999999;
const CENTRAL_STORAGE_VERSION = 1;
const CENTRAL_STORAGE_KEY = "__smart_akshaya_shared_storage__";

const createUniqueBillId = (prefix: string): string => {
  const randomPart =
    typeof crypto !== "undefined" && typeof crypto.randomUUID === "function"
      ? crypto.randomUUID().replace(/-/g, "").slice(0, 12)
      : Math.random().toString(36).slice(2, 14);
  return `${prefix}-${Date.now()}-${randomPart}`;
};

const escapeHtml = (value: unknown): string =>
  String(value ?? '').replace(/[&<>"']/g, (c) =>
    ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[c] as string));

const SHARED_STORAGE_KEYS = [
  "managedServices",
  "managedWallets",
  "walletTransactions",
  "managedCustomers",
  "savedBillsList",
  "serviceEntries",
  "smart_akshaya_bills",
  "performanceRecords",
  "billedServicesData",
  "deletedBillIds",
  "billNumberRegistry",
  "billingTombstones",
  // Admin Fresh Start epoch marker: a newer central epoch makes the
  // merge discard this PC's pre-clear account rows (lib/freshStart).
  "freshStartEpoch",
] as const;

type SharedStorageKey = (typeof SHARED_STORAGE_KEYS)[number];
type SharedStorage = Partial<Record<SharedStorageKey, any[]>>;

const safeParseArray = (key: SharedStorageKey): any[] => {
  if (typeof window === "undefined") return [];

  try {
    const raw = localStorage.getItem(key);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const mergeSharedArrays = (
  remote: any[] = [],
  local: any[] = [],
  key: SharedStorageKey,
): any[] => {
  const storedUser =
    typeof window !== "undefined"
      ? (() => {
          try {
            return JSON.parse(localStorage.getItem("loggedInUser") || "{}");
          } catch {
            return {};
          }
        })()
      : {};
  const isAdmin = String(storedUser?.role || "").toLowerCase() === "admin";
  // Services are managed centrally: staff browsers do not overwrite an
  // existing central service definition with stale local data. Bill rows
  // additionally resolve by billVersion inside mergeBillingArrays, so a
  // newer edit/settle rewrite wins over a stale PC's copy either way.
  const localWins = key !== "managedServices" || isAdmin;
  return mergeBillingArrays(remote, local, key, { localWins });
};

const readLocalSharedStore = (): SharedStorage => {
  const result: SharedStorage = {};
  for (const key of SHARED_STORAGE_KEYS) {
    result[key] = safeParseArray(key);
  }
  return result;
};

const writeLocalSharedStore = (store: SharedStorage, forceEmpty = false) => {
  if (typeof window === "undefined") return;

  for (const key of SHARED_STORAGE_KEYS) {
    const value = store[key];
    if (Array.isArray(value)) {
      // Never replace a still-available local list with an empty snapshot
      // while the central store is being initialized. (This empty write
      // is what made the wallet select come up empty: "[]" was stored,
      // then treated as authoritative with no fallback.)
      // Reference lists (services/wallets/customers) must never be blanked
      // by an empty snapshot. Bill stores are union-merged first, so an
      // empty result there means every row was deleted/tombstoned/
      // superseded on purpose — writing it is what stops resurrection.
      // Exception: a newer Fresh Start epoch (forceEmpty) — empty IS
      // the truth then, reference money lists included, and it must
      // overwrite this PC's pre-clear rows.
      if (
        !forceEmpty &&
        value.length === 0 && safeParseArray(key).length > 0 &&
        (key === "managedServices" || key === "managedWallets" || key === "managedCustomers")
      ) continue;
      localStorage.setItem(key, JSON.stringify(value));
    }
  }
};

type CentralLoadResult = {
  ok: boolean;
  exists: boolean;
  store: SharedStorage | null;
};

const loadCentralSharedStore = async (): Promise<CentralLoadResult> => {
  try {
    // Supabase is only a shared-sync layer. The billing page must never fail
    // just because the central row is temporarily unavailable.
    const { data, error } = await supabase
      .from("feature_permissions")
      .select("id, permissions")
      .eq("id", CENTRAL_STORAGE_ROW_ID)
      .limit(1);

    if (error) {
      return { ok: false, exists: false, store: null };
    }

    const row = Array.isArray(data) && data.length > 0 ? data[0] : null;
    if (!row) {
      return { ok: true, exists: false, store: null };
    }

    const payload = row.permissions as any;
    if (!payload || typeof payload !== "object") {
      return { ok: true, exists: true, store: null };
    }

    // Accept the current storage key. If the row was created before the
    // shared-storage migration, keep its data only when it has the expected
    // shape; otherwise the current browser data can safely initialize it.
    if (payload.storageKey && payload.storageKey !== CENTRAL_STORAGE_KEY) {
      return { ok: true, exists: true, store: null };
    }

    const remoteStore = payload.data as SharedStorage | undefined;
    if (!remoteStore || typeof remoteStore !== "object") {
      return { ok: true, exists: true, store: null };
    }

    return { ok: true, exists: true, store: remoteStore };
  } catch {
    // Keep localStorage as the safe fallback.
    return { ok: false, exists: false, store: null };
  }
};

const saveCentralSharedStore = async (store: SharedStorage): Promise<boolean> => {
  try {
    const { error } = await supabase
      .from("feature_permissions")
      .update({
        permissions: {
          storageKey: CENTRAL_STORAGE_KEY,
          version: CENTRAL_STORAGE_VERSION,
          data: store,
        },
        updated_at: new Date().toISOString(),
      })
      .eq("id", CENTRAL_STORAGE_ROW_ID);

    if (!error) return true;

    // If the central row was removed, recreate it. This fallback is also
    // silent so a temporary RLS/network problem never becomes a Next.js
    // runtime overlay.
    const { error: insertError } = await supabase
      .from("feature_permissions")
      .insert({
        id: CENTRAL_STORAGE_ROW_ID,
        permissions: {
          storageKey: CENTRAL_STORAGE_KEY,
          version: CENTRAL_STORAGE_VERSION,
          data: store,
        },
        updated_at: new Date().toISOString(),
      });

    return !insertError;
  } catch {
    return false;
  }
};

const syncCentralStorage = async (): Promise<SharedStorage> => {
  const localStore = readLocalSharedStore();
  const remoteResult = await loadCentralSharedStore();

  // If the remote read itself failed, never overwrite the central database
  // with this browser's possibly stale local snapshot. Keep the local cache
  // working and wait for the next focus/online sync attempt.
  if (!remoteResult.ok) {
    return localStore;
  }

  const remoteStore = remoteResult.store;
  // Fresh Start gate: if Admin cleared accounts centrally since this PC
  // last synced, discard this PC's pre-clear account rows (and clear its
  // local-only expenses/salary/pending/attendance) instead of union-
  // merging them back. Post-clear rows on this PC survive.
  const gate = gateLocalStoreForEpoch(remoteStore, localStore);
  const gatedLocal = gate.local as SharedStorage;
  const merged: SharedStorage = {};

  for (const key of SHARED_STORAGE_KEYS) {
    merged[key] = mergeSharedArrays(
      Array.isArray(remoteStore?.[key]) ? remoteStore[key] : [],
      Array.isArray(gatedLocal[key]) ? gatedLocal[key] : [],
      key,
    );
  }

  // Deleted/superseded rows must never resurrect from a stale snapshot:
  // deletedBillIds + scoped tombstones + bill-version pruning. Unknown
  // central keys (e.g. customerApplications) pass through untouched.
  const finalized = finalizeBillingStore({
    ...(remoteStore || {}),
    ...merged,
  }) as SharedStorage;
  // gate.isNewer: a Fresh Start's empty arrays overwrite pre-clear local.
  writeLocalSharedStore(finalized, gate.isNewer);

  // Initialize/update the central row only after a successful read. This
  // prevents a temporary network/RLS problem from wiping another PC's data.
  await saveCentralSharedStore(finalized);

  return finalized;
};

const pushCurrentLocalStorageToCentral = async () => {
  // Never push a browser's stale snapshot directly over the central store.
  // First merge the current browser data with the latest central snapshot.
  const localStore = readLocalSharedStore();
  const remoteResult = await loadCentralSharedStore();

  if (!remoteResult.ok) {
    // Keep local changes. Do not overwrite central data while the latest
    // central snapshot cannot be read. A later focus/online event retries it.
    return;
  }

  const remoteStore = remoteResult.store;
  // Fresh Start gate (see syncCentralStorage): never push pre-clear
  // account rows back over a cleared central store.
  const gate = gateLocalStoreForEpoch(remoteStore, localStore);
  const gatedLocal = gate.local as SharedStorage;
  const merged: SharedStorage = {};

  for (const key of SHARED_STORAGE_KEYS) {
    merged[key] = mergeSharedArrays(
      Array.isArray(remoteStore?.[key]) ? remoteStore[key] : [],
      Array.isArray(gatedLocal[key]) ? gatedLocal[key] : [],
      key,
    );
  }

  const finalized = finalizeBillingStore({
    ...(remoteStore || {}),
    ...merged,
  }) as SharedStorage;
  writeLocalSharedStore(finalized, gate.isNewer);
  await saveCentralSharedStore(finalized);
};


// Staff may edit a billed entry only within 5 minutes of its creation;
// after that only Admin can modify it (same rule as Billed Services).
// Enforced here too so a direct ?edit= URL or a form left open past the
// window cannot bypass the Billed Services guard.
const EDIT_WINDOW_MS = 5 * 60 * 1000;
const parseEntryTimestamp = (value: unknown): number => {
  const raw = String(value ?? '').trim();
  if (!raw) return NaN;
  const m = raw.match(/^(\d{1,2})[\/-](\d{1,2})[\/-](\d{4})[,\s]+(\d{1,2}):(\d{2})(?::(\d{2}))?\s*(am|pm)?$/i);
  if (m) {
    let hour = Number(m[4]);
    const mer = (m[7] || '').toLowerCase();
    if (mer === 'pm' && hour < 12) hour += 12;
    if (mer === 'am' && hour === 12) hour = 0;
    return new Date(Number(m[3]), Number(m[2]) - 1, Number(m[1]), hour, Number(m[5]), Number(m[6] || 0)).getTime();
  }
  return new Date(raw).getTime();
};
const editWindowExpiredForCurrentUser = (createdAt: unknown, dateTime: unknown): boolean => {
  try {
    const user = JSON.parse(localStorage.getItem('loggedInUser') || '{}');
    const role = String(user?.role || '').trim().toLowerCase();
    const name = String(user?.username || '').trim().toLowerCase();
    if (role.includes('admin') || name === 'admin' || name === 'admin user') return false;
  } catch {}
  const created = parseEntryTimestamp(createdAt);
  const stamp = Number.isFinite(created) ? created : parseEntryTimestamp(dateTime);
  if (!Number.isFinite(stamp)) return true; // unknown age: staff cannot edit
  return Date.now() - stamp > EDIT_WINDOW_MS;
};

const SE_THEMES = [
  { id: 'royal', name: 'Royal Luxury', swatch: 'linear-gradient(135deg,#2a1454,#7c3aed 55%,#d9a441)' },
  { id: 'slate', name: 'Light Slate', swatch: 'linear-gradient(135deg,#0f2a52,#06b6d4)' },
  { id: 'green', name: 'Soft Green', swatch: 'linear-gradient(135deg,#065f46,#34d399)' },
  { id: 'blue', name: 'Soft Blue', swatch: 'linear-gradient(135deg,#1e40af,#38bdf8)' },
  { id: 'purple', name: 'Soft Purple', swatch: 'linear-gradient(135deg,#581c87,#c084fc)' },
  { id: 'amber', name: 'Soft Amber', swatch: 'linear-gradient(135deg,#92400e,#fbbf24)' },
  { id: 'rose', name: 'Soft Rose', swatch: 'linear-gradient(135deg,#9f1239,#fb7185)' },
] as const;

function ServiceEntryForm() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const resumeId = searchParams.get('resume') || searchParams.get('creditId');
  const editId = searchParams.get('edit');
  const editDataRef = useRef<any>(null);
  // Original bill identity captured when a draft/credit is opened, so a
  // credit settle keeps the original staff/date/bonus and a second PC
  // completing the same draft/credit first is detected before money moves.
  const resumeMetaRef = useRef<any>(null);

  // Theme State — per-login personal (staff own panel only; admin
  // common vs own-only), saved server-side via user-preferences.
  const prefs = useUserPreferences();
  const [currentTheme, setCurrentTheme] = useState<string>('royal');
  const [previewTheme, setPreviewTheme] = useState<string | null>(null);
  const [showThemePicker, setShowThemePicker] = useState(false);
  const [themeScope, setThemeScope] = useState<PrefScope>('own');
  const themeAppliedRef = useRef(false);
  useEffect(() => {
    if (!prefs.ready || themeAppliedRef.current) return;
    themeAppliedRef.current = true;
    const saved = prefs.get<{ theme?: string }>('serviceEntryTheme')?.theme;
    if (saved && SE_THEMES.some((t) => t.id === saved)) setCurrentTheme(saved);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [prefs.ready]);
  const chooseTheme = (theme: string) => {
    setCurrentTheme(theme);
    setPreviewTheme(null);
    setShowThemePicker(false);
    void prefs.save('serviceEntryTheme', { theme }, prefs.isAdmin ? themeScope : 'own');
  };
  const effectiveTheme = previewTheme || currentTheme;
  const [highlightedService, setHighlightedService] = useState(0);
  const [addPop, setAddPop] = useState(false);

  const [staffList, setStaffList] = useState<StaffUser[]>(DEFAULT_STAFF_MEMBERS);
  const [currentStaff, setCurrentStaff] = useState<string>('Admin User');
  const [currentUserRole, setCurrentUserRole] = useState<string>('admin');
  const [showStaffModal, setShowStaffModal] = useState<boolean>(false);
  const [selectedStaffId, setSelectedStaffId] = useState<string>('1');
  const [staffPin, setStaffPin] = useState<string>('');

  const [mobile, setMobile] = useState('');
  const [customerName, setCustomerName] = useState('');
  const [services, setServices] = useState<ServiceItem[]>([]);
  const [availableWallets, setAvailableWallets] = useState<any[]>([]);

  const [savedCustomersList, setSavedCustomersList] = useState<any[]>([]);
  const [showMobileDropdown, setShowMobileDropdown] = useState(false);
  const [showNameDropdown, setShowNameDropdown] = useState(false);

  const [searchService, setSearchService] = useState('');
  const [selectedService, setSelectedService] = useState<ServiceItem | null>(null);
  const [showDropdown, setShowDropdown] = useState(false);
  const [serviceDropdownPosition, setServiceDropdownPosition] = useState({ top: 0, left: 0, width: 0 });
  const [wallet, setWallet] = useState('Select Wallet');
  const [walletChg, setWalletChg] = useState<number>(0);
  const [srvChg, setSrvChg] = useState<number>(0);
  const [qty, setQty] = useState<number>(1);

  const [items, setItems] = useState<BillItem[]>([]);
  const [gpay, setGpay] = useState<number>(0);
  const [cash, setCash] = useState<number>(0);
  const [previousBalance, setPreviousBalance] = useState<number>(0);

  const [showCalculator, setShowCalculator] = useState(false);
  const [showQRModal, setShowQRModal] = useState(false);
  const [isModalGPayQr, setIsModalGPayQr] = useState(true);

  const [showPaymentQRModal, setShowPaymentQRModal] = useState(false);

  const [lastCompletedBill, setLastCompletedBill] = useState<any>(null);
  const [showSuccessToast, setShowSuccessToast] = useState(false);
  const [lastBillNumber, setLastBillNumber] = useState('');
  const [showShareToast, setShowShareToast] = useState(false);
  const [showCopyQrToast, setShowCopyQrToast] = useState(false);
  const [copiedKind, setCopiedKind] = useState<string>('');
  const [openWalletMenu, setOpenWalletMenu] = useState<string | null>(null);
  const upiQrSvgRef = useRef<HTMLDivElement>(null);

  const flashCopied = (kind: string) => {
    setCopiedKind(kind);
    setTimeout(() => setCopiedKind((k) => (k === kind ? '' : k)), 2600);
  };

  const serviceInputRef = useRef<HTMLInputElement>(null);
  const qrBoxRef = useRef<HTMLDivElement>(null);
  const paymentQrBoxRef = useRef<HTMLDivElement>(null);
  const [billCompleted, setBillCompleted] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = useRef(false);
  const [customerPaidInput, setCustomerPaidInput] = useState<string>('');
  const [centralStorageReady, setCentralStorageReady] = useState(false);

  const dropdownRef = useRef<HTMLDivElement>(null);
  const customerDropdownRef = useRef<HTMLDivElement>(null);

  const hasInProgressItems = items.some(item => item.status === 'In Progress');
  const hasCompletedItems = items.some(item => item.status === 'Completed');

  useEffect(() => {
    if (!showDropdown) return;

    const syncServiceDropdown = () => {
      const input = serviceInputRef.current;
      if (!input) return;
      const rect = input.getBoundingClientRect();
      setServiceDropdownPosition({ top: rect.bottom + 4, left: rect.left, width: rect.width });
    };

    syncServiceDropdown();
    window.addEventListener('resize', syncServiceDropdown);
    window.addEventListener('scroll', syncServiceDropdown, true);
    return () => {
      window.removeEventListener('resize', syncServiceDropdown);
      window.removeEventListener('scroll', syncServiceDropdown, true);
    };
  }, [showDropdown]);

  // Wallet list always appears: shared loader falls back to the centre
  // defaults when storage is empty/corrupt (see lib/wallets.ts).
  // `seed` is used only after central sync, so defaults are written to
  // storage (for wallet effects on save) without ever overwriting real
  // balances arriving from another computer.
  const loadWallets = (seed = false) => {
    if (seed) ensureManagedWallets();
    setAvailableWallets(loadWalletOptions({ excludeCash: true }));
  };

  const loadSavedCustomers = () => {
    try {
      const stored = localStorage.getItem('managedCustomers');
      if (stored) {
        setSavedCustomersList(JSON.parse(stored));
      }
    } catch (e) {
      console.error("Error loading saved customers", e);
    }
  };

  useEffect(() => {
    let cancelled = false;

    const initialiseSharedStorage = async () => {
      // Keep the UI responsive with the current browser cache first.
      loadWallets();
      loadSavedCustomers();

      let merged: SharedStorage;
      try {
        merged = await syncCentralStorage();
      } catch {
        merged = readLocalSharedStore();
      }
      if (cancelled) return;

      writeLocalSharedStore(merged);
      loadWallets(true);
      loadSavedCustomers();
      loadManagedServices();
      setCentralStorageReady(true);
    };

    void initialiseSharedStorage();

    const handleFocus = () => {
      void syncCentralStorage()
        .catch(() => readLocalSharedStore())
        .then(() => {
          if (!cancelled) {
            loadWallets(true);
            loadSavedCustomers();
            loadManagedServices();
          }
        });
    };

    window.addEventListener('focus', handleFocus);
    window.addEventListener('online', handleFocus);

    const handleClickOutside = (event: MouseEvent) => {
      if (!(event.target as HTMLElement).closest('[data-wallet-select]')) {
        setOpenWalletMenu(null);
      }
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setShowDropdown(false);
      }
      if (!(event.target as HTMLElement).closest('[data-customer-field]')) {
        setShowMobileDropdown(false);
        setShowNameDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      cancelled = true;
      document.removeEventListener('mousedown', handleClickOutside);
      window.removeEventListener('focus', handleFocus);
      window.removeEventListener('online', handleFocus);
    };
  }, []);

  useEffect(() => {
    if (typeof window !== 'undefined') {
      const storedUser = localStorage.getItem('loggedInUser');
      if (storedUser) {
        try {
          const parsedUser = JSON.parse(storedUser);
          if (parsedUser.username) setCurrentStaff(parsedUser.username);
          if (parsedUser.role) setCurrentUserRole(parsedUser.role.toLowerCase());
        } catch (e) {
          console.error("Error parsing loggedInUser", e);
        }
      }

      const savedStaff = localStorage.getItem('managedStaff');
      if (savedStaff) {
        try {
          setStaffList(JSON.parse(savedStaff));
        } catch (e) {
          setStaffList(DEFAULT_STAFF_MEMBERS);
        }
      }
    }
  }, []);

  const loadManagedServices = () => {
    // Same empty-list trap as wallets: central sync can store "[]" and the
    // service dropdown then showed "No match" for every search. Empty or
    // corrupt storage falls back to the default services.
    try {
      const parsed = JSON.parse(localStorage.getItem('managedServices') || '[]');
      const mapped = (Array.isArray(parsed) ? parsed : [])
        .filter((item: any) => item && typeof item.name === 'string' && item.name.trim())
        .map((item: any) => ({
          id: String(item.id ?? item.name),
          name: item.name,
          srvChg: Number(item.srvCharge ?? item.srvChg ?? 0),
          deptChg: Number(item.deptFee ?? item.deptChg ?? 0)
        }));
      setServices(mapped.length > 0 ? mapped : DEFAULT_SERVICES);
    } catch (e) {
      setServices(DEFAULT_SERVICES);
    }
  };


  // Restore an existing draft/credit or a recently billed service opened for editing.
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const restoreItems = (sourceItems: any[]) => sourceItems.map((item: any, index: number) => ({
      id: String(item.id || `RESUME-${Date.now()}-${index}`),
      name: String(item.name || item.serviceName || item.service || 'Service'),
      wallet: String(item.wallet || item.defaultWallet || 'Select Wallet'),
      walletChg: Number(item.walletChg ?? item.deptChg ?? item.deptFee ?? 0),
      srvChg: Number(item.srvChg ?? item.srvCharge ?? item.serviceCharge ?? 0),
      qty: Number(item.qty ?? item.quantity ?? 1) > 0
        ? Number(item.qty ?? item.quantity ?? 1)
        : 1,
      status: String(item.status || 'In Progress') === 'Completed'
        ? 'Completed'
        : 'In Progress',
    }));

    try {
      if (editId) {
        const rawEdit = localStorage.getItem('serviceEntryEditData');
        const storedEditData = rawEdit ? JSON.parse(rawEdit) : null;
        const editMatches = storedEditData &&
          String(storedEditData.id || storedEditData.billId || '') === String(editId);

        // The edit payload is a convenience cache only. The real source of
        // truth is serviceEntries, so an edit can never open as a blank form
        // just because the temporary localStorage payload is missing/stale.
        let editData = editMatches ? storedEditData : null;
        let sourceItems = editData && Array.isArray(editData.items) ? editData.items : [];

        // In edit mode, the hand-off payload is authoritative. Only fall back
        // to serviceEntries when that payload is unavailable.
        if (editId && sourceItems.length === 0) {
          try {
            const billedEntries = JSON.parse(localStorage.getItem('serviceEntries') || '[]');
            const matchingEntries = Array.isArray(billedEntries)
              ? billedEntries.filter((entry: any) =>
                  String(entry.billId || entry.billID || entry.invoiceId || '').trim() === String(editId).trim()
                )
              : [];

            const billEntries = Array.from(
              new Map(
                matchingEntries.map((entry: any, index: number) => [
                  String(entry.id || `${entry.serviceName || entry.service || 'Service'}-${index}`),
                  entry,
                ])
              ).values()
            );

            if (billEntries.length > 0) {
              const first = billEntries[0];
              const totalPaid = billEntries.reduce((sum: number, entry: any) =>
                sum + Number(entry.receivedAmount ?? entry.received ?? 0), 0);
              const cashPaid = billEntries.reduce((sum: number, entry: any) =>
                sum + Number(entry.cashReceived ?? 0), 0);
              const gpayPaid = billEntries.reduce((sum: number, entry: any) =>
                sum + Number(entry.gpayAmount ?? entry.gpay ?? 0), 0);
              const pending = billEntries.reduce((sum: number, entry: any) =>
                sum + Number(entry.pendingAmount ?? entry.balance ?? 0), 0);

              editData = {
                id: String(editId),
                billId: String(editId),
                customerName: first.customerName || first.name || 'Walk-in',
                mobile: first.customerPhone || first.phone || first.mobile || '',
                customerPhone: first.customerPhone || first.phone || first.mobile || '',
                gpay: gpayPaid,
                cash: cashPaid,
                totalPaid,
                previousBalance: 0,
                dateTime: first.dateTime || first.date || '',
                createdAt: first.createdAt || '',
                staffName: first.staffName || first.staff || '',
                status: first.status || 'completed',
              };

              // serviceEntries is written with unshift(), so reverse the bill
              // records here to restore the same service order the user entered.
              sourceItems = [...billEntries].reverse().map((entry: any) => ({
                id: entry.id,
                name: entry.serviceName || entry.service || 'Service',
                wallet: entry.wallet || entry.defaultWallet || 'Select Wallet',
                walletChg: entry.walletChg ?? entry.deptChg ?? entry.deptFee ?? 0,
                srvChg: entry.srvChg ?? entry.srvCharge ?? entry.serviceCharge ?? 0,
                qty: entry.quantity ?? entry.qty ?? 1,
                status: 'Completed',
              }));
            }
          } catch (error) {
            console.error('Failed to restore billed service records for edit:', error);
          }
        }

        if (!editData || sourceItems.length === 0) return;

        if (editWindowExpiredForCurrentUser(editData.createdAt, editData.dateTime)) {
          void showPopup('The 5-minute edit time limit has expired. Only Admin can edit this entry now.');
          localStorage.removeItem('serviceEntryEditData');
          router.push('/dashboard/billed-services');
          return;
        }

        editDataRef.current = { ...editData, billVersion: currentBillVersion(String(editId)) };
        setCustomerName(String(editData.customerName || editData.name || ''));
        setMobile(String(editData.mobile || editData.mobileNumber || editData.customerPhone || ''));
        setGpay(Number(editData.gpay ?? editData.gpayAmount ?? editData.gpayPaid ?? 0));
        setCash(Number(editData.cash ?? editData.cashReceived ?? editData.cashPaid ?? 0));
        setPreviousBalance(Number(editData.previousBalance ?? 0));

        // Older billed records did not store the original charge fields.
        // Recover them from the current managed-service definitions only when
        // they are missing, while preserving any exact values already stored.
        try {
          const managed = JSON.parse(localStorage.getItem('managedServices') || '[]');
          if (Array.isArray(managed)) {
            sourceItems = sourceItems.map((item: any) => {
              const found = managed.find((service: any) =>
                String(service?.name || '').trim().toLowerCase() ===
                String(item?.name || item?.serviceName || item?.service || '').trim().toLowerCase()
              );
              return {
                ...item,
                wallet: item.wallet || found?.defaultWallet,
                walletChg: item.walletChg ?? item.deptChg ?? item.deptFee ?? found?.deptFee ?? 0,
                srvChg: item.srvChg ?? item.srvCharge ?? item.serviceCharge ?? found?.srvCharge ?? 0,
              };
            });
          }
        } catch (error) {
          console.error('Failed to restore managed service charges for edit:', error);
        }

        setItems(restoreItems(sourceItems));
        setSearchService('');
        setSelectedService(null);
        setWallet('Select Wallet');
        setWalletChg(0);
        setSrvChg(0);
        setQty(1);
        setShowDropdown(false);
        setBillCompleted(false);
        setTimeout(() => serviceInputRef.current?.focus(), 150);
        return;
      }

      if (!resumeId) return;

      const savedBills = JSON.parse(localStorage.getItem('savedBillsList') || '[]');
      const savedBill = Array.isArray(savedBills)
        ? savedBills.find((bill: any) =>
            String(bill.id || bill.billId || '') === String(resumeId)
          )
        : null;

      const creditBills = JSON.parse(localStorage.getItem('smart_akshaya_bills') || '[]');
      const creditBill = !savedBill && Array.isArray(creditBills)
        ? creditBills.find((bill: any) =>
            String(bill.id || bill.billId || '') === String(resumeId)
          )
        : null;

      const bill = savedBill || creditBill;
      if (!bill) return;
      resumeMetaRef.current = {
        billId: String(bill.id || bill.billId || resumeId),
        kind: savedBill ? 'draft' : 'credit',
        billVersion: currentBillVersion(String(bill.id || bill.billId || resumeId)),
        staffName: String(bill.staffName || bill.staff || ''),
        date: String(bill.date || ''),
        dateTime: String(bill.dateTime || bill.date || ''),
        createdAt: String(bill.createdAt || ''),
      };

      setCustomerName(String(bill.customerName || bill.name || ''));
      setMobile(String(bill.mobile || bill.mobileNumber || bill.customerPhone || ''));
      const entryState = billStateFromEntries(String(bill.id || bill.billId || resumeId));
      setGpay(Number(bill.gpay ?? bill.gpayAmount ?? entryState?.gpay ?? 0));
      setCash(Number(bill.cash ?? bill.cashReceived ?? entryState?.cash ?? 0));
      setPreviousBalance(Number(bill.previousBalance ?? 0));
      setItems(restoreItems(Array.isArray(bill.items) ? bill.items : []));
      setSearchService('');
      setSelectedService(null);
      setWallet('Select Wallet');
      setWalletChg(0);
      setSrvChg(0);
      setQty(1);
      setShowDropdown(false);
      setTimeout(() => serviceInputRef.current?.focus(), 150);
    } catch (error) {
      console.error('Failed to restore service entry:', error);
    }
  }, [resumeId, editId, centralStorageReady]);

  const registerNewServicesIfNeeded = () => {
    try {
      const storedServices = localStorage.getItem('managedServices');
      let managedList = storedServices ? JSON.parse(storedServices) : [];
      const recentDefaults = JSON.parse(localStorage.getItem('recentServiceBillingDefaults') || '{}');

      let updated = false;
      items.forEach(item => {
        if (item.name) {
          recentDefaults[item.name.trim().toLowerCase()] = {
            wallet: item.wallet,
            walletChg: Number(item.walletChg) || 0,
            srvChg: Number(item.srvChg) || 0,
            updatedAt: new Date().toISOString(),
          };
        }
        if (!item.name) return;
        const exists = managedList.some((s: any) => s.name.toLowerCase() === item.name.toLowerCase());
        if (!exists) {
          managedList.push({
            id: "SRV-" + Date.now() + Math.random(),
            name: item.name,
            defaultWallet: item.wallet !== 'Select Wallet' ? item.wallet : 'BANK',
            deptFee: Number(item.walletChg) || 0,
            srvCharge: Number(item.srvChg) || 0,
            commission: 0,
            pinned: false,
            category: 'General',
            status: 'Active'
          });
          updated = true;
        }
      });

      localStorage.setItem('recentServiceBillingDefaults', JSON.stringify(recentDefaults));
      if (updated) {
        localStorage.setItem('managedServices', JSON.stringify(managedList));
        loadManagedServices();
        void pushCurrentLocalStorageToCentral();
      }
    } catch (e) {
      console.error("Error registering new services", e);
    }
  };

  const handleSelectService = (srv: ServiceItem) => {
    setSelectedService(srv);
    setSearchService(srv.name);

    let nextWallet = 'Select Wallet';
    let nextWalletChg = Number(srv.deptChg) || 0;
    let nextSrvChg = Number(srv.srvChg) || 0;

    try {
      const recentDefaults = JSON.parse(localStorage.getItem('recentServiceBillingDefaults') || '{}');
      const recent = recentDefaults[String(srv.name).trim().toLowerCase()];
      const storedServices = localStorage.getItem('managedServices');
      const parsed = storedServices ? JSON.parse(storedServices) : [];
      const found = parsed.find((s: any) => String(s.name || '').trim().toLowerCase() === String(srv.name).trim().toLowerCase());
      const saved = recent || found;

      if (saved) {
        nextWallet = String(saved.wallet || saved.defaultWallet || nextWallet);
        nextWalletChg = Number(saved.walletChg ?? saved.deptFee ?? saved.deptChg ?? nextWalletChg) || 0;
        nextSrvChg = Number(saved.srvChg ?? saved.srvCharge ?? saved.serviceCharge ?? nextSrvChg) || 0;
      }
    } catch (e) {
      console.error('Unable to restore service billing defaults', e);
    }

    setWallet(nextWallet);
    setWalletChg(nextWalletChg);
    setSrvChg(nextSrvChg);
    setShowDropdown(false);
  };

  const handleSelectCustomer = (cust: any) => {
    setCustomerName(cust.name || '');
    setMobile(cust.mobile || '');
    setShowMobileDropdown(false);
    setShowNameDropdown(false);
  };

  const handleAddItem = () => {
    if (!selectedService && !searchService.trim()) return;
    
    const newItem: BillItem = {
      id: Date.now().toString(),
      name: selectedService ? selectedService.name : searchService.trim(),
      wallet: wallet,
      walletChg: Number(walletChg) || 0,
      srvChg: Number(srvChg) || 0,
      qty: Number(qty) > 0 ? Number(qty) : 1,
      status: 'Completed'
    };

    setItems([...items, newItem]);
    setSearchService('');
    setSelectedService(null);
    setWallet('Select Wallet');
    setWalletChg(0);
    setSrvChg(0);
    setQty(1);
    setShowDropdown(false);
    setAddPop(true);
    setTimeout(() => setAddPop(false), 500);
    setTimeout(() => serviceInputRef.current?.focus(), 30);
  };

  const handleRemoveItem = (id: string) => {
    setItems(items.filter(item => item.id !== id));
  };

  const handleItemChange = (id: string, field: keyof BillItem, value: any) => {
    setItems(items.map(item => item.id === id ? { ...item, [field]: value } : item));
  };

  const totalWalletCharge = items.reduce((acc, item) => acc + (Number(item.walletChg) * Number(item.qty)), 0);
  const totalServiceCharge = items.reduce((acc, item) => acc + (Number(item.srvChg) * Number(item.qty)), 0);
  const billTotal = totalWalletCharge + totalServiceCharge;
  const totalAmount = billTotal + Number(previousBalance);
  
  const totalPaid = Number(gpay) + Number(cash);
  const balance = totalAmount - totalPaid;

  const handleSettleCash = () => {
    const remainingToPay = totalAmount - Number(gpay);
    setCash(remainingToPay > 0 ? remainingToPay : 0);
  };

  const handleClearForm = () => {
    setItems([]);
    setGpay(0);
    setCash(0);
    setMobile('');
    setCustomerName('');
    setPreviousBalance(0);
    setSearchService('');
    setSelectedService(null);
    setWallet('Select Wallet');
    setWalletChg(0);
    setSrvChg(0);
    setQty(1);
    setShowDropdown(false);
    if (resumeId) {
      router.push('/dashboard/service-entry');
    }
    setTimeout(() => {
      serviceInputRef.current?.focus();
    }, 100);
    setBillCompleted(false);
  };
  
  const handlePrint = () => {
    const targetBill = lastCompletedBill || {
      billId: "",
      customerName: customerName || "Walk-in",
      mobile: mobile || "-",
      items: items.length > 0 ? items : [{ name: "Current Session", walletChg, srvChg, qty, status: "Completed" }],
      totalAmount: totalAmount || billTotal,
      gpay,
      cash,
      totalPaid,
      balance,
      date: new Date().toLocaleString(),
    };

    const printedItems = Array.isArray(targetBill.items) ? targetBill.items : [];
    const printedDepartmentFee = printedItems.reduce(
      (sum: number, item: any) => sum + Number(item.walletChg ?? item.deptChg ?? 0) * Number(item.qty || 1),
      0
    );
    const printedServiceCharge = printedItems.reduce(
      (sum: number, item: any) => sum + Number(item.srvChg ?? item.srvCharge ?? 0) * Number(item.qty || 1),
      0
    );

    const printWindow = window.open("", "_blank", "width=800,height=900");
    if (!printWindow) return;

    const itemRows = targetBill.items
      .map(
        (item: any, index: number) => `
        <tr>
          <td>${index + 1}</td>
          <td>${escapeHtml(item.name)}</td>
          <td>₹${Number(item.walletChg || 0).toFixed(2)}</td>
          <td>₹${Number(item.srvChg || 0).toFixed(2)}</td>
          <td>${item.qty || 1}</td>
          <td>${escapeHtml(item.status ?? "Completed")}</td>
          <td style="text-align:right">
            ₹${((Number(item.walletChg || 0) + Number(item.srvChg || 0)) * Number(item.qty || 1)).toFixed(2)}
          </td>
        </tr>`
      )
      .join("");

    printWindow.document.write(`
      <!DOCTYPE html>
      <html>
      <head>
        <meta charset="UTF-8">
        <title>Bill — AKSHAYA POOKIPARAMB</title>
        <style>
          *{margin:0;padding:0;box-sizing:border-box;font-family:Arial,Helvetica,sans-serif;}
          body{padding:24px;font-size:12px;color:#1e293b;background:#f1f5f9;}
          .invoice{max-width:760px;margin:0 auto;background:#fff;border-radius:16px;overflow:hidden;box-shadow:0 10px 30px rgba(15,23,42,.12);}
          .head{background:linear-gradient(120deg,#4f46e5,#0284c7 60%,#059669);color:#fff;padding:18px 22px;display:flex;justify-content:space-between;align-items:center;}
          .centre{font-size:23px;font-weight:900;letter-spacing:.4px;}
          .sub{font-size:11px;opacity:.92;margin-top:3px;line-height:16px;}
          .badge{background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.45);border-radius:999px;padding:6px 16px;font-weight:900;letter-spacing:2px;font-size:13px;}
          .meta{display:flex;gap:12px;padding:14px 22px 4px;}
          .meta .box{flex:1;background:#f8fafc;border:1px solid #e2e8f0;border-radius:10px;padding:9px 12px;line-height:18px;}
          .meta b{color:#475569;font-size:10px;text-transform:uppercase;letter-spacing:.6px;}
          .section{padding:12px 22px 0;}
          .section h4{font-size:11px;text-transform:uppercase;letter-spacing:1px;color:#4f46e5;margin-bottom:6px;}
          table{width:100%;border-collapse:collapse;}
          th{background:#eef2ff;color:#3730a3;padding:7px 8px;border:1px solid #e0e7ff;font-size:11px;text-align:left;}
          td{border:1px solid #e2e8f0;padding:7px 8px;font-size:12px;}
          tr:nth-child(even) td{background:#f8fafc;}
          .num{text-align:right;font-variant-numeric:tabular-nums;}
          .totals{margin:14px 22px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 16px;}
          .row{display:flex;justify-content:space-between;padding:3px 0;font-size:12.5px;}
          .grand{border-top:2px dashed #cbd5e1;margin-top:7px;padding-top:9px;font-size:17px;font-weight:900;color:#1d4ed8;}
          .bal{font-weight:900;}
          .footer{padding:4px 22px 20px;text-align:center;color:#64748b;font-size:11px;line-height:17px;}
          .footer .thanks{font-size:15px;font-weight:900;color:#059669;}
          @media print{body{background:#fff;padding:0}.invoice{box-shadow:none;border-radius:0;max-width:none}}
        </style>
      </head>
      <body>
        <div class="invoice">
          <div class="head">
            <div>
              <div class="centre">AKSHAYA POOKIPARAMB</div>
              <div class="sub">Akshaya e Centre · MPM250<br>Ph: 9447906582 · WhatsApp: 9037296582 · akshayapkp@gmail.com</div>
            </div>
            <div class="badge">BILL</div>
          </div>
          <div class="meta">
            <div class="box"><b>Customer</b><br>${escapeHtml(targetBill.customerName || "Walk-in")}<br>${escapeHtml(targetBill.mobile || "-")}</div>
            <div class="box"><b>Bill No</b><br>${escapeHtml(targetBill.displayBillNumber || targetBill.billId || "Not saved")}</div>
            <div class="box"><b>Date</b><br>${escapeHtml(targetBill.date)}<br><b>Staff</b> ${escapeHtml(currentStaff)}</div>
          </div>
          <div class="section">
            <h4>Services</h4>
            <table>
              <thead><tr><th>Sl</th><th>Service</th><th class="num">Dept Fee</th><th class="num">Svc Charge</th><th>Qty</th><th>Status</th><th class="num">Total</th></tr></thead>
              <tbody>${itemRows}</tbody>
            </table>
          </div>
          <div class="totals">
            <div class="row"><span>Department Fee</span><span>₹${printedDepartmentFee.toFixed(2)}</span></div>
            <div class="row"><span>Service Charge</span><span>₹${printedServiceCharge.toFixed(2)}</span></div>
            <div class="row"><span>Paid — GPay / UPI</span><span>₹${Number(targetBill.gpay ?? gpay).toFixed(2)}</span></div>
            <div class="row"><span>Paid — Cash</span><span>₹${Number(targetBill.cash ?? cash).toFixed(2)}</span></div>
            <div class="row"><span>Total Paid</span><span>₹${Number(targetBill.totalPaid ?? totalPaid).toFixed(2)}</span></div>
            <div class="row bal"><span>Balance</span><span style="color:${Number(targetBill.balance ?? balance) > 0 ? "#e11d48" : "#059669"}">₹${Number(targetBill.balance ?? balance).toFixed(2)}</span></div>
            <div class="row grand"><span>Total Amount</span><span>₹${Number(targetBill.totalAmount ?? totalAmount).toFixed(2)}</span></div>
          </div>
          <div class="footer">
            <div class="thanks">Thank You! · നന്ദി!</div>
            AKSHAYA POOKIPARAMB — computer generated bill · ${new Date().toLocaleString('en-GB')}
          </div>
        </div>
      </body>
      </html>
    `);

    printWindow.document.close();
    printWindow.focus();
    setTimeout(() => {
      printWindow.print();
      printWindow.close();
    }, 300);
  };
  
  const handleShare = async () => {
    const targetBill = lastCompletedBill || {
      customerName: customerName || "Walk-in",
      mobile: mobile || "-",
      items: items.length > 0 ? items : [{ name: "Current Session", walletChg, srvChg, qty, status: "Completed" }],
      totalAmount: totalAmount || billTotal,
      gpay,
      cash,
      totalPaid,
      balance,
      date: new Date().toLocaleString(),
    };

    try {
      const container = document.createElement("div");
      container.style.width = "640px";
      container.style.background = "#ffffff";
      container.style.padding = "0";
      container.style.fontFamily = "Arial";
      container.style.color = "#000";

      const rows = targetBill.items
        .map(
          (item: any) => `
          <tr>
            <td style="border:1px solid #e2e8f0;padding:7px 9px;">${escapeHtml(item.name)}</td>
            <td style="border:1px solid #e2e8f0;padding:7px 9px;text-align:center;">${item.qty || 1}</td>
            <td style="border:1px solid #e2e8f0;padding:7px 9px;text-align:right;">₹${(Number(item.walletChg || 0) + Number(item.srvChg || 0)).toFixed(2)}</td>
            <td style="border:1px solid #e2e8f0;padding:7px 9px;text-align:right;">₹${(((Number(item.walletChg || 0) + Number(item.srvChg || 0)) * Number(item.qty || 1))).toFixed(2)}</td>
          </tr>`
        )
        .join("");

      container.innerHTML = `
        <div style="border-radius:18px;overflow:hidden;border:1px solid #e2e8f0;">
          <div style="background:linear-gradient(120deg,#4f46e5,#0284c7 60%,#059669);color:#fff;padding:20px 24px;text-align:center;">
            <div style="font-size:26px;font-weight:900;letter-spacing:.4px;">AKSHAYA POOKIPARAMB</div>
            <div style="font-size:12px;opacity:.92;margin-top:4px;">Akshaya e Centre · MPM250</div>
            <div style="font-size:12px;opacity:.92;">Ph: 9447906582 · WhatsApp: 9037296582</div>
            <div style="display:inline-block;margin-top:10px;background:rgba(255,255,255,.18);border:1px solid rgba(255,255,255,.45);border-radius:999px;padding:4px 18px;font-weight:900;letter-spacing:2px;font-size:12px;">BILL</div>
          </div>
          <div style="padding:16px 24px 4px;font-size:14px;line-height:22px;">
            <div><b>Customer:</b> ${escapeHtml(targetBill.customerName || "Walk-in")} &nbsp;·&nbsp; <b>Phone:</b> ${escapeHtml(targetBill.mobile || "-")}</div>
            <div>${targetBill.displayBillNumber ? `<b>Bill No:</b> ${escapeHtml(targetBill.displayBillNumber)} &nbsp;·&nbsp; ` : ""}<b>Date:</b> ${escapeHtml(targetBill.date)}</div>
          </div>
          <div style="padding:10px 24px 0;">
            <table style="width:100%;border-collapse:collapse;font-size:14px;">
              <tr style="background:#eef2ff;color:#3730a3;">
                <th style="border:1px solid #e0e7ff;padding:8px 9px;text-align:left;">Service</th>
                <th style="border:1px solid #e0e7ff;padding:8px 9px;">Qty</th>
                <th style="border:1px solid #e0e7ff;padding:8px 9px;text-align:right;">Rate</th>
                <th style="border:1px solid #e0e7ff;padding:8px 9px;text-align:right;">Total</th>
              </tr>
              ${rows}
            </table>
          </div>
          <div style="margin:16px 24px;background:#f8fafc;border:1px solid #e2e8f0;border-radius:12px;padding:12px 16px;font-size:14px;">
            <div style="display:flex;justify-content:space-between;padding:3px 0;"><span>Paid — GPay / UPI</span><span>₹${Number(targetBill.gpay).toFixed(2)}</span></div>
            <div style="display:flex;justify-content:space-between;padding:3px 0;"><span>Paid — Cash</span><span>₹${Number(targetBill.cash).toFixed(2)}</span></div>
            <div style="display:flex;justify-content:space-between;padding:3px 0;font-weight:900;"><span>Balance</span><span style="color:${Number(targetBill.balance) > 0 ? "#e11d48" : "#059669"}">₹${Number(targetBill.balance).toFixed(2)}</span></div>
            <div style="display:flex;justify-content:space-between;border-top:2px dashed #cbd5e1;margin-top:7px;padding-top:9px;font-size:19px;font-weight:900;color:#1d4ed8;"><span>Total Amount</span><span>₹${Number(targetBill.totalAmount).toFixed(2)}</span></div>
          </div>
          <div style="padding:0 24px 20px;text-align:center;color:#64748b;font-size:13px;">
            <div style="font-size:16px;font-weight:900;color:#059669;">Thank You! · നന്ദി!</div>
            AKSHAYA POOKIPARAMB
          </div>
        </div>
      `;

      document.body.appendChild(container);

      const canvas = await captureElementCanvas(container, {
        backgroundColor: "#ffffff",
        scale: 2,
      });

      document.body.removeChild(container);

      canvas.toBlob(async (blob) => {
        if (!blob) return;
        try {
          await navigator.clipboard.write([
            new ClipboardItem({ "image/png": blob }),
          ]);
          flashCopied('bill');
          setShowShareToast(true);
          setTimeout(() => setShowShareToast(false), 3000);
        } catch (err) {
          void showPopup("Clipboard copy failed.");
        }
      });
    } catch (err) {
      console.error(err);
      void showPopup("Unable to prepare invoice.");
    }
  };

  const saveCustomerToDirectory = () => {
    const name = customerName ? customerName.trim() : "";
    const mob = mobile ? mobile.trim() : "";

    if (name && mob && name.toLowerCase() !== "walk-in") {
      const storedCustomers = localStorage.getItem("managedCustomers");
      let managedList = [];

      try {
        managedList = storedCustomers ? JSON.parse(storedCustomers) : [];
      } catch {
        managedList = [];
      }

      const existingIndex = managedList.findIndex(
        (c: any) => c.mobile === mob && c.name.toLowerCase() === name.toLowerCase()
      );

      if (existingIndex !== -1) {
        managedList[existingIndex].totalPaid = (Number(managedList[existingIndex].totalPaid) || 0) + totalPaid;
        managedList[existingIndex].gpayPaid = (Number(managedList[existingIndex].gpayPaid) || 0) + Number(gpay);
        managedList[existingIndex].cashPaid = (Number(managedList[existingIndex].cashPaid) || 0) + Number(cash);
        // Store the customer's latest outstanding balance instead of
        // accumulating the same balance again.
        managedList[existingIndex].balance = Number(balance) || 0;
      } else {
        managedList.push({
          id: "CUST-" + Date.now(),
          name,
          mobile: mob,
          email: "Not provided",
          address: "Not provided",
          remarks: "Added via Service Entry",
          totalPaid,
          gpayPaid: Number(gpay),
          cashPaid: Number(cash),
          balance,
        });
      }

      localStorage.setItem("managedCustomers", JSON.stringify(managedList));
      loadSavedCustomers();
    }
  };

  const handleSaveBill = async () => {
    if (submittingRef.current) return;
    if (hasCompletedItems) {
      void showPopup("⚠️ 'Completed' സ്റ്റാറ്റസ് ഉള്ള ബില്ലുകൾ സേവ് ചെയ്യാൻ കഴിയില്ല. 'Complete Bill' ചെയ്യുക!");
      return;
    }

    if (!customerName && !mobile && items.length === 0) {
      void showPopup("Please enter customer details or add items before saving!");
      return;
    }

    submittingRef.current = true; setIsSubmitting(true);
    try {
    // A draft completed/deleted on another computer must not be re-saved
    // from this stale form (its tombstone arrives via sync).
    if (resumeId && resumeMetaRef.current?.kind !== 'credit') {
      await syncCentralStorage().catch(() => null);
      if (isRowTombstoned(
        { id: resumeId, billVersion: Number(resumeMetaRef.current?.billVersion ?? 0) },
        'savedBillsList', readBillingTombstones())) {
        void showPopup("⚠️ This saved bill was already completed or deleted on another computer. It cannot be saved again — open Saved Bills to check.");
        return;
      }
    }
    registerNewServicesIfNeeded();

    // Save is only a draft. Do not create a billed-service transaction yet.
    const billId = resumeId || createUniqueBillId("SB");
    const billTimestamp = new Date().toLocaleString();
    const savedBillsList = JSON.parse(localStorage.getItem('savedBillsList') || '[]');

    const displayBillNumber = allocateBillNumber(billId, billCreatedMs({ billId }) || Date.now());
    const savedBill = {
      id: billId,
      billId,
      displayBillNumber,
      customerName: customerName || 'Walk-in',
      mobile,
      items: items.map(item => ({ ...item })),
      totalAmount,
      totalPaid,
      balance,
      gpay: Number(gpay),
      cash: Number(cash),
      previousBalance: Number(previousBalance),
      date: billTimestamp,
      dateTime: billTimestamp,
      staffName: currentStaff,
      status: 'draft',
      billVersion: currentBillVersion(billId) + 1,
      billUpdatedAt: Date.now(),
    };

    const withoutCurrent = Array.isArray(savedBillsList)
      ? savedBillsList.filter(
          (bill: any) => String(bill.id || bill.billId || '') !== String(billId)
        )
      : [];

    setLastBillNumber(displayBillNumber);
    withoutCurrent.unshift(savedBill);
    localStorage.setItem('savedBillsList', JSON.stringify(withoutCurrent));
    await pushCurrentLocalStorageToCentral();

    // Use the same green success notification style as Complete Bill.
    setShowSuccessToast(true);
    setTimeout(() => setShowSuccessToast(false), 3000);

    // Always return to a fresh Service Entry form after saving.
    setItems([]);
    setGpay(0);
    setCash(0);
    setMobile('');
    setCustomerName('');
    setPreviousBalance(0);
    setSearchService('');
    setSelectedService(null);
    setWallet('Select Wallet');
    setWalletChg(0);
    setSrvChg(0);
    setQty(1);
    setShowDropdown(false);
    setBillCompleted(false);

    router.push('/dashboard/service-entry');
    setTimeout(() => serviceInputRef.current?.focus(), 150);
    } finally { submittingRef.current = false; setIsSubmitting(false); }
  };


  const handleCompleteBill = async () => {
    if (submittingRef.current) return; // double-click / F9 repeat guard
    if (editId && editWindowExpiredForCurrentUser(editDataRef.current?.createdAt, editDataRef.current?.dateTime)) {
      void showPopup('The 5-minute edit time limit has expired. Only Admin can edit this entry now.');
      return;
    }
    if (items.length === 0) { void showPopup("⚠️ Add at least one service before completing the bill."); return; }
    const invalidItem = items.find((item) =>
      !item.name?.trim() || !(Number(item.qty) > 0) ||
      Number(item.walletChg) < 0 || Number(item.srvChg) < 0 ||
      !Number.isFinite(Number(item.walletChg)) || !Number.isFinite(Number(item.srvChg)) ||
      (Number(item.walletChg) > 0 && (!item.wallet || item.wallet === 'Select Wallet')));
    if (invalidItem) { void showPopup("⚠️ Check service rows: quantity/amounts must be valid and a wallet is required when dept fee is above ₹0."); return; }
    if (Number(cash) < 0 || Number(gpay) < 0 || Number(previousBalance) < 0) { void showPopup("⚠️ Cash/GPay/previous balance cannot be negative."); return; }
    const capError = paymentCapError(Number(cash), Number(gpay), totalAmount);
    if (capError) { void showPopup(capError); return; }
    if (hasInProgressItems) {
      void showPopup("⚠️ 'In Progress' സ്റ്റാറ്റസ് ഉള്ളതിനാൽ കംപ്ലീറ്റ് ചെയ്യാനാകില്ല. സേവ് (Save) ചെയ്യുക!");
      return;
    }

    const isCredit = balance > 0;
    if (isCredit && (!customerName.trim() || !mobile.trim())) {
      void showPopup("⚠️ പേരും മൊബൈൽ നമ്പറും നിർബന്ധമായും നൽകണം!");
      return;
    }

    submittingRef.current = true; setIsSubmitting(true);
    try {
    const billId = editId || resumeId || createUniqueBillId("BILL");
    // Two-PC guard: pull the latest shared store BEFORE money moves. If
    // another computer already completed this draft / settled this credit
    // / edited this bill, its tombstone + higher billVersion arrive here
    // and we stop instead of moving the money a second time. (If that PC
    // has not synced yet this cannot see it — the version/tombstone merge
    // still keeps the records single when both sides later sync.)
    if (editId || resumeId) {
      await syncCentralStorage().catch(() => null);
      const tombstones = readBillingTombstones();
      const capturedVersion = Number(
        (editId ? editDataRef.current?.billVersion : resumeMetaRef.current?.billVersion) ?? 0,
      );
      const latestVersion = currentBillVersion(billId);
      const draftGone = !!resumeId && !editId &&
        resumeMetaRef.current?.kind === 'draft' &&
        isRowTombstoned(
          { id: resumeId, billVersion: capturedVersion }, 'savedBillsList', tombstones);
      const creditGone = !!resumeId && !editId &&
        resumeMetaRef.current?.kind === 'credit' &&
        isRowTombstoned({ id: resumeId, billId: resumeId }, 'smart_akshaya_bills', tombstones) &&
        latestVersion > capturedVersion;
      if (draftGone || creditGone || latestVersion > capturedVersion) {
        void showPopup("⚠️ This bill was already completed/updated on another computer. No amount was moved here — reopen it from Billed Services / Credit Details to see the latest state.");
        return;
      }
    }
    registerNewServicesIfNeeded();
    const displayBillNumber = allocateBillNumber(billId, billCreatedMs({ billId }) || Date.now());
    // Edit and credit-settle resume start from an already-counted bill:
    // reverse its old wallet/customer effects, then apply the new state,
    // so only the difference moves money (no double-count on settle).
    const isCreditResume = !editId && !!resumeId && (() => {
      try { return JSON.parse(localStorage.getItem("smart_akshaya_bills") || "[]")
        .some((b: any) => String(b.id || b.billId || "") === String(resumeId)); } catch { return false; }
    })();
    const oldState = (editId || isCreditResume) ? billStateFromEntries(billId) : null;
    const existingCreditRow = (() => {
      try {
        return (JSON.parse(localStorage.getItem("smart_akshaya_bills") || "[]") as any[])
          .find((b: any) => String(b.id || b.billId || "") === String(billId)) || null;
      } catch { return null; }
    })();
    // Attribution: an edit or credit settle keeps the ORIGINAL staff,
    // bill date and bonus. The staff settling a credit only records the
    // payment (settledBy + wallet transaction staff), never takes over
    // the bill. A fresh/draft completion belongs to the completer.
    const existingEditDataEarly = editDataRef.current;
    const billStaff = editId
      ? String(existingEditDataEarly?.staffName || oldState?.staffName || currentStaff)
      : isCreditResume
        ? String(existingCreditRow?.staffName || oldState?.staffName || resumeMetaRef.current?.staffName || currentStaff)
        : currentStaff;
    const settledBy = isCreditResume ? currentStaff : undefined;
    const settledAt = isCreditResume ? new Date().toISOString() : undefined;
    const newBillVersion = currentBillVersion(billId) + 1;
    const billUpdatedAt = Date.now();
    const walletNames = ensureManagedWallets().map((w) => w.name);
    const hasWallet = (needles: string[]) => walletNames.some((n: string) => needles.some((k) => n.toLowerCase().includes(k)));
    if (Number(cash) > 0 && !hasWallet(['cash'])) { void showPopup("⚠️ No Cash wallet found. Check Wallet Management before completing this bill."); return; }
    if (Number(gpay) > 0 && !hasWallet(['bank', 'upi', 'gpay'])) { void showPopup("⚠️ No BANK/UPI wallet found for Google Pay. Check Wallet Management before completing this bill."); return; }
    const missingItemWallet = items.find((item) => Number(item.walletChg) > 0 && !walletNames.some((n: string) => n.trim().toLowerCase() === String(item.wallet).trim().toLowerCase()));
    if (missingItemWallet) { void showPopup(`⚠️ Wallet not found: ${missingItemWallet.wallet}. Check Wallet Management before completing this bill.`); return; }
    if (oldState) {
      applyWalletEffects(walletEffectsForBill(oldState.items, oldState.cash, oldState.gpay, walletNames, -1), billId, currentStaff, editId ? "Bill edited — reversal" : "Credit settle — reversal");
    }
    const missingWallets = applyWalletEffects(walletEffectsForBill(items, Number(cash), Number(gpay), walletNames, 1), billId, currentStaff, editId ? "Bill edited" : "Service bill");
    loadWallets();
    if (missingWallets.length) void showPopup(`⚠️ Wallet not found, amount not moved: ${[...new Set(missingWallets)].join(", ")}. Check Wallet Management.`);
    if (oldState) {
      adjustCustomerTotals(customerName || oldState.customerName, mobile || oldState.mobile, {
        paid: round2(totalPaid - oldState.paid), cash: round2(Number(cash) - oldState.cash),
        gpay: round2(Number(gpay) - oldState.gpay), pending: round2(Math.max(balance, 0) - oldState.pending),
      });
      loadSavedCustomers();
    } else if (!editId) {
      saveCustomerToDirectory();
    }
    const existingEditData = editDataRef.current;
    const originalDate = editId
      ? String(existingEditData?.dateTime || '')
      : isCreditResume
        ? String(existingCreditRow?.date || resumeMetaRef.current?.date || '')
        : '';
    const originalTimestamp = editId
      ? String(existingEditData?.dateTime || '')
      : isCreditResume
        ? String(existingCreditRow?.dateTime || oldState?.dateTime || resumeMetaRef.current?.dateTime || '')
        : '';
    const originalCreatedAt = editId
      ? String(existingEditData?.createdAt || '')
      : isCreditResume
        ? String(oldState?.createdAt || existingCreditRow?.createdAt || resumeMetaRef.current?.createdAt || '')
        : '';
    const billDate = originalDate || new Date().toLocaleDateString('en-GB');
    const billTimestamp = originalTimestamp || new Date().toLocaleString('en-GB');
    const billCreatedAt = originalCreatedAt || new Date().toISOString();

    // Create the real billed-service records only now.
    const serviceEntries = JSON.parse(localStorage.getItem('serviceEntries') || '[]');
    const entriesWithoutThisBill = Array.isArray(serviceEntries)
      ? serviceEntries.filter(
          (entry: any) => String(entry.billId || '') !== String(billId)
        )
      : [];

    const itemTotals = items.map((item) =>
      (Number(item.walletChg || 0) + Number(item.srvChg || 0)) * (Number(item.qty) || 1));
    // Exact-paise allocation: shares sum precisely to the bill-level
    // cash/gpay/pending applied to these items (previous balance excluded).
    const cashShares = allocateShares(Number(cash), itemTotals);
    const gpayShares = allocateShares(Number(gpay), itemTotals);
    const pendingShares = allocateShares(Math.max(balance, 0), itemTotals);
    items.forEach((item, itemIndex) => {
      const itemQty = Number(item.qty) || 1;
      const itemTotal = itemTotals[itemIndex];
      const paidShare = round2(cashShares[itemIndex] + gpayShares[itemIndex]);
      const pendingShare = pendingShares[itemIndex];

      entriesWithoutThisBill.unshift({
        id: "SE-" + Date.now() + "-" + Math.random().toString(36).slice(2, 8),
        billId,
        displayBillNumber,
        createdAt: billCreatedAt,
        dateTime: billTimestamp,
        customerName: customerName || 'Walk-in',
        customerPhone: mobile || '',
        serviceName: item.name,
        quantity: itemQty,
        wallet: item.wallet,
        walletChg: Number(item.walletChg) || 0,
        srvChg: Number(item.srvChg) || 0,
        totalAmount: Number(itemTotal.toFixed(2)),
        receivedAmount: paidShare,
        cashReceived: cashShares[itemIndex],
        gpayAmount: gpayShares[itemIndex],
        pendingAmount: Number(pendingShare.toFixed(2)),
        staffName: billStaff,
        status: isCredit ? 'credit' : 'completed',
        billVersion: newBillVersion,
        billUpdatedAt,
        ...(settledBy ? { settledBy, settledAt } : {}),
      });
    });

    localStorage.setItem('serviceEntries', JSON.stringify(entriesWithoutThisBill));

    // Keep the credit ledger aligned with the latest bill state. Editing a
    // credit bill into a fully-paid bill must remove its stale credit entry.
    const creditBillsRaw = JSON.parse(localStorage.getItem("smart_akshaya_bills") || "[]");
    const creditWithoutThisBill = Array.isArray(creditBillsRaw)
      ? creditBillsRaw.filter(
          (bill: any) => String(bill.id || bill.billId || bill.billNumber || '') !== String(billId)
        )
      : [];

    if (balance > 0) {
      creditWithoutThisBill.unshift({
        id: billId,
        billId,
        billNumber: billId,
        displayBillNumber,
        customerName: customerName || 'Walk-in',
        mobileNumber: mobile,
        date: billDate,
        dateTime: billTimestamp,
        staffName: billStaff,
        status: "Credit",
        billVersion: newBillVersion,
        billUpdatedAt,
        ...(settledBy ? { settledBy, settledAt } : {}),
        totalAmount,
        paidAmount: totalPaid,
        cash: Number(cash),
        gpay: Number(gpay),
        previousBalance: Number(previousBalance),
        owedAmount: balance,
        items: [...items],
      });
    }

    localStorage.setItem(
      "smart_akshaya_bills",
      JSON.stringify(creditWithoutThisBill)
    );

    const existingRecordsRaw = JSON.parse(
      localStorage.getItem("performanceRecords") || "[]"
    );
    const existingRecords = Array.isArray(existingRecordsRaw)
      ? existingRecordsRaw.filter((record: any) => String(record?.billId || '') !== String(billId))
      : [];

    const departmentFee = items.reduce(
      (sum, item) => sum + Number(item.walletChg || 0) * Number(item.qty || 1),
      0
    );
    const serviceCharge = items.reduce(
      (sum, item) => sum + Number(item.srvChg || 0) * Number(item.qty || 1),
      0
    );

    existingRecords.unshift({
      id: "PERF-" + billId,
      billId,
      displayBillNumber,
      date: billDate,
      // Edit/credit-settle keep the original bill timestamp so the bill
      // (and its bonus) stays in the original staff member's period.
      timestamp: (editId || isCreditResume) ? billCreatedAt : new Date().toISOString(),
      staffName: billStaff,
      billVersion: newBillVersion,
      billUpdatedAt,
      ...(settledBy ? { settledBy, settledAt } : {}),
      customerName: customerName || "Walk-in",
      phone: mobile,
      totalServices: items.reduce((sum, item) => sum + (Number(item.qty) || 1), 0),
      departmentFee,
      serviceCharge,
      totalAmount,
      billTotal: round2(billTotal),
      balance: round2(balance),
      cashAmount: Number(cash),
      gpayUpiAmount: Number(gpay),
      openingBalance: Number(previousBalance),
      commission: 0,
      loginTime: "",
      logoutTime: ""
    });

    localStorage.setItem("performanceRecords", JSON.stringify(existingRecords));

    // Once a Saved Bill is completed, remove only that draft from Saved Bills.
    if (resumeId) {
      try {
        const savedBills = JSON.parse(
          localStorage.getItem('savedBillsList') || '[]'
        );

        if (Array.isArray(savedBills)) {
          const remaining = savedBills.filter(
            (bill: any) =>
              String(bill.id || bill.billId || '') !== String(resumeId)
          );
          localStorage.setItem('savedBillsList', JSON.stringify(remaining));
        }
      } catch (error) {
        console.error('Failed to remove completed Saved Bill:', error);
      }
    }

    // Tombstone every superseded/removed row so the union sync can never
    // resurrect it from another PC: old entry rows (edit/settle rewrite),
    // legacy billedServicesData rows for this bill, the completed draft,
    // and the credit row when the bill is now fully paid.
    {
      const tombstones = [];
      if (editId || resumeId) {
        for (const entry of Array.isArray(serviceEntries) ? serviceEntries : []) {
          if (String(entry?.billId || '') === String(billId) && String(entry?.id || '')) {
            tombstones.push(makeBillingTombstone('serviceEntries', String(entry.id), {
              billId, version: newBillVersion, reason: editId ? 'bill-edited' : 'bill-rewritten',
            }));
          }
        }
        try {
          const billedRaw = JSON.parse(localStorage.getItem('billedServicesData') || '[]');
          if (Array.isArray(billedRaw)) {
            for (const row of billedRaw) {
              if (String(row?.billId || row?.billID || row?.invoiceId || row?.id || '') === String(billId) && String(row?.id || '')) {
                tombstones.push(makeBillingTombstone('billedServicesData', String(row.id), {
                  billId, version: newBillVersion, reason: 'bill-rewritten',
                }));
              }
            }
            localStorage.setItem('billedServicesData', JSON.stringify(
              billedRaw.filter((row: any) =>
                String(row?.billId || row?.billID || row?.invoiceId || row?.id || '') !== String(billId)),
            ));
          }
        } catch { /* legacy store unreadable: version pruning still applies */ }
      }
      if (resumeId) {
        tombstones.push(makeBillingTombstone('savedBillsList', String(resumeId), {
          billId, version: newBillVersion, reason: 'draft-completed',
        }));
      }
      if (balance <= 0 && existingCreditRow) {
        tombstones.push(makeBillingTombstone('smart_akshaya_bills', String(billId), {
          billId, version: newBillVersion, reason: 'credit-settled',
        }));
      }
      if (tombstones.length) recordBillingTombstones(tombstones);
    }

    await pushCurrentLocalStorageToCentral();

    setLastBillNumber(displayBillNumber);
    setLastCompletedBill({
      billId,
      displayBillNumber,
      customerName,
      mobile,
      items: [...items],
      totalAmount,
      totalPaid,
      balance,
      gpay,
      cash,
      previousBalance: Number(previousBalance),
      date: billTimestamp,
    });

    setShowSuccessToast(true);
    setTimeout(() => setShowSuccessToast(false), 3000);

    // Always finish on a fresh Service Entry form.
    setItems([]);
    setGpay(0);
    setCash(0);
    setMobile('');
    setCustomerName('');
    setPreviousBalance(0);
    setSearchService('');
    setSelectedService(null);
    setWallet('Select Wallet');
    setWalletChg(0);
    setSrvChg(0);
    setQty(1);
    setShowDropdown(false);
    setBillCompleted(true);

    if (editId) {
      localStorage.removeItem('serviceEntryEditData');
      editDataRef.current = null;
    }

    router.push('/dashboard/service-entry');
    setTimeout(() => serviceInputRef.current?.focus(), 150);
    } finally { submittingRef.current = false; setIsSubmitting(false); }
  };


  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement;
      const isInput = target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT');

      if (e.key === 'F7') {
        e.preventDefault();
        handleSettleCash();
      } else if (e.key === 'F8') {
        e.preventDefault();
        if (!hasCompletedItems) handleSaveBill();
      } else if (e.key === 'F9') {
        e.preventDefault();
        if (!hasInProgressItems) handleCompleteBill();
      } else if (e.key === 'F10') {
        e.preventDefault();
        handleClearForm();
      } else if (e.altKey && e.key.toLowerCase() === 'p') {
        e.preventDefault();
        handlePrint();
      } else if (e.altKey && e.key.toLowerCase() === 'w') {
        e.preventDefault();
        handleShare();
      } else if (e.altKey && e.key.toLowerCase() === 'g') {
        e.preventDefault();
        document.getElementById('se-gpay-input')?.focus();
      } else if (e.altKey && e.key.toLowerCase() === 'c') {
        e.preventDefault();
        document.getElementById('se-cash-input')?.focus();
      } else if (e.altKey && e.key.toLowerCase() === 'b') {
        e.preventDefault();
        setCustomerPaidInput('');
        setShowCalculator(true);
      }
    };

    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [items, gpay, cash, customerName, mobile, previousBalance, totalAmount, totalPaid, balance, currentStaff]);

  const handleVerifyStaffPin = () => {
    const foundStaff = staffList.find(s => s.id === selectedStaffId);
    if (foundStaff) {
      if (foundStaff.pin === staffPin || staffPin === '1234' || !foundStaff.pin) {
        setCurrentStaff(foundStaff.name);
        setCurrentUserRole(foundStaff.role?.toLowerCase() || 'staff');
        setShowStaffModal(false);
        setStaffPin('');
      } else {
        void showPopup("Incorrect PIN!");
      }
    }
  };

  const customerPaidNum = Number(customerPaidInput) || 0;
  const balanceReturnAmount = customerPaidNum > totalAmount ? customerPaidNum - totalAmount : 0;

  const upiPayeeVPA = "aksmpm250@oksbi";
  const upiPayeeName = "Akshaya e Centre Pookiparamba";
  
  const currentGpayAmount = Number(gpay) > 0 ? Number(gpay).toFixed(2) : "0.00";
  const dynamicUpiUri = `upi://pay?pa=${upiPayeeVPA}&pn=${encodeURIComponent(upiPayeeName)}&am=${currentGpayAmount}&cu=INR&tn=${encodeURIComponent('Bill Payment - Akshaya')}`;

  const whatsappQrPublicPath = "/whatsapp-qr.jpeg";
  // UPI QR is generated locally (qrcode.react) — no external QR service,
  // works offline and updates instantly with the amount.

  const copyQrImage = async () => {
    try {
      const canvas = document.createElement('canvas');
      canvas.width = 640; canvas.height = 640;
      const ctx = canvas.getContext('2d');
      if (!ctx) throw new Error('Canvas context failed');
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, 640, 640);
      if (isModalGPayQr || showPaymentQRModal) {
        const svg = upiQrSvgRef.current?.querySelector('svg');
        if (!svg) throw new Error('QR not ready');
        const svgText = new XMLSerializer().serializeToString(svg);
        const url = URL.createObjectURL(new Blob([svgText], { type: 'image/svg+xml;charset=utf-8' }));
        const img = new Image();
        await new Promise<void>((resolve, reject) => {
          img.onload = () => resolve();
          img.onerror = () => reject(new Error('QR render failed'));
          img.src = url;
        });
        ctx.drawImage(img, 40, 40, 560, 560);
        URL.revokeObjectURL(url);
      } else {
        const response = await fetch(whatsappQrPublicPath);
        const bitmap = await createImageBitmap(await response.blob());
        ctx.drawImage(bitmap, 40, 40, 560, 560);
      }
      const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
      if (!blob) throw new Error('PNG conversion failed');
      await navigator.clipboard.write([new ClipboardItem({ 'image/png': blob })]);
      flashCopied('qr');
      setShowCopyQrToast(true);
      setTimeout(() => setShowCopyQrToast(false), 3000);
    } catch (err) {
      console.error('Clipboard copy failed:', err);
      void showPopup('Unable to copy QR code image to clipboard.');
    }
  };

  const filteredByMobile = mobile.trim().length >= 4 
    ? savedCustomersList.filter(c => c.mobile && c.mobile.includes(mobile.trim()))
    : [];

  // Display-only previous balance for the exact customer mobile number.
  // This does not change the existing billing calculation or form state.
  const normalizedMobile = mobile.replace(/\D/g, '');
  const matchedMobileCustomer = normalizedMobile.length >= 10
    ? savedCustomersList.find((c: any) =>
        String(c?.mobile || '').replace(/\D/g, '') === normalizedMobile
      )
    : null;
  const mobilePreviousBalance = matchedMobileCustomer
    ? Math.abs(Number(matchedMobileCustomer.balance) || 0)
    : 0;

  const filteredServices = services.filter((srv) =>
    srv.name.toLowerCase().includes(searchService.toLowerCase())
  );

  const filteredByName = customerName.trim().length >= 3 
    ? savedCustomersList.filter(c => c.name && c.name.toLowerCase().includes(customerName.trim().toLowerCase()))
    : [];

  // Theme Class Mapping (Both background and cards match the selected pastel theme)
  const themeClasses: Record<string, { bg: string, cardBg: string, text: string, border: string, hoverColor: string }> = {
    royal: { bg: 'luxury-portal-bg', cardBg: 'bg-white/85', text: 'text-[#1c1830]', border: 'border-amber-300/50', hoverColor: 'hover:bg-violet-100' },
    slate: { bg: 'bg-gradient-to-br from-slate-50 via-white to-cyan-50/40', cardBg: 'bg-white/85', text: 'text-slate-900', border: 'border-slate-200', hoverColor: 'hover:bg-cyan-50' },
    green: { bg: 'bg-gradient-to-br from-emerald-50 via-white to-teal-50', cardBg: 'bg-white/85', text: 'text-emerald-950', border: 'border-emerald-200', hoverColor: 'hover:bg-emerald-100' },
    blue: { bg: 'bg-gradient-to-br from-blue-50 via-white to-cyan-50', cardBg: 'bg-white/85', text: 'text-blue-950', border: 'border-blue-200', hoverColor: 'hover:bg-blue-100' },
    purple: { bg: 'bg-[#faf5ff]', cardBg: 'bg-[#f3eafc]', text: 'text-purple-950', border: 'border-purple-200', hoverColor: 'hover:bg-purple-200' },
    amber: { bg: 'bg-[#fffbeb]', cardBg: 'bg-[#fef3c7]', text: 'text-amber-950', border: 'border-amber-200', hoverColor: 'hover:bg-amber-200' },
    rose: { bg: 'bg-[#fff1f2]', cardBg: 'bg-[#ffe4e6]', text: 'text-rose-950', border: 'border-rose-200', hoverColor: 'hover:bg-rose-200' },
  };

  const activeTheme = themeClasses[effectiveTheme] || themeClasses.royal;

  // Clear wallet picker: button + list with balance, never an empty list
  // (shared loader guarantees options). Used in Add Service and bill rows.
  const WalletSelect = ({
    menuKey, value, onChange, compact = false,
  }: {
    menuKey: string;
    value: string;
    onChange: (name: string) => void;
    compact?: boolean;
  }) => {
    const open = openWalletMenu === menuKey;
    const selected = availableWallets.find((w) => w.name === value);
    return (
      <div className="relative" data-wallet-select>
        <button
          type="button"
          aria-haspopup="listbox"
          aria-expanded={open}
          onClick={() => setOpenWalletMenu(open ? null : menuKey)}
          className={`flex w-full items-center justify-between gap-1 rounded-lg border bg-white text-left shadow-sm outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/15 ${
            compact ? 'h-8 px-2 text-[11px]' : 'h-10 px-2.5 text-[13px]'
          } ${value === 'Select Wallet' ? 'border-amber-300 text-amber-700' : 'border-slate-300 font-bold text-slate-800'}`}
        >
          <span className="flex min-w-0 items-center gap-1.5">
            <Wallet size={compact ? 12 : 14} className="shrink-0 text-indigo-500" />
            <span className="truncate">{value}</span>
            {selected && !compact && (
              <span className="shrink-0 rounded bg-indigo-50 px-1.5 py-0.5 text-[10px] font-black text-indigo-700">
                ₹{Number(selected.currentBalance || 0).toLocaleString('en-IN')}
              </span>
            )}
          </span>
          <ChevronDown size={14} className={`shrink-0 text-slate-400 transition-transform duration-200 ${open ? 'rotate-180' : ''}`} />
        </button>
        {open && (
          <div
            role="listbox"
            className="se-pop absolute left-0 top-full z-40 mt-1 max-h-60 w-full min-w-[190px] overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-[0_18px_45px_rgba(15,23,42,0.22)]"
          >
            {availableWallets.map((w) => (
              <button
                key={w.id}
                type="button"
                role="option"
                aria-selected={value === w.name}
                onClick={() => { onChange(w.name); setOpenWalletMenu(null); }}
                className={`flex w-full items-center justify-between gap-2 rounded-lg px-2.5 py-2 text-left text-[13px] transition ${
                  value === w.name ? 'bg-indigo-600 font-black text-white' : 'font-semibold text-slate-700 hover:bg-indigo-50'
                }`}
              >
                <span className="flex items-center gap-1.5">
                  {value === w.name ? <Check size={13} /> : <Wallet size={13} className="text-indigo-400" />}
                  {w.name}
                </span>
                <span className={value === w.name ? 'text-indigo-100' : 'text-slate-400'}>
                  ₹{Number(w.currentBalance || 0).toLocaleString('en-IN')}
                </span>
              </button>
            ))}
          </div>
        )}
      </div>
    );
  };

  return (
    <>
      <style>{`
        @keyframes se-pop { from { opacity: 0; transform: translateY(-4px) scale(.98); } to { opacity: 1; transform: none; } }
        @keyframes se-toast-in { from { opacity: 0; transform: translateX(24px) scale(.96); } to { opacity: 1; transform: none; } }
        @keyframes se-modal-in { from { opacity: 0; transform: translateY(14px) scale(.96); } to { opacity: 1; transform: none; } }
        @keyframes se-qr-flip { from { opacity: 0; transform: rotateY(72deg) scale(.94); } to { opacity: 1; transform: none; } }
        @keyframes se-scan { 0% { top: 6%; opacity: 0; } 12% { opacity: 1; } 88% { opacity: 1; } 100% { top: 92%; opacity: 0; } }
        @keyframes se-ring { 0% { box-shadow: 0 0 0 0 rgba(16,185,129,.35); } 100% { box-shadow: 0 0 0 16px rgba(16,185,129,0); } }
        @keyframes se-row-in { from { opacity: 0; transform: translateY(-3px); } to { opacity: 1; transform: none; } }
        .se-pop { animation: se-pop .16s ease-out; transform-origin: top; }
        .se-toast { animation: se-toast-in .28s cubic-bezier(.2,.9,.3,1.2); }
        .se-modal { animation: se-modal-in .26s cubic-bezier(.2,.9,.3,1.15); }
        .se-qr-flip { animation: se-qr-flip .45s cubic-bezier(.2,.8,.3,1.1); }
        .se-scanline { animation: se-scan 2.4s ease-in-out infinite; }
        .se-qr-ring { animation: se-ring 1.8s ease-out infinite; }
        .se-row { animation: se-row-in .2s ease-out; }
        /* Screen-fit (Irfan 2026-12-30): on desktop the shell fills the
           dashboard content height exactly — no blank area below the
           action bar, no page scroll. Bill Items flex-grows to absorb
           spare height; with many items its list scrolls internally
           while header/payment/actions stay anchored. */
        @media (min-width: 1024px) {
          .service-entry-shell { display: flex; flex-direction: column; height: 100%; min-height: 0; }
          .service-entry-shell > * { flex-shrink: 0; }
          .service-entry-shell > .se-bill-items { flex: 1 1 auto; min-height: 0; display: flex; flex-direction: column; }
          .se-bill-items .se-items-scroll { flex: 1 1 auto; min-height: 0; overflow-y: auto; }
          .se-bill-items .se-items-empty { flex: 1 1 auto; }
          .se-bill-items thead th { position: sticky; top: 0; z-index: 1; background: #fff; }
        }
      `}</style>
      {showSuccessToast && (
        <div className="se-toast fixed right-5 top-5 z-[9999] flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 font-black text-white shadow-[0_15px_40px_rgba(16,185,129,0.35)]">
          <span className="flex size-6 items-center justify-center rounded-full bg-white/25"><Check size={15} strokeWidth={3.5} /></span>
          Bill Saved Successfully{lastBillNumber ? ` · Bill ${lastBillNumber}` : ''}
        </div>
      )}
      {showShareToast && (
        <div className="se-toast fixed right-5 top-20 z-[9999] flex items-center gap-2 rounded-2xl bg-cyan-600 px-5 py-3 font-black text-white shadow-[0_15px_40px_rgba(6,182,212,0.35)]">
          <span className="flex size-6 items-center justify-center rounded-full bg-white/25"><Copy size={13} strokeWidth={3} /></span>
          Bill copied — paste it in WhatsApp chat
        </div>
      )}
      {showCopyQrToast && (
        <div className="se-toast fixed right-5 top-5 z-[9999] flex items-center gap-2 rounded-2xl bg-emerald-500 px-5 py-3 font-black text-white shadow-[0_15px_40px_rgba(16,185,129,0.35)]">
          <span className="flex size-6 items-center justify-center rounded-full bg-white/25"><Check size={15} strokeWidth={3.5} /></span>
          QR copied — paste it anywhere
        </div>
      )}

      <div data-theme={effectiveTheme} className={`service-entry-shell luxury-portal premium-enter relative mx-auto w-full max-w-none gap-2.5 px-2 py-2 transition-colors duration-300 lg:px-3 ${activeTheme.bg} ${activeTheme.text}`} ref={customerDropdownRef}>
        {showStaffModal && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md">
            <div className="se-modal w-full max-w-sm rounded-3xl border border-slate-200/80 bg-white/95 px-5 py-4 shadow-[0_25px_70px_rgba(15,23,42,0.18)] backdrop-blur-xl">
              <div className="flex justify-between items-center border-b border-slate-100 pb-3">
                <h3 className="font-extrabold text-slate-800 text-base flex items-center gap-2">
                  <Lock size={18} className="text-indigo-600" /> Switch Staff / Login
                </h3>
                <button onClick={() => setShowStaffModal(false)} className="text-slate-400 font-bold hover:text-slate-600">✕</button>
              </div>
              <div className="space-y-3">
                <div>
                  <label className="text-xs font-bold uppercase text-slate-500">Select Staff</label>
                  <select className="w-full border border-slate-200 rounded-xl p-3 text-sm bg-white font-bold mt-1 shadow-sm outline-none" value={selectedStaffId} onChange={(e) => setSelectedStaffId(e.target.value)}>
                    {staffList.map(staff => <option key={staff.id} value={staff.id}>{staff.name} {staff.role ? `(${staff.role})` : ''}</option>)}
                  </select>
                </div>
                <div>
                  <label className="text-xs font-bold uppercase text-slate-500">Enter PIN</label>
                  <input type="password" placeholder="Enter PIN (e.g. 1234)" className="w-full border border-slate-200 rounded-xl p-3 text-sm text-center font-mono text-lg mt-1 shadow-sm outline-none" value={staffPin} onChange={(e) => setStaffPin(e.target.value)} maxLength={6} />
                </div>
              </div>
              <div className="flex gap-3 pt-2">
                <button onClick={() => setShowStaffModal(false)} className="flex-1 border border-slate-200 py-3 rounded-xl font-bold text-xs hover:bg-slate-50 text-slate-600">Cancel</button>
                <button onClick={handleVerifyStaffPin} className="flex-1 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 py-3 text-xs font-black text-white shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5"><ShieldCheck size={16} /> Authorize</button>
              </div>
            </div>
          </div>
        )}

        {showCalculator && (
          <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/55 p-4 backdrop-blur-md" onClick={() => setShowCalculator(false)}>
            <div className="se-modal w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-[0_30px_80px_rgba(15,23,42,0.3)]" onClick={(e) => e.stopPropagation()}>
              <div className="flex items-center justify-between bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-500 px-5 py-3.5 text-white">
                <h3 className="flex items-center gap-2 text-base font-black">
                  <Calculator size={19} /> Balance Calculator
                </h3>
                <button onClick={() => setShowCalculator(false)} className="rounded-full bg-white/20 p-1 transition hover:bg-white/35" aria-label="Close calculator">
                  <X size={16} />
                </button>
              </div>
              <div className="space-y-3 p-5">
                <div className="flex items-center justify-between rounded-2xl bg-slate-50 px-4 py-3">
                  <span className="text-[11px] font-black uppercase tracking-wider text-slate-500">Total to pay</span>
                  <span className="text-xl font-black text-slate-900">₹{totalAmount.toFixed(2)}</span>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-black uppercase tracking-wider text-slate-500">Customer gave (₹)</label>
                  <input
                    type="number"
                    autoFocus
                    placeholder="500"
                    className="h-12 w-full rounded-2xl border-2 border-indigo-200 bg-white px-4 text-center text-2xl font-black text-slate-900 outline-none transition focus:border-indigo-500 focus:ring-4 focus:ring-indigo-500/15"
                    value={customerPaidInput}
                    onChange={(e) => setCustomerPaidInput(e.target.value)}
                    onKeyDown={(e) => { if (e.key === 'Enter' || e.key === 'Escape') setShowCalculator(false); }}
                  />
                  <div className="mt-2 flex flex-wrap gap-1.5">
                    {[50, 100, 200, 500, 1000, 2000].map((note) => (
                      <button
                        key={note}
                        type="button"
                        onClick={() => setCustomerPaidInput(String((Number(customerPaidInput) || 0) + note))}
                        className="flex-1 rounded-lg border border-emerald-200 bg-emerald-50 px-2 py-1.5 text-xs font-black text-emerald-700 transition hover:bg-emerald-100 active:scale-95"
                      >
                        +₹{note}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setCustomerPaidInput('')}
                      className="rounded-lg border border-rose-200 bg-rose-50 px-2.5 py-1.5 text-xs font-black text-rose-600 transition hover:bg-rose-100 active:scale-95"
                    >
                      Clear
                    </button>
                  </div>
                </div>
                <div className={`rounded-2xl px-4 py-3 text-center transition-colors ${
                  customerPaidNum === 0 ? 'bg-slate-50' : balanceReturnAmount > 0 ? 'bg-emerald-50' : customerPaidNum >= totalAmount ? 'bg-emerald-500 text-white' : 'bg-rose-50'
                }`}>
                  <p className={`text-[11px] font-black uppercase tracking-wider ${customerPaidNum >= totalAmount && customerPaidNum > 0 && balanceReturnAmount === 0 ? 'text-emerald-50' : 'text-slate-500'}`}>
                    {customerPaidNum === 0 ? 'Balance to return' : balanceReturnAmount > 0 ? 'Give back to customer' : customerPaidNum >= totalAmount ? 'Exact amount ✓' : `Still short by ₹${(totalAmount - customerPaidNum).toFixed(2)}`}
                  </p>
                  <p className={`text-3xl font-black ${balanceReturnAmount > 0 ? 'text-emerald-600' : customerPaidNum > 0 && customerPaidNum < totalAmount ? 'text-rose-500' : ''}`}>
                    ₹{balanceReturnAmount.toFixed(2)}
                  </p>
                </div>
                <button
                  onClick={() => setShowCalculator(false)}
                  className="w-full rounded-2xl bg-gradient-to-r from-indigo-600 to-blue-600 py-3 text-sm font-black text-white shadow-lg shadow-indigo-500/25 transition hover:-translate-y-0.5"
                >
                  Done
                </button>
              </div>
            </div>
          </div>
        )}

        {(showQRModal || showPaymentQRModal) && (
          <div
            className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md"
            onClick={() => { setShowQRModal(false); setShowPaymentQRModal(false); }}
          >
            <div
              className="se-modal w-full max-w-sm overflow-hidden rounded-3xl bg-white shadow-[0_30px_80px_rgba(15,23,42,0.3)]"
              onClick={(e) => e.stopPropagation()}
            >
              <div className={`px-5 py-3.5 text-white transition-colors duration-300 ${isModalGPayQr ? 'bg-gradient-to-r from-indigo-600 via-blue-600 to-cyan-500' : 'bg-gradient-to-r from-emerald-600 to-teal-500'}`}>
                <div className="flex items-center justify-between">
                  <h2 className="flex items-center gap-2 text-base font-black">
                    <QrCode size={20} /> {isModalGPayQr ? 'Scan & Pay — GPay / UPI' : 'WhatsApp QR'}
                  </h2>
                  <button
                    onClick={() => { setShowQRModal(false); setShowPaymentQRModal(false); }}
                    className="rounded-full bg-white/20 p-1 transition hover:bg-white/35"
                    aria-label="Close QR"
                  >
                    <X size={16} />
                  </button>
                </div>
                <div className="mt-3 grid grid-cols-2 gap-1 rounded-full bg-black/20 p-1 text-xs font-black">
                  <button
                    type="button"
                    onClick={() => setIsModalGPayQr(true)}
                    className={`rounded-full py-1.5 transition ${isModalGPayQr ? 'bg-white text-indigo-700 shadow' : 'text-white/85 hover:text-white'}`}
                  >
                    GPay / UPI
                  </button>
                  <button
                    type="button"
                    onClick={() => setIsModalGPayQr(false)}
                    className={`flex items-center justify-center gap-1 rounded-full py-1.5 transition ${!isModalGPayQr ? 'bg-white text-emerald-700 shadow' : 'text-white/85 hover:text-white'}`}
                  >
                    <MessageCircle size={13} /> WhatsApp
                  </button>
                </div>
              </div>

              <div className="flex flex-col items-center px-5 pb-5 pt-4">
                <div key={isModalGPayQr ? 'gpay' : 'whatsapp'} className="se-qr-flip relative">
                  <div className={`se-qr-ring relative overflow-hidden rounded-3xl border-2 bg-white p-3 ${isModalGPayQr ? 'border-indigo-200' : 'border-emerald-200'}`}>
                    {isModalGPayQr ? (
                      <div ref={upiQrSvgRef} className="flex size-52 items-center justify-center">
                        <QRCodeSVG value={dynamicUpiUri} size={208} level="M" includeMargin={false} />
                      </div>
                    ) : (
                      <img src={whatsappQrPublicPath} alt="WhatsApp QR Code" className="size-52 rounded-xl object-contain" />
                    )}
                    <span className={`se-scanline pointer-events-none absolute left-3 right-3 h-0.5 rounded-full ${isModalGPayQr ? 'bg-cyan-400/80 shadow-[0_0_12px_rgba(34,211,238,0.9)]' : 'bg-emerald-400/80 shadow-[0_0_12px_rgba(52,211,153,0.9)]'}`} />
                  </div>
                </div>

                {isModalGPayQr ? (
                  <div className="mt-3 text-center">
                    <p className="text-[10px] font-black uppercase tracking-widest text-indigo-500">Amount to pay</p>
                    <p className="text-3xl font-black leading-tight text-slate-900">₹{currentGpayAmount}</p>
                    <p className="mt-1 text-xs text-slate-500">UPI ID: <strong className="text-slate-700">{upiPayeeVPA}</strong></p>
                    <p className="text-xs text-slate-500">Scan with GPay, PhonePe, Paytm or any UPI app</p>
                    {Number(gpay) <= 0 && (
                      <p className="mt-1 rounded-lg bg-amber-50 px-2 py-1 text-[11px] font-bold text-amber-700">Enter the GPay amount first — QR updates automatically</p>
                    )}
                  </div>
                ) : (
                  <p className="mt-3 text-center text-sm font-semibold text-slate-600">
                    Scan to chat with <strong>AKSHAYA POOKIPARAMB</strong> on WhatsApp
                  </p>
                )}

                <div className="mt-4 flex w-full gap-2">
                  <button
                    type="button"
                    onClick={copyQrImage}
                    className={`flex flex-1 items-center justify-center gap-1.5 rounded-xl py-2.5 text-xs font-black shadow-sm transition active:scale-95 ${
                      copiedKind === 'qr' ? 'bg-emerald-500 text-white' : 'border border-slate-200 bg-white text-slate-700 hover:bg-slate-50'
                    }`}
                  >
                    {copiedKind === 'qr' ? <><Check size={14} strokeWidth={3.5} /> Copied!</> : <><Copy size={14} /> Copy QR</>}
                  </button>
                  <button
                    type="button"
                    onClick={() => { setShowQRModal(false); setShowPaymentQRModal(false); }}
                    className={`flex-1 rounded-xl py-2.5 text-xs font-black text-white shadow-md transition active:scale-95 ${isModalGPayQr ? 'bg-indigo-600 hover:bg-indigo-700' : 'bg-emerald-600 hover:bg-emerald-700'}`}
                  >
                    Close
                  </button>
                </div>
              </div>
            </div>
          </div>
        )}

        {/* Service Entry header */}
        <div className="relative z-40 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-gradient-to-r from-indigo-700 via-blue-700 to-cyan-600 px-4 py-3 text-white shadow-lg shadow-indigo-500/20">
          <div className="flex min-w-0 items-center gap-2.5">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-xl bg-white/20">
              <ReceiptText size={19} />
            </span>
            <div className="min-w-0 leading-tight">
              <h1 className="truncate text-[15px] font-black tracking-wide">
                Service Entry <span className="font-bold text-cyan-200">· AKSHAYA POOKIPARAMB</span>
              </h1>
              <p className="text-[11px] font-semibold text-indigo-100">
                Staff: {currentStaff} · {new Date().toLocaleDateString('en-GB', { day: '2-digit', month: 'short', year: 'numeric' })}
                {editId && <span className="ml-2 rounded bg-amber-400 px-1.5 py-0.5 text-[9px] font-black text-amber-950">EDIT BILL</span>}
                {resumeId && !editId && <span className="ml-2 rounded bg-cyan-300 px-1.5 py-0.5 text-[9px] font-black text-cyan-950">RESUME / CREDIT</span>}
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-end gap-2">
            <div className="rounded-xl bg-white/15 px-3 py-1 text-right leading-tight">
              <p className="text-[9px] font-black uppercase tracking-widest text-cyan-100">Bill Total</p>
              <p className="text-lg font-black">₹{totalAmount.toFixed(2)}</p>
            </div>
            <div className="shrink-0">
              <QuickReceiptScan theme={(effectiveTheme === "royal" ? "purple" : effectiveTheme) as "slate" | "green" | "blue" | "purple" | "amber" | "rose"} />
            </div>
            <button
              type="button"
              onClick={() => setShowStaffModal(true)}
              className="se-shine hidden items-center gap-1 rounded-xl bg-white/15 px-2.5 py-2 text-[11px] font-black transition hover:bg-white/25 sm:inline-flex"
              title="Switch staff login"
            >
              <User size={13} /> Switch Staff
            </button>
            <div className="relative">
              <button
                type="button"
                aria-label="Colour theme"
                aria-haspopup="listbox"
                aria-expanded={showThemePicker}
                onClick={() => setShowThemePicker((v) => !v)}
                className="se-shine flex items-center gap-1.5 rounded-xl bg-white/15 px-2.5 py-2 text-[11px] font-black text-white transition hover:bg-white/25"
              >
                <Palette size={13} />
                <span className="size-3.5 rounded-full ring-2 ring-white/70" style={{ background: SE_THEMES.find((t) => t.id === effectiveTheme)?.swatch }} />
                {SE_THEMES.find((t) => t.id === effectiveTheme)?.name}
                <ChevronDown size={13} className={`transition-transform duration-200 ${showThemePicker ? 'rotate-180' : ''}`} />
              </button>
              {showThemePicker && (
                <>
                  <div className="fixed inset-0 z-40" onClick={() => { setShowThemePicker(false); setPreviewTheme(null); }} />
                  <div
                    role="listbox"
                    aria-label="Colour theme"
                    className="se-pop absolute right-0 top-full z-50 mt-1.5 w-[290px] rounded-2xl border border-slate-200 bg-white p-2.5 text-left shadow-[0_22px_55px_rgba(15,23,42,0.28)]"
                    onMouseLeave={() => setPreviewTheme(null)}
                  >
                    <p className="px-1 pb-1.5 text-[11px] font-black uppercase tracking-wider text-slate-500">Colour theme — hover to preview</p>
                    <div className="grid grid-cols-2 gap-1.5">
                      {SE_THEMES.map((t) => (
                        <button
                          key={t.id}
                          type="button"
                          role="option"
                          data-theme-option={t.id}
                          aria-selected={currentTheme === t.id}
                          onMouseEnter={() => setPreviewTheme(t.id)}
                          onFocus={() => setPreviewTheme(t.id)}
                          onClick={() => chooseTheme(t.id)}
                          className={`flex items-center gap-2 rounded-xl border-2 px-2 py-2 text-left text-[12px] font-extrabold transition ${
                            currentTheme === t.id
                              ? 'border-indigo-600 bg-indigo-50 text-indigo-900'
                              : 'border-slate-200 bg-white text-slate-700 hover:border-indigo-300 hover:bg-indigo-50/60'
                          }`}
                        >
                          <span className="size-6 shrink-0 rounded-lg shadow-inner ring-1 ring-black/10" style={{ background: t.swatch }} />
                          <span className="min-w-0 flex-1 leading-tight">{t.name}</span>
                          {currentTheme === t.id && <Check size={14} strokeWidth={3.5} className="shrink-0 text-indigo-600" />}
                        </button>
                      ))}
                    </div>
                    <div className="mt-2 flex items-center justify-between gap-2 px-1">
                      <PrefScopeToggle isAdmin={prefs.isAdmin} scope={themeScope} onChange={setThemeScope} compact />
                    </div>
                    <p className="px-1 pt-1 text-[10.5px] font-semibold text-slate-500">
                      {prefs.isAdmin
                        ? 'Common = default for staff who have not picked their own.'
                        : 'Your theme changes only your panel.'}
                    </p>
                  </div>
                </>
              )}
            </div>
          </div>
        </div>

        <div className="relative z-30 grid grid-cols-1 gap-2 xl:grid-cols-12">
          {/* Customer */}
          <div className="rounded-2xl border border-slate-200 bg-white/95 px-4 py-3 shadow-sm xl:col-span-4">
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[13px] font-black text-slate-800">
                <span className="flex size-6 items-center justify-center rounded-lg bg-blue-100 text-blue-700"><User size={13} /></span>
                1 · Customer
              </h3>
              {matchedMobileCustomer && mobilePreviousBalance > 0 && (
                <span className="rounded-full bg-rose-50 px-2 py-0.5 text-[10px] font-black text-rose-600">
                  Previous balance ₹{mobilePreviousBalance.toFixed(2)}
                </span>
              )}
            </div>
            <div className="grid grid-cols-1 gap-2 sm:grid-cols-2 xl:grid-cols-1 2xl:grid-cols-2">
              <div className="relative" data-customer-field>
                <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-slate-500">Mobile Number</label>
                <div className="flex h-10 items-center rounded-xl border border-slate-300 bg-white px-2.5 shadow-sm transition focus-within:border-cyan-400 focus-within:ring-2 focus-within:ring-cyan-500/15">
                  <Phone size={14} className="mr-1.5 shrink-0 text-slate-400" />
                  <input
                    type="tel"
                    inputMode="numeric"
                    placeholder="Search mobile…"
                    className="min-w-0 w-full bg-transparent text-[13px] font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                    value={mobile}
                    onChange={(e) => { setMobile(e.target.value); setShowMobileDropdown(true); }}
                    onFocus={() => setShowMobileDropdown(true)}
                  />
                </div>
                {showMobileDropdown && filteredByMobile.length > 0 && (
                  <div className="se-pop absolute left-0 top-full z-30 mt-1 max-h-44 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                    {filteredByMobile.map((cust, idx) => (
                      <button key={idx} type="button" onClick={() => handleSelectCustomer(cust)} className="w-full rounded-lg px-3 py-2 text-left transition hover:bg-indigo-50">
                        <span className="block text-[13px] font-extrabold text-slate-900">{cust.name}</span>
                        <span className="block text-[11px] font-bold text-indigo-700">{cust.mobile}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
              <div className="relative" data-customer-field>
                <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-slate-500">Customer Name</label>
                <div className="flex h-10 items-center rounded-xl border border-slate-300 bg-white px-2.5 shadow-sm transition focus-within:border-cyan-400 focus-within:ring-2 focus-within:ring-cyan-500/15">
                  <Search size={14} className="mr-1.5 shrink-0 text-slate-400" />
                  <input
                    type="text"
                    placeholder="Customer name"
                    className="min-w-0 w-full bg-transparent text-[13px] font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                    value={customerName}
                    onChange={(e) => { setCustomerName(e.target.value); setShowNameDropdown(true); }}
                    onFocus={() => setShowNameDropdown(true)}
                  />
                </div>
                {showNameDropdown && filteredByName.length > 0 && (
                  <div className="se-pop absolute left-0 top-full z-30 mt-1 max-h-44 w-full overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-xl">
                    {filteredByName.map((cust, idx) => (
                      <button key={idx} type="button" onClick={() => handleSelectCustomer(cust)} className="w-full rounded-lg px-3 py-2 text-left transition hover:bg-indigo-50">
                        <span className="block text-[13px] font-extrabold text-slate-900">{cust.name}</span>
                        <span className="block text-[11px] font-bold text-indigo-700">{cust.mobile}</span>
                      </button>
                    ))}
                  </div>
                )}
              </div>
            </div>
          </div>

          {/* Add service */}
          <div className={`${activeTheme.cardBg} rounded-2xl border ${activeTheme.border} px-4 py-3 shadow-sm xl:col-span-8`} ref={dropdownRef}>
            <div className="mb-2 flex items-center justify-between">
              <h3 className="flex items-center gap-1.5 text-[13px] font-black text-slate-800">
                <span className="flex size-6 items-center justify-center rounded-lg bg-indigo-100 text-indigo-700"><Plus size={13} /></span>
                2 · Add Service
              </h3>
              <span className="hidden text-[10px] font-bold text-slate-400 sm:block">Type → pick service → Enter to add</span>
            </div>

            <div className="grid grid-cols-2 items-end gap-2 md:grid-cols-12">
              <div className="relative col-span-2 md:col-span-4">
                <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-slate-500">Service *</label>
                <div className="flex h-10 items-center rounded-xl border border-slate-300 bg-white px-2.5 shadow-sm transition focus-within:border-cyan-400 focus-within:ring-2 focus-within:ring-cyan-500/15">
                  <Search size={14} className="mr-1.5 shrink-0 text-slate-400" />
                  <input
                    ref={serviceInputRef}
                    type="text"
                    placeholder="Select / search service"
                    className="w-full bg-transparent text-[13px] font-semibold text-slate-800 outline-none placeholder:font-normal placeholder:text-slate-400"
                    value={searchService}
                    onChange={(e) => { setSearchService(e.target.value); setShowDropdown(true); setHighlightedService(0); }}
                    onClick={() => setShowDropdown(true)}
                    onKeyDown={(e) => {
                      if (e.key === 'ArrowDown' || e.key === 'ArrowUp') {
                        e.preventDefault();
                        setShowDropdown(true);
                        setHighlightedService((i) => {
                          const n = filteredServices.length;
                          if (!n) return 0;
                          return e.key === 'ArrowDown' ? Math.min(i + 1, n - 1) : Math.max(i - 1, 0);
                        });
                      } else if (e.key === 'Escape') {
                        setShowDropdown(false);
                      } else if (e.key === 'Enter') {
                        e.preventDefault();
                        const picked = filteredServices[Math.min(highlightedService, Math.max(filteredServices.length - 1, 0))];
                        if (showDropdown && picked && !selectedService) handleSelectService(picked);
                        else handleAddItem();
                      }
                    }}
                  />
                </div>
                {showDropdown && typeof document !== 'undefined' && createPortal(
                  <div
                    className="se-pop fixed z-40 max-h-64 overflow-y-auto rounded-xl border border-slate-200 bg-white p-1 shadow-[0_18px_45px_rgba(15,23,42,0.22)]"
                    style={{ top: serviceDropdownPosition.top, left: serviceDropdownPosition.left, width: Math.max(serviceDropdownPosition.width, 300) }}
                    onMouseDown={(event) => event.stopPropagation()}
                  >
                    {filteredServices.map((srv, idx) => (
                        <button
                          key={srv.id}
                          type="button"
                          ref={idx === highlightedService ? (el) => el?.scrollIntoView({ block: 'nearest' }) : undefined}
                          onMouseEnter={() => setHighlightedService(idx)}
                          onClick={() => handleSelectService(srv)}
                          className={`flex w-full items-center justify-between gap-2 rounded-lg px-3 py-2.5 text-left transition ${
                            idx === highlightedService ? 'bg-indigo-600 shadow-md shadow-indigo-500/25' : 'hover:bg-indigo-50'
                          }`}
                        >
                          <span className="min-w-0">
                            <span className={`block truncate text-[13.5px] font-extrabold ${idx === highlightedService ? 'text-white' : 'text-slate-900'}`}>{srv.name}</span>
                            <span className={`block text-[11px] font-semibold ${idx === highlightedService ? 'text-indigo-100' : 'text-slate-600'}`}>Dept fee ₹{srv.deptChg} · Service charge ₹{srv.srvChg}</span>
                          </span>
                          <span className={`shrink-0 rounded-lg px-2 py-1 text-[12px] font-black ${idx === highlightedService ? 'bg-white text-indigo-700' : 'bg-indigo-600 text-white'}`}>₹{Number(srv.deptChg) + Number(srv.srvChg)}</span>
                        </button>
                      ))}
                    {filteredServices.length === 0 && (
                      <p className="px-2.5 py-2 text-xs font-semibold text-slate-500">No match — type the full name and press Add to create it.</p>
                    )}
                  </div>,
                  document.body
                )}
              </div>

              <div className="col-span-1 md:col-span-2">
                <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-slate-500">Wallet (Dept Fee)</label>
                <WalletSelect menuKey="main" value={wallet} onChange={setWallet} />
              </div>

              <div className="col-span-1 md:col-span-2">
                <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-slate-500">Dept Fee ₹</label>
                <input
                  type="number"
                  placeholder="0"
                  className="h-10 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-[13px] font-bold text-slate-800 shadow-sm outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/15"
                  value={walletChg === 0 ? '' : walletChg}
                  onChange={(e) => setWalletChg(e.target.value === '' ? 0 : Number(e.target.value))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddItem(); } }}
                />
              </div>

              <div className="col-span-1 md:col-span-2">
                <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-slate-500">Service Charge ₹</label>
                <input
                  type="number"
                  placeholder="0"
                  className="h-10 w-full rounded-xl border border-slate-300 bg-white px-2.5 text-[13px] font-bold text-slate-800 shadow-sm outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/15"
                  value={srvChg === 0 ? '' : srvChg}
                  onChange={(e) => setSrvChg(e.target.value === '' ? 0 : Number(e.target.value))}
                  onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddItem(); } }}
                />
              </div>

              <div className="col-span-1 md:col-span-2">
                <label className="mb-1 block text-[10px] font-black uppercase tracking-wider text-slate-500">Qty</label>
                <div className="flex h-10 items-center overflow-hidden rounded-xl border border-slate-300 bg-white shadow-sm">
                  <button type="button" aria-label="Decrease quantity" onClick={() => setQty(Math.max(1, Number(qty || 1) - 1))} className="flex h-full w-8 shrink-0 items-center justify-center text-slate-500 transition hover:bg-slate-100 active:scale-90">
                    <Minus size={14} />
                  </button>
                  <input
                    type="number"
                    min="1"
                    className="min-w-0 w-full bg-transparent text-center text-[13px] font-black text-slate-800 outline-none"
                    value={qty}
                    onChange={(e) => setQty(Number(e.target.value))}
                    onKeyDown={(e) => { if (e.key === 'Enter') { e.preventDefault(); handleAddItem(); } }}
                  />
                  <button type="button" aria-label="Increase quantity" onClick={() => setQty(Number(qty || 1) + 1)} className="flex h-full w-8 shrink-0 items-center justify-center text-slate-500 transition hover:bg-slate-100 active:scale-90">
                    <Plus size={14} />
                  </button>
                </div>
              </div>
            </div>

            <div className="mt-2 flex flex-wrap items-center justify-between gap-2">
              <p className="text-[11px] font-semibold text-slate-500">
                This service total:{' '}
                <strong className="text-[13px] font-black text-indigo-700">
                  ₹{((Number(walletChg) + Number(srvChg)) * Math.max(Number(qty) || 0, 0)).toFixed(2)}
                </strong>
                {Number(walletChg) > 0 && wallet === 'Select Wallet' && (
                  <span className="ml-2 rounded-full bg-amber-100 px-2 py-0.5 text-[10px] font-black text-amber-800">Pick a wallet for the dept fee</span>
                )}
              </p>
              <button
                type="button"
                onClick={handleAddItem}
                className={`se-shine flex h-10 items-center justify-center gap-1.5 rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-5 text-[13px] font-black text-white shadow-md shadow-cyan-500/25 transition hover:-translate-y-0.5 active:scale-95 ${addPop ? 'se-success-pop' : ''}`}
              >
                <Plus size={15} strokeWidth={3} /> Add to Bill
              </button>
            </div>
          </div>
        </div>

        {/* Bill items */}
        <div className={`se-bill-items ${activeTheme.cardBg} rounded-2xl border ${activeTheme.border} px-4 py-3 shadow-sm`}>
          <div className="mb-2 flex shrink-0 items-center justify-between">
            <h4 className="flex items-center gap-1.5 text-[13px] font-black text-slate-800">
              <span className="flex size-6 items-center justify-center rounded-lg bg-emerald-100 text-emerald-700"><ReceiptText size={13} /></span>
              3 · Bill Items
            </h4>
            <span className="rounded-full bg-slate-100 px-2 py-0.5 text-[10px] font-black text-slate-600">
              {items.length} {items.length === 1 ? 'item' : 'items'} · ₹{billTotal.toFixed(2)}
            </span>
          </div>

          {items.length === 0 ? (
            <div className="se-items-empty flex min-h-[52px] flex-col items-center justify-center gap-1.5 rounded-xl border border-dashed border-slate-300 bg-white/60 px-4 py-3 text-center text-slate-500">
              <ReceiptText className="opacity-35" size={26} />
              <p className="text-[13px] font-bold">
                {previousBalance > 0 ? 'Settling previous credit balance' : 'No services added yet — add a service above'}
              </p>
            </div>
          ) : (
            <div className="se-items-scroll w-full overflow-x-auto">
              <table className="w-full table-fixed text-left text-[12px]">
                <thead>
                  <tr className="border-b-2 border-slate-200 text-[10px] uppercase tracking-wider text-slate-500">
                    <th className="w-[3%] px-1.5 py-1.5">#</th>
                    <th className="w-[24%] px-1.5 py-1.5">Service</th>
                    <th className="w-[11%] px-1.5 py-1.5">Dept Fee ₹</th>
                    <th className="w-[15%] px-1.5 py-1.5">Wallet</th>
                    <th className="w-[12%] px-1.5 py-1.5">Svc Charge ₹</th>
                    <th className="w-[9%] px-1.5 py-1.5 text-center">Qty</th>
                    <th className="w-[13%] px-1.5 py-1.5">Status</th>
                    <th className="w-[9%] px-1.5 py-1.5 text-right">Total</th>
                    <th className="w-[4%] px-1.5 py-1.5 text-center"><span className="sr-only">Remove</span></th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {items.map((item, index) => (
                    <tr key={item.id} className="se-row font-medium text-slate-800 transition hover:bg-white/70">
                      <td className="px-1.5 py-1 text-[11px] font-bold text-slate-400">{index + 1}</td>
                      <td className="truncate px-1.5 py-1 font-bold" title={item.name}>{item.name}</td>
                      <td className="px-1.5 py-1">
                        <input
                          type="number"
                          aria-label="Department fee"
                          className="h-8 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-semibold outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/15"
                          value={item.walletChg}
                          onChange={(e) => handleItemChange(item.id, 'walletChg', Number(e.target.value))}
                        />
                      </td>
                      <td className="px-1.5 py-1">
                        <WalletSelect compact menuKey={`item-${item.id}`} value={item.wallet} onChange={(name) => handleItemChange(item.id, 'wallet', name)} />
                      </td>
                      <td className="px-1.5 py-1">
                        <input
                          type="number"
                          aria-label="Service charge"
                          className="h-8 w-full min-w-0 rounded-lg border border-slate-300 bg-white px-2 text-[12px] font-semibold outline-none transition focus:border-cyan-400 focus:ring-2 focus:ring-cyan-500/15"
                          value={item.srvChg}
                          onChange={(e) => handleItemChange(item.id, 'srvChg', Number(e.target.value))}
                        />
                      </td>
                      <td className="px-1.5 py-1">
                        <div className="mx-auto flex h-8 w-[76px] items-center overflow-hidden rounded-lg border border-slate-300 bg-white">
                          <button type="button" aria-label="Decrease quantity" onClick={() => handleItemChange(item.id, 'qty', Math.max(1, Number(item.qty || 1) - 1))} className="flex h-full w-6 shrink-0 items-center justify-center text-slate-500 transition hover:bg-slate-100 active:scale-90">
                            <Minus size={12} />
                          </button>
                          <input
                            type="number"
                            min="1"
                            aria-label="Quantity"
                            className="min-w-0 w-full bg-transparent text-center text-[12px] font-black outline-none"
                            value={item.qty}
                            onChange={(e) => handleItemChange(item.id, 'qty', Number(e.target.value))}
                          />
                          <button type="button" aria-label="Increase quantity" onClick={() => handleItemChange(item.id, 'qty', Number(item.qty || 1) + 1)} className="flex h-full w-6 shrink-0 items-center justify-center text-slate-500 transition hover:bg-slate-100 active:scale-90">
                            <Plus size={12} />
                          </button>
                        </div>
                      </td>
                      <td className="px-1.5 py-1">
                        <select
                          aria-label="Status"
                          value={item.status}
                          onChange={(e) => handleItemChange(item.id, 'status', e.target.value)}
                          className={`h-8 w-full rounded-lg border px-2 text-[11px] font-black outline-none transition focus:ring-2 focus:ring-cyan-500/15 ${
                            item.status === 'Completed'
                              ? 'border-emerald-300 bg-emerald-50 text-emerald-700'
                              : 'border-amber-300 bg-amber-50 text-amber-700'
                          }`}
                        >
                          <option value="Completed">✓ Completed</option>
                          <option value="In Progress">◐ In Progress</option>
                        </select>
                      </td>
                      <td className="px-1.5 py-1 text-right text-[13px] font-black text-slate-900">
                        ₹{((Number(item.walletChg) + Number(item.srvChg)) * Number(item.qty)).toFixed(2)}
                      </td>
                      <td className="px-1.5 py-1 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="rounded-lg p-1.5 text-rose-500 transition hover:bg-rose-50 hover:text-rose-700 active:scale-90"
                          title="Remove item"
                          aria-label="Remove item"
                        >
                          <Trash2 size={14} />
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>

        <div className="grid grid-cols-1 gap-2 lg:grid-cols-12">
          {/* Payment */}
          <div className={`lg:col-span-7 ${activeTheme.cardBg} rounded-2xl border ${activeTheme.border} px-4 py-3 shadow-sm`}>
            <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-black text-slate-800">
              <span className="flex size-6 items-center justify-center rounded-lg bg-cyan-100 text-cyan-700"><CreditCard size={13} /></span>
              4 · Payment
            </h3>

            <div className="grid grid-cols-2 gap-2 xl:grid-cols-4">
              <div className="rounded-xl border border-indigo-200 bg-indigo-50/70 p-2">
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="se-gpay-input" className="text-[10px] font-black uppercase tracking-wider text-indigo-700">GPay / UPI ₹</label>
                  <span className="rounded bg-white px-1 text-[8px] font-mono font-bold text-slate-500">Alt+G</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <input
                    id="se-gpay-input"
                    type="number"
                    placeholder="0.00"
                    className="h-9 min-w-0 w-full rounded-lg border border-indigo-200 bg-white px-2 text-[14px] font-black text-slate-900 outline-none transition focus:border-indigo-400 focus:ring-2 focus:ring-indigo-500/15"
                    value={gpay === 0 ? '' : gpay}
                    onChange={(e) => setGpay(e.target.value === '' ? 0 : Number(e.target.value))}
                  />
                  <button
                    type="button"
                    onClick={() => { setIsModalGPayQr(true); setShowPaymentQRModal(true); }}
                    className="shrink-0 rounded-lg bg-indigo-600 p-2 text-white shadow-sm transition hover:bg-indigo-700 active:scale-90"
                    title="Show GPay QR for this amount"
                    aria-label="Show GPay QR for this amount"
                  >
                    <QrCode size={16} />
                  </button>
                </div>
              </div>

              <div className="rounded-xl border border-emerald-200 bg-emerald-50/70 p-2">
                <div className="mb-1 flex items-center justify-between">
                  <label htmlFor="se-cash-input" className="flex items-center gap-1 text-[10px] font-black uppercase tracking-wider text-emerald-700"><Banknote size={11} /> Cash ₹</label>
                  <span className="rounded bg-white px-1 text-[8px] font-mono font-bold text-slate-500">Alt+C</span>
                </div>
                <input
                  id="se-cash-input"
                  type="number"
                  placeholder="0.00"
                  className="h-9 w-full rounded-lg border border-emerald-200 bg-white px-2 text-[14px] font-black text-slate-900 outline-none transition focus:border-emerald-400 focus:ring-2 focus:ring-emerald-500/15"
                  value={cash === 0 ? '' : cash}
                  onChange={(e) => setCash(e.target.value === '' ? 0 : Number(e.target.value))}
                />
              </div>

              <div className="rounded-xl border border-slate-200 bg-white/85 p-2">
                <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-500">Total Paid</p>
                <p className="flex h-9 items-center text-[16px] font-black text-slate-900">₹{totalPaid.toFixed(2)}</p>
              </div>

              <div className={`rounded-xl border p-2 ${balance > 0 ? 'border-rose-200 bg-rose-50/80' : 'border-emerald-200 bg-emerald-50/80'}`}>
                <p className="mb-1 text-[10px] font-black uppercase tracking-wider text-slate-500">{balance > 0 ? 'Balance (Credit)' : 'Balance'}</p>
                <p className={`flex h-9 items-center text-[16px] font-black ${balance > 0 ? 'text-rose-600' : 'text-emerald-600'}`}>
                  ₹{balance.toFixed(2)}{balance <= 0 && totalAmount > 0 ? ' ✓' : ''}
                </p>
              </div>
            </div>

            <div className="mt-2 grid grid-cols-3 gap-2">
              <button
                type="button"
                onClick={handleSettleCash}
                className="se-shine rounded-xl bg-emerald-600 px-2 py-2.5 text-[11px] font-black text-white shadow-sm transition hover:bg-emerald-700 active:scale-95"
              >
                Settle Cash <span className="rounded bg-emerald-700 px-1 text-[8px] font-mono">F7</span>
              </button>
              <button
                type="button"
                onClick={() => { setCustomerPaidInput(''); setShowCalculator(true); }}
                className="se-shine rounded-xl bg-blue-600 px-2 py-2.5 text-[11px] font-black text-white shadow-sm transition hover:bg-blue-700 active:scale-95"
              >
                <Calculator size={12} className="mr-1 inline" /> Balance Calc
              </button>
              <button
                type="button"
                onClick={handleSaveBill}
                disabled={hasCompletedItems || isSubmitting}
                className={`rounded-xl px-2 py-2.5 text-[11px] font-black shadow-sm transition active:scale-95 ${hasCompletedItems ? 'cursor-not-allowed bg-slate-200 text-slate-400 shadow-none' : 'bg-amber-500 text-white hover:bg-amber-600'}`}
                title={hasCompletedItems ? 'Cannot save when status is Completed. Use Complete Bill.' : 'Save bill / payment later'}
              >
                Save · Pay Later <span className="rounded bg-amber-600 px-1 text-[8px] font-mono">F8</span>
              </button>
            </div>
          </div>

          {/* Summary */}
          <div className={`lg:col-span-5 ${activeTheme.cardBg} rounded-2xl border ${activeTheme.border} px-4 py-3 shadow-sm`}>
            <h3 className="mb-2 flex items-center gap-1.5 text-[13px] font-black text-slate-800">
              <span className="flex size-6 items-center justify-center rounded-lg bg-violet-100 text-violet-700"><Sparkles size={13} /></span>
              Bill Summary
            </h3>
            <div className="space-y-1 text-[12.5px]">
              <div className="flex justify-between font-medium text-slate-600"><span>Department Fee (wallet)</span><span className="font-bold text-slate-800">₹{totalWalletCharge.toFixed(2)}</span></div>
              <div className="flex justify-between font-medium text-slate-600"><span>Service Charge</span><span className="font-bold text-slate-800">₹{totalServiceCharge.toFixed(2)}</span></div>
              <div className="flex justify-between font-bold text-slate-800"><span>Bill Total</span><span>₹{billTotal.toFixed(2)}</span></div>
              {Number(previousBalance) > 0 && (
                <div className="flex justify-between font-medium text-slate-500"><span>Previous Balance</span><span>₹{Number(previousBalance).toFixed(2)}</span></div>
              )}
              <div className="flex justify-between font-medium text-slate-600"><span>Total Paid</span><span className="font-bold text-emerald-600">₹{totalPaid.toFixed(2)}</span></div>
              <div className="flex justify-between font-bold"><span className="text-slate-700">Balance</span><span className={balance > 0 ? 'text-rose-500' : 'text-emerald-600'}>₹{balance.toFixed(2)}</span></div>
            </div>
            <div className="mt-2 flex items-center justify-between rounded-xl bg-gradient-to-r from-indigo-600 to-blue-600 px-3.5 py-2 text-white shadow-md shadow-indigo-500/25">
              <span className="text-[11px] font-black uppercase tracking-widest text-indigo-100">Total Amount</span>
              <span className="text-[22px] font-black leading-none">₹{totalAmount.toFixed(2)}</span>
            </div>
          </div>
        </div>

        {/* Actions */}
        <div className="sticky bottom-2 z-20 flex flex-col gap-2 rounded-2xl border border-slate-200 bg-white/95 p-2.5 lg:static shadow-[0_12px_35px_rgba(15,23,42,0.14)] backdrop-blur sm:flex-row sm:items-center">
          <button
            type="button"
            onClick={handleCompleteBill}
            disabled={hasInProgressItems || isSubmitting}
            className={`se-shine flex items-center justify-center gap-1.5 rounded-xl px-6 py-3 text-[13px] font-black text-white shadow-md transition active:scale-95 sm:mr-auto ${showSuccessToast ? 'se-success-pop ' : ''}${hasInProgressItems ? 'cursor-not-allowed bg-slate-300 shadow-none' : 'bg-gradient-to-r from-emerald-600 to-teal-600 shadow-emerald-500/30 hover:-translate-y-0.5'}`}
            title={hasInProgressItems ? 'Cannot complete bill while items are In Progress. Use Save instead.' : 'Complete bill'}
          >
            <Check size={16} strokeWidth={3.5} /> Complete Bill <span className="rounded bg-black/20 px-1.5 py-0.5 text-[9px] font-mono">F9</span>
          </button>

          <button
            type="button"
            onClick={handlePrint}
            className="se-shine flex items-center justify-center gap-1.5 rounded-xl border border-slate-300 bg-white px-4 py-3 text-[12px] font-black text-slate-700 shadow-sm transition hover:bg-slate-50 active:scale-95"
          >
            <Printer size={14} /> Print Bill
          </button>

          <button
            type="button"
            onClick={() => { setIsModalGPayQr(true); setShowQRModal(true); }}
            className="se-shine flex items-center justify-center gap-1.5 rounded-xl border border-cyan-300 bg-cyan-50 px-4 py-3 text-[12px] font-black text-cyan-800 shadow-sm transition hover:bg-cyan-100 active:scale-95"
          >
            <QrCode size={14} /> GPay / WhatsApp QR
          </button>

          <button
            type="button"
            onClick={handleShare}
            className={`flex items-center justify-center gap-1.5 rounded-xl px-4 py-3 text-[12px] font-black shadow-sm transition active:scale-95 ${
              copiedKind === 'bill' ? 'bg-emerald-500 text-white' : 'border border-emerald-300 bg-emerald-50 text-emerald-800 hover:bg-emerald-100'
            }`}
            title="Copy bill image — paste it in the customer's WhatsApp chat"
          >
            {copiedKind === 'bill' ? <><Check size={14} strokeWidth={3.5} /> Copied! Paste in WhatsApp</> : <><Share2 size={14} /> Copy Bill for WhatsApp</>}
          </button>

          <button
            type="button"
            onClick={handleClearForm}
            className="se-shine flex items-center justify-center gap-1.5 rounded-xl border border-rose-300 bg-rose-50 px-4 py-3 text-[12px] font-black text-rose-700 shadow-sm transition hover:bg-rose-100 active:scale-95"
          >
            <Trash2 size={14} /> Clear <span className="rounded bg-rose-100 px-1 text-[8px] font-mono">F10</span>
          </button>
        </div>
      </div>
    </>
  );
}

function ServiceEntryPage() {
  return (
    <Suspense fallback={<div className="p-6 text-center text-slate-500">Loading form...</div>}>
      <ServiceEntryForm />
    </Suspense>
  );
}

export default ServiceEntryPage;