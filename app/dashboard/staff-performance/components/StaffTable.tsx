"use client";

import React from "react";
import { Users } from "lucide-react";

import { PerformanceRecord } from "../types";
import DataTable from "@/app/components/DataTable";

interface StaffTableProps {
  records: PerformanceRecord[];
  selectedStaff: string;
  searchQuery: string;
}

export default function StaffTable({
  records,
  selectedStaff,
  searchQuery,
}: StaffTableProps) {

  const filteredRecords = records.filter((record) => {

    const matchesStaff =
      selectedStaff === "All" ||
      record.staffName?.toLowerCase() ===
        selectedStaff.toLowerCase();

    const matchesSearch =
      record.staffName
        ?.toLowerCase()
        .includes(searchQuery.toLowerCase()) ||
      record.customerName
        ?.toLowerCase()
        .includes(searchQuery.toLowerCase());

    return matchesStaff && matchesSearch;

  });

  if (filteredRecords.length === 0) {
    return (
      <div className="bg-white rounded-2xl border border-slate-200 shadow-sm">

        <div className="py-12 text-center text-slate-400">

          <Users
            size={42}
            className="mx-auto mb-3 opacity-40"
          />

          <p className="font-semibold">
            No staff performance found.
          </p>

        </div>

      </div>
    );
  }

  return (

    <div className="bg-white rounded-2xl border border-slate-200 shadow-sm overflow-hidden">

      <DataTable
        rows={filteredRecords}
        rowKey={(record) => String(record.id)}
        storageKey="staff-performance-staff-table"
        totalLabel="Total"
        emptyText="No staff performance found."
        groupOptions={[
          { key: "staff", label: "Staff", value: (record) => record.staffName || "—" },
        ]}
        columns={[
          {
            key: "staff", label: "Staff", group: "Performance", sortable: true,
            sortValue: (record) => record.staffName || "",
            render: (record) => (
              <>
                <div className="font-semibold text-slate-800">{record.staffName}</div>
                <div className="text-xs text-slate-500">{record.customerName}</div>
              </>
            ),
          },
          {
            key: "services", label: "Services", group: "Performance", sortable: true,
            sortValue: (record) => Number(record.totalServices || 0),
            total: (record) => Number(record.totalServices || 0),
            totalFormat: (value) => String(value),
            render: (record) => <span className="font-semibold">{record.totalServices}</span>,
          },
          {
            key: "departmentFee", label: "Dept Fee", group: "Amounts ₹", align: "right", sortable: true,
            sortValue: (record) => Number(record.departmentFee || 0),
            total: (record) => Number(record.departmentFee || 0),
            totalFormat: (value) => `₹${value.toFixed(2)}`,
            render: (record) => <span className="font-medium">₹{Number(record.departmentFee || 0).toFixed(2)}</span>,
          },
          {
            key: "serviceCharge", label: "Service Charge", group: "Amounts ₹", align: "right", sortable: true,
            sortValue: (record) => Number(record.serviceCharge || 0),
            total: (record) => Number(record.serviceCharge || 0),
            totalFormat: (value) => `₹${value.toFixed(2)}`,
            render: (record) => <span className="font-medium text-emerald-600">₹{Number(record.serviceCharge || 0).toFixed(2)}</span>,
          },
          {
            key: "commission", label: "Commission", group: "Amounts ₹", align: "right", sortable: true,
            sortValue: (record) => Number(record.commission || 0),
            total: (record) => Number(record.commission || 0),
            totalFormat: (value) => `₹${value.toFixed(2)}`,
            render: (record) => <span className="font-bold text-indigo-600">₹{Number(record.commission || 0).toFixed(2)}</span>,
          },
          {
            key: "cash", label: "Cash", group: "Amounts ₹", align: "right", sortable: true,
            sortValue: (record) => Number(record.cashAmount || 0),
            total: (record) => Number(record.cashAmount || 0),
            totalFormat: (value) => `₹${value.toFixed(2)}`,
            render: (record) => <span className="">₹{Number(record.cashAmount || 0).toFixed(2)}</span>,
          },
          {
            key: "gpay", label: "GPay / UPI", group: "Amounts ₹", align: "right", sortable: true,
            sortValue: (record) => Number(record.gpayUpiAmount || 0),
            total: (record) => Number(record.gpayUpiAmount || 0),
            totalFormat: (value) => `₹${value.toFixed(2)}`,
            render: (record) => <span className="">₹{Number(record.gpayUpiAmount || 0).toFixed(2)}</span>,
          },
        ]}
      />

    </div>

  );

}