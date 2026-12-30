import { WorkItem } from "./types";

const STORAGE_KEY = "work_status_items";

export function getWorks(): WorkItem[] {
  if (typeof window === "undefined") return [];
  try {
    const parsed = JSON.parse(localStorage.getItem(STORAGE_KEY) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

export function saveWorks(items: WorkItem[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(items));
    return;
  } catch {
    // Receipt photos are data URLs and can exhaust localStorage.
    // Retry keeping the newest receipt, then without any receipts —
    // the detected name/mobile/reference list must never be lost.
    try {
      const trimmed = items.map((item, index) =>
        index === 0 ? item : { ...item, receiptUrl: "" }
      );
      localStorage.setItem(STORAGE_KEY, JSON.stringify(trimmed));
      return;
    } catch {
      const bare = items.map((item) => ({ ...item, receiptUrl: "" }));
      localStorage.setItem(STORAGE_KEY, JSON.stringify(bare));
    }
  }
}

const sameWork = (a: WorkItem, b: WorkItem) => {
  const refA = String(a.reference || "").trim().toUpperCase();
  const refB = String(b.reference || "").trim().toUpperCase();
  if (refA && refB && refA !== "N/A" && refA === refB) return true;
  return Boolean(
    a.phone && b.phone && a.phone === b.phone &&
    a.name && b.name &&
    a.name.trim().toLowerCase() === b.name.trim().toLowerCase() &&
    (a.service || "") === (b.service || "")
  );
};

/** Adds a work, or updates the existing entry for the same
    application/reference instead of creating a duplicate. */
export function addWork(item: WorkItem): { work: WorkItem; created: boolean } {
  const items = getWorks();
  const work: WorkItem = {
    ...item,
    addedBy: item.addedBy || item.staff || "",
    receiptUrl: item.receiptUrl || "",
    receiptType: item.receiptType || "image",
  };
  const existingIndex = items.findIndex((x) => sameWork(x, work));
  if (existingIndex >= 0) {
    const existing = items[existingIndex];
    const merged: WorkItem = {
      ...existing,
      ...work,
      id: existing.id,
      status: existing.status,
      name: work.name || existing.name,
      phone: work.phone || existing.phone,
      reference: work.reference || existing.reference,
      date: work.date || existing.date,
      receiptUrl: work.receiptUrl || existing.receiptUrl || "",
    };
    items.splice(existingIndex, 1);
    items.unshift(merged);
    saveWorks(items);
    return { work: merged, created: false };
  }
  items.unshift(work);
  saveWorks(items);
  return { work, created: true };
}

export function deleteWork(id: string) {
  saveWorks(getWorks().filter((x) => x.id !== id));
}

export function updateWork(item: WorkItem) {
  saveWorks(getWorks().map((x) => (x.id === item.id ? item : x)));
}
