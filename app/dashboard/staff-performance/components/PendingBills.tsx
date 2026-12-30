"use client";

import React from "react";
import { FileText } from "lucide-react";

import { PendingBill } from "../types";
import DataTable from "@/app/components/DataTable";

interface PendingBillsProps {
  bills: PendingBill[];
  selectedStaff: string;
  searchQuery: string;
}

export default function PendingBills({
  bills,
  selectedStaff,
  searchQuery,
}: PendingBillsProps) {

  const filteredPendingBills = bills.filter(
    (bill) => {

      const normalizeStaff = (name?: string) =>
        String(name || "").trim().replace(/\s+/g, " ").toLowerCase();
      const matchesStaff =
        selectedStaff === "All" ||
        normalizeStaff(bill.staffName) === normalizeStaff(selectedStaff);

      const matchesSearch =
        bill.customerName
          ?.toLowerCase()
          .includes(searchQuery.toLowerCase()) ||
        bill.phone
          ?.toLowerCase()
          .includes(searchQuery.toLowerCase());

      return matchesStaff && matchesSearch;
    }
  );

  const pendingTotal = filteredPendingBills.reduce(
    (sum, bill) => sum + Number(bill.totalAmount || 0),
    0
  );

  if (filteredPendingBills.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">

        <div className="text-center py-12 text-slate-400">

          <FileText
            size={40}
            className="mx-auto mb-2 opacity-40"
          />

          <p className="text-sm font-semibold">
            No pending bills found.
          </p>
          <p className="mt-1 text-xs font-medium">
            All credit is collected for this selection. 🎉
          </p>

        </div>

      </div>
    );
  }

  return (

    <div className="bg-white rounded-2xl border border-slate-200 overflow-hidden shadow-sm">

      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-amber-200/70 bg-amber-50/70 px-4 py-3">
        <span className="text-sm font-extrabold text-amber-800">
          {filteredPendingBills.length} pending{" "}
          {filteredPendingBills.length === 1 ? "bill" : "bills"} to collect
        </span>
        <span className="rounded-full bg-amber-500/15 px-3.5 py-1.5 text-sm font-black tabular-nums text-amber-800">
          Total ₹{pendingTotal.toLocaleString("en-IN", { minimumFractionDigits: 2, maximumFractionDigits: 2 })}
        </span>
      </div>

      <DataTable
        rows={filteredPendingBills}
        rowKey={(bill) => String(bill.id)}
        storageKey="staff-performance-pending-bills"
        totalLabel="Total"
        emptyText="No pending bills found."
        groupOptions={[
          { key: "staff", label: "Staff", value: (bill) => bill.staffName || "Admin User" },
          {
            key: "date", label: "Date",
            value: (bill) =>
              new Date(bill.timestamp).toLocaleString("en-GB", {
                day: "2-digit", month: "short", year: "numeric",
              }),
          },
        ]}
        columns={[
          {
            key: "date", label: "Date / Time", group: "Bill Details", sortable: true,
            sortValue: (bill) => {
              const t = new Date(bill.timestamp).getTime();
              return Number.isNaN(t) ? 0 : t;
            },
            render: (bill) => (
              <span className="text-xs font-mono text-slate-500">
                {new Date(bill.timestamp).toLocaleString("en-GB", {
                  day: "2-digit", month: "short", year: "numeric",
                })}
              </span>
            ),
          },
          {
            key: "staff", label: "Staff Name", group: "Bill Details", sortable: true,
            sortValue: (bill) => bill.staffName || "Admin User",
            render: (bill) => (
              <span className="bg-indigo-50 px-2.5 py-1 rounded-lg text-xs font-bold text-indigo-600">
                {bill.staffName || "Admin User"}
              </span>
            ),
          },
          {
            key: "customer", label: "Customer Name", group: "Bill Details", sortable: true,
            sortValue: (bill) => bill.customerName || "Customer",
            render: (bill) => <span className="font-medium">{bill.customerName || "Customer"}</span>,
          },
          {
            key: "phone", label: "Phone", group: "Bill Details",
            render: (bill) => <span className="text-xs font-mono">{bill.phone || "N/A"}</span>,
          },
          {
            key: "amount", label: "Amount", group: "Payment", align: "right", sortable: true,
            sortValue: (bill) => Number(bill.totalAmount || 0),
            total: (bill) => Number(bill.totalAmount || 0),
            totalFormat: (value) => `₹${value.toFixed(2)}`,
            render: (bill) => (
              <span className="font-black text-slate-900">₹{Number(bill.totalAmount || 0).toFixed(2)}</span>
            ),
          },
          {
            key: "status", label: "Status", group: "Payment", align: "center",
            render: () => (
              <span className="bg-amber-50 text-amber-700 px-2.5 py-1 rounded-full text-[10px] font-bold">Pending</span>
            ),
          },
        ]}
      />

    </div>

  );
}