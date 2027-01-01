"use client";

import { confirmPopup } from "@/lib/components/AppPopup";
import React, { useState, useEffect, useRef } from "react";
import { Search, Calendar, Plus, Pencil, Trash2, Receipt, X, Wallet, RefreshCw } from "lucide-react";
import { loadExpenseWallets, pickExpenseWallets, formatINR } from "@/app/dashboard/lib/untouchedHelpers";
import DataTable from "@/app/components/DataTable";

interface ExpenseItem {
  id: string;
  date: string; // YYYY-MM-DD
  category: string;
  description: string;
  amount: number;
  walletId?: string;
  walletName?: string;
}

interface WalletItem {
  id: string;
  name: string;
  currentBalance: number;
}

const EXPENSE_CATEGORY_SUGGESTIONS = [
  "Tea",
  "A4",
  "Electricity Bill",
  "Rent",
  "Owner Expense",
  "Stationery",
  "Internet Bill",
  "Maintenance",
  "Staff Salary",
  "Office Expense",
];

const getCurrentMonth = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}`;
};

const getToday = () => {
  const now = new Date();
  return `${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, "0")}-${String(now.getDate()).padStart(2, "0")}`;
};

export default function ExpensesPage() {
  const [expenses, setExpenses] = useState<ExpenseItem[]>([]);
  const [isMounted, setIsMounted] = useState(false);
  const [searchTerm, setSearchTerm] = useState("");
  const [selectedYear, setSelectedYear] = useState("");
  const [selectedMonth, setSelectedMonth] = useState("");
  const [filterMode, setFilterMode] = useState<"today" | "month" | "range">("today");
  const [dateFrom, setDateFrom] = useState(getToday());
  const [dateTo, setDateTo] = useState(getToday());

  // Modals state
  const [showAddModal, setShowAddModal] = useState(false);
  const [editingExpense, setEditingExpense] = useState<ExpenseItem | null>(null);

  // Form inputs
  const [formDate, setFormDate] = useState(getToday());
  const [formCategory, setFormCategory] = useState("");
  const [formDescription, setFormDescription] = useState("");
  const [formAmount, setFormAmount] = useState("");
  const [wallets, setWallets] = useState<WalletItem[]>([]);
  const [formWalletId, setFormWalletId] = useState("");

  const [walletsLoading, setWalletsLoading] = useState(false);
  // Wallet list fix: renamed Cash/Bank wallets still show, and a computer
  // with no cached wallets falls back to the central shared store.
  const refreshWallets = async () => {
    setWalletsLoading(true);
    try {
      setWallets((await loadExpenseWallets()) as WalletItem[]);
    } finally {
      setWalletsLoading(false);
    }
  };

  useEffect(() => {
    setIsMounted(true);
    const currentDate = new Date();
    setSelectedYear(String(currentDate.getFullYear()));
    setSelectedMonth(String(currentDate.getMonth() + 1).padStart(2, "0"));
    void refreshWallets();

    const handleStorage = () => void refreshWallets();
    window.addEventListener("storage", handleStorage);

    const saved = localStorage.getItem("expensesData");
    if (saved) {
      try {
        const parsed = JSON.parse(saved);
        setExpenses(Array.isArray(parsed) ? parsed : []);
      } catch {
        setExpenses([]);
      }
    } else {
      // No fake seed expenses: a fresh computer starts empty.
      setExpenses([]);
    }

    return () => window.removeEventListener("storage", handleStorage);
  }, []);

  const saveExpensesToStorage = (data: ExpenseItem[]) => {
    setExpenses(data);
    localStorage.setItem("expensesData", JSON.stringify(data));
  };

  const resetForm = () => {
    setFormDate(getToday());
    setFormCategory("");
    setFormDescription("");
    setFormAmount("");
    setFormWalletId("");
    setEditingExpense(null);
    setShowAddModal(false);
  };

  // Add / Edit Expense
  const submitLockRef = useRef(0);
  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    // Double-submit guard: a fast double click must not deduct twice.
    if (Date.now() - submitLockRef.current < 1000) return;
    submitLockRef.current = Date.now();
    if (!formCategory.trim() || !formAmount || !formWalletId) return;

    const parsedAmount = parseFloat(formAmount) || 0;
    if (parsedAmount <= 0) return;

    try {
      const storedWallets = JSON.parse(localStorage.getItem("managedWallets") || "[]");
      const storedTransactions = JSON.parse(localStorage.getItem("walletTransactions") || "[]");
      const walletList: WalletItem[] = Array.isArray(storedWallets) ? storedWallets : [];
      const transactionList: any[] = Array.isArray(storedTransactions) ? storedTransactions : [];
      const selectedWallet = walletList.find((wallet) => String(wallet.id) === String(formWalletId));

      if (!selectedWallet) return;

      if (editingExpense) {
        const oldWallet = walletList.find(
          (wallet) =>
            String(wallet.id) === String(editingExpense.walletId) ||
            (editingExpense.walletName &&
              wallet.name.trim().toLowerCase() === editingExpense.walletName.trim().toLowerCase())
        );

        // Reverse the previous expense from its old wallet first.
        if (oldWallet && editingExpense.walletId) {
          oldWallet.currentBalance = Number(
            (Number(oldWallet.currentBalance || 0) + Number(editingExpense.amount || 0)).toFixed(2)
          );
        }

        selectedWallet.currentBalance = Number(
          (Number(selectedWallet.currentBalance || 0) - parsedAmount).toFixed(2)
        );

        const updated = expenses.map((item) =>
          item.id === editingExpense.id
            ? {
                ...item,
                date: formDate,
                category: formCategory.trim(),
                description: formDescription.trim() || "-",
                amount: parsedAmount,
                walletId: selectedWallet.id,
                walletName: selectedWallet.name,
              }
            : item
        );

        const remainingTransactions = transactionList.filter(
          (tx: any) => String(tx.expenseId || "") !== String(editingExpense.id)
        );

        remainingTransactions.unshift({
          id: "TX-EXP-" + Date.now(),
          expenseId: editingExpense.id,
          walletId: selectedWallet.id,
          walletName: selectedWallet.name,
          type: "OUT",
          amount: parsedAmount,
          balanceAfter: selectedWallet.currentBalance,
          description: `Expense: ${formCategory.trim()}`,
          staffName: (() => { try { return JSON.parse(localStorage.getItem("loggedInUser") || "{}").username || "Admin"; } catch { return "Admin"; } })(),
          date: formDate,
          dateTime: new Date().toLocaleString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          }),
          wallet: selectedWallet.name,
        });

        localStorage.setItem("managedWallets", JSON.stringify(walletList));
        localStorage.setItem("walletTransactions", JSON.stringify(remainingTransactions));
        saveExpensesToStorage(updated);
      } else {
        selectedWallet.currentBalance = Number(
          (Number(selectedWallet.currentBalance || 0) - parsedAmount).toFixed(2)
        );

        const newExpenseId = "EXP-" + Date.now();
        const newExpense: ExpenseItem = {
          id: newExpenseId,
          date: formDate,
          category: formCategory.trim(),
          description: formDescription.trim() || "-",
          amount: parsedAmount,
          walletId: selectedWallet.id,
          walletName: selectedWallet.name,
        };

        transactionList.unshift({
          id: "TX-EXP-" + Date.now(),
          expenseId: newExpenseId,
          walletId: selectedWallet.id,
          walletName: selectedWallet.name,
          type: "OUT",
          amount: parsedAmount,
          balanceAfter: selectedWallet.currentBalance,
          description: `Expense: ${formCategory.trim()}`,
          staffName: (() => { try { return JSON.parse(localStorage.getItem("loggedInUser") || "{}").username || "Admin"; } catch { return "Admin"; } })(),
          date: formDate,
          dateTime: new Date().toLocaleString("en-GB", {
            day: "2-digit",
            month: "short",
            year: "numeric",
            hour: "2-digit",
            minute: "2-digit",
            hour12: true,
          }),
          wallet: selectedWallet.name,
        });

        localStorage.setItem("managedWallets", JSON.stringify(walletList));
        localStorage.setItem("walletTransactions", JSON.stringify(transactionList));
        saveExpensesToStorage([newExpense, ...expenses]);
      }

      setWallets(
pickExpenseWallets(walletList) as WalletItem[]
      );
    } catch (error) {
      console.error("Error saving expense and updating wallet:", error);
      return;
    }

    resetForm();
  };

  // Edit action
  const handleEdit = (item: ExpenseItem) => {
    void refreshWallets();
    setEditingExpense(item);
    setFormDate(item.date);
    setFormCategory(item.category);
    setFormDescription(item.description === "-" ? "" : item.description);
    setFormAmount(item.amount.toString());
    const matchingWallet = wallets.find(
      (wallet) =>
        String(wallet.id) === String(item.walletId) ||
        (item.walletName &&
          wallet.name.trim().toLowerCase() === item.walletName.trim().toLowerCase())
    );
    setFormWalletId(matchingWallet?.id || "");
    setShowAddModal(true);
  };

  // Delete action
  const handleDelete = async (id: string) => {
    if (await confirmPopup("Are you sure you want to delete this expense entry?")) {
      const item = expenses.find((expense) => expense.id === id);

      try {
        if (item?.walletId) {
          const storedWallets = JSON.parse(localStorage.getItem("managedWallets") || "[]");
          const storedTransactions = JSON.parse(localStorage.getItem("walletTransactions") || "[]");
          const walletList: WalletItem[] = Array.isArray(storedWallets) ? storedWallets : [];
          const transactionList: any[] = Array.isArray(storedTransactions) ? storedTransactions : [];

          const wallet = walletList.find(
            (entry) =>
              String(entry.id) === String(item.walletId) ||
              (item.walletName &&
                entry.name.trim().toLowerCase() === item.walletName.trim().toLowerCase())
          );

          if (wallet) {
            wallet.currentBalance = Number(
              (Number(wallet.currentBalance || 0) + Number(item.amount || 0)).toFixed(2)
            );
          }

          const remainingTransactions = transactionList.filter(
            (tx: any) => String(tx.expenseId || "") !== String(id)
          );

          localStorage.setItem("managedWallets", JSON.stringify(walletList));
          localStorage.setItem("walletTransactions", JSON.stringify(remainingTransactions));
          setWallets(
pickExpenseWallets(walletList) as WalletItem[]
          );
        }
      } catch (error) {
        console.error("Error restoring wallet balance after expense deletion:", error);
      }

      const updated = expenses.filter((item) => item.id !== id);
      saveExpensesToStorage(updated);
    }
  };

  // Filter Logic
  const filteredExpenses = expenses.filter((item) => {
    const matchesSearch =
      item.category.toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.description.toLowerCase().includes(searchTerm.toLowerCase()) ||
      (item.walletName || "").toLowerCase().includes(searchTerm.toLowerCase()) ||
      item.date.includes(searchTerm);

    let matchesDate = true;

    if (filterMode === "today") {
      matchesDate = item.date === getToday();
    } else if (filterMode === "month") {
      const selectedYearMonth = selectedYear && selectedMonth
        ? `${selectedYear}-${selectedMonth}`
        : "";
      matchesDate = selectedYearMonth ? item.date.startsWith(selectedYearMonth) : true;
    } else if (filterMode === "range") {
      matchesDate =
        (!dateFrom || item.date >= dateFrom) &&
        (!dateTo || item.date <= dateTo);
    }

    return matchesSearch && matchesDate;
  });

  // Calculate Total Amount for the currently selected date period.
  const totalExpensesAmount = filteredExpenses.reduce(
    (sum, item) => sum + item.amount,
    0
  );

  if (!isMounted) return null;

  return (
    <div className="luxury-portal tool-page-rise staff-fill mx-auto w-full max-w-[1500px] select-none space-y-5 p-4 font-sans sm:p-5 lg:p-6">
      
      {/* Top Header Label */}
      <h1 className="text-2xl font-black tracking-tight text-slate-900 sm:text-3xl">Expenses</h1>

      {/* Main Purple Banner */}
      <div className="relative flex flex-col items-start justify-between gap-6 overflow-hidden rounded-[30px] border border-cyan-400/20 bg-gradient-to-br from-slate-950 via-blue-950 to-slate-900 p-6 text-white shadow-[0_22px_55px_rgba(15,23,42,0.2)] md:flex-row md:items-center sm:p-8">
        <div>
          <p className="text-[10px] font-black uppercase tracking-[0.18em] text-cyan-200">
            {filterMode === "today"
              ? `TODAY'S EXPENSES (${new Date(getToday()).toLocaleDateString("en-US", {
                  day: "2-digit",
                  month: "short",
                  year: "numeric",
                }).toUpperCase()})`
              : filterMode === "month"
              ? `TOTAL EXPENSES (${selectedYear && selectedMonth
                  ? new Date(
                      `${selectedYear}-${selectedMonth}-01`
                    ).toLocaleDateString("en-US", {
                      month: "long",
                      year: "numeric",
                    }).toUpperCase()
                  : "ALL TIME"})`
              : `EXPENSES (${dateFrom || "START"} → ${dateTo || "END"})`}
          </p>
          <h2 className="mt-2 text-4xl font-black tracking-tight sm:text-5xl">
            ₹{totalExpensesAmount.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
          </h2>
        </div>

        {/* Records Count Badge */}
        <div className="flex items-center gap-4 rounded-2xl border border-white/10 bg-white/10 px-5 py-4 backdrop-blur-xl">
          <div className="rounded-xl border border-white/10 bg-white/10 p-2.5">
            <Receipt className="w-6 h-6 text-white" />
          </div>
          <div>
            <span className="text-2xl font-extrabold leading-none block">
              {filteredExpenses.length}
            </span>
            <span className="text-[10px] font-black uppercase tracking-wider text-cyan-200">
              RECORDS FOUND
            </span>
          </div>
        </div>
      </div>

      {/* Filter and Search Bar Row */}
      <div className="flex flex-col items-start justify-between gap-4 pt-1 md:flex-row md:items-center">
        <h3 className="self-start text-lg font-black tracking-tight text-slate-800 md:self-auto">
          Recent Transactions
        </h3>

        <div className="flex flex-wrap items-center gap-3 w-full md:w-auto">
          {/* Date Filter */}
          <div className="flex flex-wrap items-center gap-2 rounded-2xl border border-slate-200 bg-white p-1.5 shadow-sm">
            <button
              type="button"
              onClick={() => {
                setFilterMode("today");
                setDateFrom(getToday());
                setDateTo(getToday());
              }}
              className={`rounded-xl px-3 py-2 text-[11px] font-black transition ${
                filterMode === "today"
                  ? "bg-cyan-600 text-white shadow-sm"
                  : "text-slate-500 hover:bg-slate-50"
              }`}
            >
              Today
            </button>

            <button
              type="button"
              onClick={() => setFilterMode("month")}
              className={`rounded-xl px-3 py-2 text-[11px] font-black transition ${
                filterMode === "month"
                  ? "bg-cyan-600 text-white shadow-sm"
                  : "text-slate-500 hover:bg-slate-50"
              }`}
            >
              Month
            </button>

            <button
              type="button"
              onClick={() => setFilterMode("range")}
              className={`rounded-xl px-3 py-2 text-[11px] font-black transition ${
                filterMode === "range"
                  ? "bg-cyan-600 text-white shadow-sm"
                  : "text-slate-500 hover:bg-slate-50"
              }`}
            >
              Date Range
            </button>
          </div>

          {filterMode === "month" && (
            <div className="flex flex-wrap items-center gap-2">
              {/* Year selector - generated dynamically, so no yearly code update is needed */}
              <div className="relative flex items-center rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm transition-all hover:border-cyan-200 focus-within:border-cyan-400 focus-within:ring-4 focus-within:ring-cyan-500/10">
                <Calendar className="mr-2 h-4 w-4 flex-shrink-0 text-slate-400" />
                <select
                  aria-label="Select year"
                  className="cursor-pointer bg-transparent text-xs font-semibold text-slate-600 outline-none"
                  value={selectedYear}
                  onChange={(e) => setSelectedYear(e.target.value)}
                >
                  {(() => {
                    const years = expenses
                      .map((item) => Number(item.date.slice(0, 4)))
                      .filter((y) => Number.isInteger(y) && y > 2000);
                    const startYear = Math.min(
                      new Date().getFullYear(),
                      ...(years.length ? years : [new Date().getFullYear()])
                    );
                    const endYear = Math.max(new Date().getFullYear(), startYear);
                    return Array.from(
                      { length: endYear - startYear + 1 },
                      (_, index) => {
                        const year = startYear + index;
                        return (
                          <option key={year} value={String(year)}>
                            {year}
                          </option>
                        );
                      }
                    );
                  })()}
                </select>
              </div>

              {/* Month selector - independent of the selected year */}
              <div className="relative flex items-center rounded-2xl border border-slate-200 bg-white px-4 py-3 shadow-sm transition-all hover:border-cyan-200 focus-within:border-cyan-400 focus-within:ring-4 focus-within:ring-cyan-500/10">
                <select
                  aria-label="Select month"
                  className="cursor-pointer bg-transparent text-xs font-semibold text-slate-600 outline-none"
                  value={selectedMonth}
                  onChange={(e) => setSelectedMonth(e.target.value)}
                >
                  {Array.from({ length: 12 }, (_, index) => {
                    const monthNumber = String(index + 1).padStart(2, "0");
                    const label = new Date(
                      2000,
                      index,
                      1
                    ).toLocaleDateString("en-US", {
                      month: "long",
                    });

                    return (
                      <option key={monthNumber} value={monthNumber}>
                        {label}
                      </option>
                    );
                  })}
                </select>
              </div>
            </div>
          )}

          {filterMode === "range" && (
            <div className="flex flex-wrap items-center gap-2">
              <div className="relative flex items-center rounded-2xl border border-slate-200 bg-white px-3 py-3 shadow-sm">
                <span className="mr-2 text-[10px] font-black uppercase text-slate-400">
                  From
                </span>
                <input
                  type="date"
                  className="cursor-pointer bg-transparent text-xs font-semibold text-slate-600 outline-none"
                  value={dateFrom}
                  onChange={(e) => setDateFrom(e.target.value)}
                />
              </div>

              <div className="relative flex items-center rounded-2xl border border-slate-200 bg-white px-3 py-3 shadow-sm">
                <span className="mr-2 text-[10px] font-black uppercase text-slate-400">
                  To
                </span>
                <input
                  type="date"
                  className="cursor-pointer bg-transparent text-xs font-semibold text-slate-600 outline-none"
                  value={dateTo}
                  min={dateFrom || undefined}
                  onChange={(e) => setDateTo(e.target.value)}
                />
              </div>
            </div>
          )}

          {/* Search Box */}
          <div className="relative flex-1 md:w-80">
            <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400 w-4 h-4" />
            <input
              type="text"
              placeholder="Search by category, description, or date..."
              className="w-full rounded-2xl border border-slate-200 bg-white py-3 pl-11 pr-4 text-xs font-semibold text-slate-700 shadow-sm outline-none transition-all placeholder:text-slate-400 focus:border-cyan-400 focus:ring-4 focus:ring-cyan-500/10"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
            />
          </div>
        </div>
      </div>

      {/* Table Section */}
      <div className="staff-fill-main overflow-hidden rounded-3xl border border-slate-200/80 bg-white/95 shadow-[0_12px_35px_rgba(15,23,42,0.06)] backdrop-blur-xl">
        <DataTable
          rows={filteredExpenses}
          rowKey={(item) => item.id}
          storageKey="expenses"
          emptyText="No expense records found"
          pageSize={50}
          minTableWidth={820}
          groupOptions={[
            { key: "category", label: "Category", value: (i) => i.category || "—" },
            { key: "wallet", label: "Wallet", value: (i) => i.walletName || "—" },
            { key: "month", label: "Month", value: (i) => (i.date || "").slice(0, 7) || "—" },
            { key: "date", label: "Date", value: (i) => i.date || "—" },
          ]}
          columns={[
            { key: "date", label: "DATE", sortable: true, sortValue: (i) => i.date,
              render: (item) => <span className="font-medium text-slate-700">{item.date}</span> },
            { key: "category", label: "CATEGORY", sortable: true, sortValue: (i) => i.category,
              render: (item) => (
                <span className="rounded-full border border-cyan-100 bg-cyan-50 px-3 py-1 text-[10px] font-black uppercase tracking-wide text-cyan-700">
                  {item.category}
                </span>
              ) },
            { key: "description", label: "DESCRIPTION", sortable: true, sortValue: (i) => i.description,
              render: (item) => <span className="font-medium text-slate-500">{item.description}</span> },
            { key: "wallet", label: "WALLET", sortable: true, sortValue: (i) => i.walletName || "",
              render: (item) => <span className="font-bold text-slate-500">{item.walletName || "—"}</span> },
            { key: "amount", label: "AMOUNT", align: "right", sortable: true, sortValue: (i) => i.amount,
              total: (i) => i.amount,
              render: (item) => (
                <span className="text-sm font-black text-slate-800">
                  ₹{item.amount.toLocaleString("en-IN", { minimumFractionDigits: 2 })}
                </span>
              ) },
            { key: "actions", label: "ACTIONS", align: "right", hideable: false,
              render: (item) => (
                <span className="flex items-center justify-end gap-2" onClick={(e) => e.stopPropagation()}>
                  <button
                    onClick={() => handleEdit(item)}
                    className="rounded-xl p-2 text-cyan-600 transition-all hover:bg-cyan-50 hover:text-cyan-700"
                    title="Edit"
                  >
                    <Pencil size={15} />
                  </button>
                  <button
                    onClick={() => handleDelete(item.id)}
                    className="rounded-xl p-2 text-rose-500 transition-all hover:bg-rose-50 hover:text-rose-700"
                    title="Delete"
                  >
                    <Trash2 size={15} />
                  </button>
                </span>
              ) },
          ]}
        />
      </div>

      {/* Floating Action Button (+ Add Expense) */}
      <button
        onClick={() => {
          resetForm();
          void refreshWallets();
          setShowAddModal(true);
        }}
        title="Add Expense"
        aria-label="Add Expense"
        className="fixed bottom-5 right-5 z-40 flex h-14 w-14 items-center justify-center rounded-2xl bg-gradient-to-br from-cyan-500 to-blue-600 p-4 text-white shadow-[0_15px_35px_rgba(6,182,212,0.28)] transition-all hover:-translate-y-1 hover:shadow-[0_20px_45px_rgba(37,99,235,0.3)] active:scale-95"
      >
        <Plus size={26} />
      </button>

      {/* Add / Edit Expense Modal */}
      {showAddModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-950/60 p-4 backdrop-blur-md">
          <form
            onSubmit={handleSubmit}
            className="tool-page-rise max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-[28px] border border-white/80 bg-white/95 shadow-[0_30px_80px_rgba(15,23,42,0.25)] backdrop-blur-2xl"
          >
            <div className="relative overflow-hidden bg-gradient-to-br from-slate-950 via-blue-950 to-cyan-900 px-6 py-5 text-white">
              <div className="flex items-center justify-between">
                <div className="flex items-center gap-3">
                  <span className="rounded-2xl border border-white/10 bg-white/10 p-2.5">
                    <Receipt size={20} />
                  </span>
                  <div>
                    <h3 className="text-base font-black tracking-tight">
                      {editingExpense ? "Edit Expense" : "Add New Expense"}
                    </h3>
                    <p className="text-[11px] font-medium text-cyan-200/80">
                      Amount is deducted from the selected wallet
                    </p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={resetForm}
                  aria-label="Close"
                  className="rounded-xl bg-white/10 p-1.5 text-white/80 transition hover:bg-white/20 hover:text-white"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            <div className="space-y-5 p-6">
              <div className="grid grid-cols-2 gap-3">
                <div>
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Date *</label>
                  <input
                    type="date"
                    required
                    className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-bold outline-none transition-all focus:border-cyan-400 focus:bg-white focus:ring-4 focus:ring-cyan-500/10"
                    value={formDate}
                    onChange={(e) => setFormDate(e.target.value)}
                  />
                </div>
                <div>
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Amount (₹) *</label>
                  <input
                    type="number"
                    step="any"
                    min="0.01"
                    required
                    placeholder="0.00"
                    className="mt-1.5 w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-base font-black outline-none transition-all focus:border-cyan-400 focus:bg-white focus:ring-4 focus:ring-cyan-500/10"
                    value={formAmount}
                    onChange={(e) => setFormAmount(e.target.value)}
                  />
                </div>
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Category *</label>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {Array.from(new Set([
                    ...EXPENSE_CATEGORY_SUGGESTIONS,
                    ...expenses.map((e) => e.category.trim()).filter(Boolean),
                  ])).slice(0, 18).map((category) => {
                    const active = formCategory.trim().toLowerCase() === category.toLowerCase();
                    return (
                      <button
                        key={category}
                        type="button"
                        onClick={() => setFormCategory(category)}
                        className={`rounded-full px-3 py-1.5 text-[11px] font-black transition-all ${
                          active
                            ? "bg-gradient-to-r from-cyan-600 to-blue-600 text-white shadow-md shadow-cyan-500/25"
                            : "border border-slate-200 bg-slate-50 text-slate-600 hover:border-cyan-300 hover:bg-cyan-50 hover:text-cyan-700"
                        }`}
                      >
                        {category}
                      </button>
                    );
                  })}
                </div>
                <input
                  type="text"
                  required
                  placeholder="Or type a new category — it will appear above next time"
                  className="mt-2.5 w-full rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-bold outline-none transition-all focus:border-cyan-400 focus:bg-white focus:ring-4 focus:ring-cyan-500/10"
                  value={formCategory}
                  onChange={(e) => setFormCategory(e.target.value)}
                />
              </div>

              <div>
                <div className="flex items-center justify-between">
                  <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Wallet *</label>
                  <button
                    type="button"
                    onClick={() => void refreshWallets()}
                    className="inline-flex items-center gap-1 text-[11px] font-black text-cyan-700 transition hover:text-cyan-900"
                  >
                    <RefreshCw size={12} className={walletsLoading ? "animate-spin" : ""} />
                    Refresh wallets
                  </button>
                </div>
                {wallets.length === 0 ? (
                  <div className="mt-2 rounded-2xl border border-dashed border-amber-300 bg-amber-50 p-4 text-center">
                    <Wallet className="mx-auto text-amber-500" size={22} />
                    <p className="mt-1.5 text-xs font-bold text-amber-800">
                      {walletsLoading ? "Loading wallets..." : "No wallet found on this computer."}
                    </p>
                    <p className="mt-0.5 text-[11px] font-medium text-amber-700">
                      Open Wallet Management once (or Service Entry) so wallets load, then tap Refresh wallets.
                    </p>
                  </div>
                ) : (
                  <div className="mt-2 grid grid-cols-2 gap-2">
                    {wallets.map((wallet) => {
                      const active = String(formWalletId) === String(wallet.id);
                      return (
                        <button
                          key={wallet.id}
                          type="button"
                          onClick={() => setFormWalletId(String(wallet.id))}
                          className={`rounded-2xl border p-3 text-left transition-all ${
                            active
                              ? "border-cyan-500 bg-gradient-to-br from-cyan-50 to-blue-50 shadow-md shadow-cyan-500/15 ring-2 ring-cyan-500/30"
                              : "border-slate-200 bg-slate-50/70 hover:border-cyan-300 hover:bg-cyan-50/50"
                          }`}
                        >
                          <span className="flex items-center gap-1.5 text-xs font-black text-slate-800">
                            <Wallet size={14} className={active ? "text-cyan-600" : "text-slate-400"} />
                            {wallet.name}
                          </span>
                          <span className="mt-1 block text-[11px] font-bold text-slate-500">
                            Balance {formatINR(wallet.currentBalance)}
                          </span>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>

              <div>
                <label className="text-[11px] font-black uppercase tracking-wider text-slate-500">Description</label>
                <textarea
                  rows={2}
                  placeholder="Optional note or reason"
                  className="mt-1.5 w-full resize-none rounded-2xl border border-slate-200 bg-slate-50/70 p-3 text-xs font-bold outline-none transition-all focus:border-cyan-400 focus:bg-white focus:ring-4 focus:ring-cyan-500/10"
                  value={formDescription}
                  onChange={(e) => setFormDescription(e.target.value)}
                />
              </div>

              <div className="flex justify-end gap-2 border-t border-slate-100 pt-4">
                <button
                  type="button"
                  onClick={resetForm}
                  className="rounded-xl px-4 py-2.5 text-xs font-black text-slate-500 transition hover:bg-slate-100"
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={!formWalletId}
                  className="rounded-xl bg-gradient-to-r from-cyan-600 to-blue-600 px-6 py-2.5 text-xs font-black text-white shadow-lg shadow-cyan-500/20 transition-all hover:-translate-y-0.5 hover:shadow-xl disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {editingExpense ? "Update Expense" : "Save Expense"}
                </button>
              </div>
            </div>
          </form>
        </div>
      )}
    </div>
  );
}