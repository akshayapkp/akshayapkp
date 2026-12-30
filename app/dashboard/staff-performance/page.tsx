"use client";

import { useEffect, useMemo, useState } from "react";
import {
  Award,
  CalendarCheck2,
  FileBarChart2,
  Hourglass,
  QrCode,
  ReceiptText,
  Search,
  Users,
  Wallet,
} from "lucide-react";
import styles from "./staff-performance.module.css";

import SummaryCards from "./components/SummaryCards";
import PendingBills from "./components/PendingBills";
import BilledServices from "./components/BilledServices";
import AttendanceCalendar from "./components/AttendanceCalendar";
import AttendanceModal from "./components/AttendanceModal";
import SalarySection from "./components/SalarySection";
import SalaryHistoryModal from "./components/SalaryHistoryModal";
import StaffPerformanceReport from "./components/Report";
import MonthlyDriveExport from "./components/MonthlyDriveExport";

import {
  PerformanceRecord,
  PendingBill,
  Holiday,
  SalaryHistory,
} from "./types";

import {
  loadPerformanceRecords,
  loadPendingBills,
  loadHolidays,
  loadSalaryHistory,
  getAttendanceRecord,
  getHoliday,
  normalizeLocalDateKey,
} from "./utils";

export default function StaffPerformancePage() {
  const [records, setRecords] =
    useState<PerformanceRecord[]>([]);

  const [pendingBills, setPendingBills] =
    useState<PendingBill[]>([]);

  const [holidays, setHolidays] =
    useState<Holiday[]>([]);

  const [salaryHistory, setSalaryHistory] =
    useState<SalaryHistory[]>([]);

  /* ---------------- LOGIN ATTENDANCE LOGS ---------------- */

  const [attendanceLogs, setAttendanceLogs] =
    useState<any[]>([]);

  /* ---------------- CURRENT USER ---------------- */

  const [currentUser, setCurrentUser] =
    useState<any>(null);

  /* ---------------- STAFF LIST ---------------- */

  const [staffList, setStaffList] = useState<string[]>([
    "All",
  ]);

  const [selectedStaff, setSelectedStaff] =
    useState("All");

  /* ---------------- SEARCH ---------------- */

  const [searchQuery, setSearchQuery] =
    useState("");

  /* ---------------- ATTENDANCE ---------------- */

  const [selectedDate, setSelectedDate] =
    useState<Date | null>(null);

  const [selectedRecord, setSelectedRecord] =
    useState<PerformanceRecord | null>(null);

  const [selectedHoliday, setSelectedHoliday] =
    useState<Holiday | null>(null);

  const [attendanceModalOpen, setAttendanceModalOpen] =
    useState(false);

  /* ---------------- SALARY ---------------- */

  const [salaryHistoryOpen, setSalaryHistoryOpen] =
    useState(false);

  /* ---------------- CALENDAR ---------------- */

  const [currentMonth, setCurrentMonth] =
    useState(new Date());

  const [summaryDate, setSummaryDate] =
    useState(new Date());

  const [summaryMonth, setSummaryMonth] =
    useState(new Date().getMonth());

  const [summaryYear, setSummaryYear] =
    useState(new Date().getFullYear());

  /* ---------------- TAB ---------------- */

  const [activeTab, setActiveTab] = useState<
    "pending" | "billed" | "attendance" | "salary" | "report"
  >("pending");

  const [loaded, setLoaded] = useState(false);

  /* ---------------- INITIAL LOAD ---------------- */

  useEffect(() => {
    setRecords(loadPerformanceRecords());

    setPendingBills(loadPendingBills());

    setHolidays(loadHolidays());

    setSalaryHistory(loadSalaryHistory());

    // Dashboard login attendance is stored separately from performance records.
    // Load it here so the Attendance tab counts the actual Present marks.
    try {
      const savedAttendance = localStorage.getItem(
        "staff_attendance_logs"
      );
      const parsedAttendance = savedAttendance
        ? JSON.parse(savedAttendance)
        : [];

      setAttendanceLogs(
        Array.isArray(parsedAttendance)
          ? parsedAttendance
          : []
      );
    } catch (error) {
      console.error(
        "Error loading staff attendance logs:",
        error
      );
      setAttendanceLogs([]);
    }

    // Merge centrally stored QR attendance into the same records used by this
    // existing Attendance calendar. Cloud records come first so they win
    // duplicate staff/day entries and remain authoritative across devices.
    fetch("/api/attendance", { cache: "no-store" })
      .then(async (response) => {
        if (!response.ok) return null;
        return response.json();
      })
      .then((payload) => {
        if (!Array.isArray(payload?.attendance)) return;
        let localLogs: any[] = [];
        try {
          const saved = JSON.parse(localStorage.getItem("staff_attendance_logs") || "[]");
          if (Array.isArray(saved)) localLogs = saved;
        } catch {}
        setAttendanceLogs([...payload.attendance, ...localLogs]);
      })
      .catch((error) => console.warn("Shared QR attendance could not be loaded:", error));

    if (typeof window === "undefined") return;

    const storedUser =
      localStorage.getItem("loggedInUser");

    const parsedUser = storedUser
      ? JSON.parse(storedUser)
      : {
          username: "Admin User",
          role: "admin",
        };

    setCurrentUser(parsedUser);

    if (
      parsedUser.role?.toLowerCase() !== "admin"
    ) {
      setSelectedStaff(parsedUser.username);

      setStaffList([
        parsedUser.username,
      ]);
    } else {
      loadStaffMembers();
    }

    setLoaded(true);
  }, []);

  /* QR marks made on staff phones should appear without a reload:
     refresh shared attendance every 60 s and on window focus. */
  useEffect(() => {
    let cancelled = false;
    const loadAttendance = () => {
      fetch("/api/attendance", { cache: "no-store" })
        .then(async (response) => (response.ok ? response.json() : null))
        .then((payload) => {
          if (cancelled || !Array.isArray(payload?.attendance)) return;
          let localLogs: any[] = [];
          try {
            const saved = JSON.parse(localStorage.getItem("staff_attendance_logs") || "[]");
            if (Array.isArray(saved)) localLogs = saved;
          } catch {}
          setAttendanceLogs([...payload.attendance, ...localLogs]);
        })
        .catch(() => { /* keep current logs on a transient failure */ });
    };
    const refreshTimer = setInterval(loadAttendance, 60000);
    const onFocus = () => loadAttendance();
    const onVisibility = () => { if (document.visibilityState === "visible") loadAttendance(); };
    window.addEventListener("focus", onFocus);
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      cancelled = true;
      clearInterval(refreshTimer);
      window.removeEventListener("focus", onFocus);
      document.removeEventListener("visibilitychange", onVisibility);
    };
  }, []);
    /* ---------------- LOAD STAFF MEMBERS ---------------- */

  const loadStaffMembers = () => {
    if (typeof window === "undefined") return;

    const loadedNames: string[] = [];

    const possibleKeys = [
      "staff_members",
      "users",
      "akshaya_staffs",
      "smart_akshaya_staff",
    ];

    for (const key of possibleKeys) {
      const data = localStorage.getItem(key);

      if (!data) continue;

      try {
        const parsed = JSON.parse(data);

        if (!Array.isArray(parsed)) continue;

        const names = parsed
          .map(
            (staff: any) =>
              staff.name ||
              staff.staffName ||
              staff.username
          )
          .filter(Boolean);

        loadedNames.push(...names);
      } catch (error) {
        console.error(
          "Error loading staff:",
          key,
          error
        );
      }
    }

    /* Read persisted sources directly because the initial effect runs before
       React applies setRecords(). Also include attendance-only staff names. */
    for (const key of ["performanceRecords", "staff_attendance_logs"]) {
      try {
        const parsed = JSON.parse(localStorage.getItem(key) || "[]");
        if (!Array.isArray(parsed)) continue;
        parsed.forEach((record: any) => {
          const name = String(record?.staffName || record?.staff || "").trim().replace(/\s+/g, " ");
          if (name) loadedNames.push(name);
        });
      } catch (error) {
        console.error("Error loading staff names from", key, error);
      }
    }

    records.forEach((record) => {
      const name = String(record.staffName || "").trim().replace(/\s+/g, " ");
      if (name) loadedNames.push(name);
    });

    const uniqueStaff = Array.from(
      new Set(loadedNames.map((name) => String(name).trim().replace(/\s+/g, " ")).filter(Boolean))
    ).sort((a, b) => a.localeCompare(b, undefined, { sensitivity: "base" }));

    if (uniqueStaff.length > 0) {
      setStaffList([
        "All",
        ...uniqueStaff,
      ]);
    } else {
      setStaffList([
        "All",
        "FASNIL",
        "SAHAL",
        "SHEEJA",
        "SUMAYYA",
      ]);
    }
  };

  /* ---------------- FILTERED RECORDS ---------------- */

  const filteredRecords = useMemo(() => {
    return records.filter((record) => {
      const staffMatch =
        selectedStaff === "All" ||
        record.staffName?.toLowerCase() ===
          selectedStaff.toLowerCase();

      const searchMatch =
        searchQuery.trim() === "" ||
        record.customerName
          ?.toLowerCase()
          .includes(searchQuery.toLowerCase()) ||
        record.staffName
          ?.toLowerCase()
          .includes(searchQuery.toLowerCase());

      return staffMatch && searchMatch;
    });
  }, [
    records,
    selectedStaff,
    searchQuery,
  ]);

  const filteredPendingBills =
    useMemo(() => {
      return pendingBills.filter((bill) => {
        const staffMatch =
          selectedStaff === "All" ||
          bill.staffName?.toLowerCase() ===
            selectedStaff.toLowerCase();

        const searchMatch =
          searchQuery.trim() === "" ||
          bill.customerName
            ?.toLowerCase()
            .includes(
              searchQuery.toLowerCase()
            ) ||
          bill.phone
            ?.toLowerCase()
            .includes(
              searchQuery.toLowerCase()
            );

        return (
          staffMatch && searchMatch
        );
      });
    }, [
      pendingBills,
      selectedStaff,
      searchQuery,
    ]);
      /* ---------------- DATE CLICK ---------------- */

  const handleDateClick = (date: Date) => {
    setSelectedDate(date);

    // IMPORTANT: Attendance logs are stored using the user's local date.
    // Do not use toISOString() here because it can shift an IST date
    // to the previous UTC date (e.g. Aug 11 -> Aug 10).
    const localDateKey = `${date.getFullYear()}-${String(
      date.getMonth() + 1
    ).padStart(2, "0")}-${String(
      date.getDate()
    ).padStart(2, "0")}`;

    const attendance = attendanceRecords.find(
      (record) => record.date === localDateKey
    );

    const holiday = getHoliday(
      holidays,
      date
    );

    setSelectedRecord(
      attendance || null
    );

    setSelectedHoliday(
      holiday || null
    );

    setAttendanceModalOpen(true);
  };

  const closeAttendanceModal = () => {
    setAttendanceModalOpen(false);

    setSelectedDate(null);

    setSelectedRecord(null);

    setSelectedHoliday(null);
  };

  /* ---------------- FILTERED STAFF RECORDS ---------------- */

  const staffRecords = useMemo(() => {
    if (selectedStaff === "All") {
      return records;
    }

    return records.filter(
      (record) =>
        record.staffName
          ?.toLowerCase()
          .trim() ===
        selectedStaff
          .toLowerCase()
          .trim()
    );
  }, [records, selectedStaff]);

  const staffPendingBills =
    useMemo(() => {
      if (selectedStaff === "All") {
        return pendingBills;
      }

      return pendingBills.filter(
        (bill) =>
          bill.staffName
            ?.toLowerCase()
            .trim() ===
          selectedStaff
            .toLowerCase()
            .trim()
      );
    }, [
      pendingBills,
      selectedStaff,
    ]);

  const attendanceRecords =
    useMemo(() => {
      // Dashboard attendance is saved when the staff member clicks Present.
      // Convert those logs to the existing PerformanceRecord shape so the
      // current Attendance UI can use them without changing the UI.
      const loginAttendanceRecords = attendanceLogs
        .map((log: any) => {
          const timestamp = log?.date || log?.timestamp;
          if (!timestamp || !log?.staffName) return null;

          const date = normalizeLocalDateKey(timestamp);
          if (!date) return null;

          return {
            id: log.id || `${log.staffName}-${date}`,
            date,
            timestamp: String(timestamp),
            staffName: log.staffName,
            loginTime: log.loginTime || "--",
            logoutTime: log.logoutTime || "--",
            lateMinutes: Number(log.lateMinutes || 0),
            earlyLogoutMinutes: Number(log.earlyLogoutMinutes || 0),
            loginStatus: log.loginStatus || "on_time",
            logoutStatus: log.logoutStatus || "pending",
            totalServices: Number(log.totalServices || 0),
            departmentFee: Number(log.departmentFee || 0),
            serviceCharge: Number(log.serviceCharge || 0),
            cashAmount: Number(log.cashAmount || 0),
            gpayUpiAmount: Number(log.gpayUpiAmount || 0),
            commission: Number(log.commission || 0),
          } as PerformanceRecord;
        })
        .filter(Boolean) as PerformanceRecord[];

      // Real attendance logs are authoritative when available; billing is not attendance.
      const sourceRecords = attendanceLogs.length > 0
        ? loginAttendanceRecords
        : records;

      const unique = new Map<string, PerformanceRecord>();
      sourceRecords.forEach((record) => {
        const key = `${(record.staffName || "").toLowerCase().trim()}|${record.date}`;
        if (!unique.has(key)) {
          unique.set(key, record);
        }
      });

      const allAttendance = Array.from(unique.values());

      if (selectedStaff === "All") {
        return allAttendance;
      }

      return allAttendance.filter(
        (record) =>
          record.staffName
            ?.toLowerCase()
            .trim() ===
          selectedStaff
            .toLowerCase()
            .trim()
      );
    }, [
      attendanceLogs,
      records,
      selectedStaff,
    ]);

  const selectedSalaryHistory =
    useMemo(() => {
      if (selectedStaff === "All") {
        return salaryHistory;
      }

      return salaryHistory.filter(
        (item) =>
          item.staffName
            ?.toLowerCase()
            .trim() ===
          selectedStaff
            .toLowerCase()
            .trim()
      );
    }, [
      salaryHistory,
      selectedStaff,
    ]);

  const isAdmin = currentUser?.role?.toLowerCase() === "admin";
  const monthNames = [
    "January", "February", "March", "April", "May", "June",
    "July", "August", "September", "October", "November", "December",
  ];
  const initials =
    selectedStaff === "All"
      ? "ALL"
      : selectedStaff
          .trim()
          .split(/\s+/)
          .slice(0, 2)
          .map((part) => part.charAt(0).toUpperCase())
          .join("") || "S";

  const tabs = [
    {
      id: "pending" as const,
      label: "Pending Bills",
      icon: Hourglass,
      count: staffPendingBills.length,
      desc: "Credit bills still to collect — customer, phone and amount.",
    },
    {
      id: "billed" as const,
      label: "Billed Services",
      icon: ReceiptText,
      count: filteredRecords.length,
      desc: "Every billed service with bill number, dept fee and service charge.",
    },
    {
      id: "attendance" as const,
      label: "Attendance",
      icon: CalendarCheck2,
      count: null,
      desc: "Present days, working days, absent, percentage and late minutes.",
    },
    {
      id: "salary" as const,
      label: "Salary Summary",
      icon: Wallet,
      count: null,
      desc: "Basic salary, bonus and final salary for the selected month.",
    },
    {
      id: "report" as const,
      label: "Report",
      icon: FileBarChart2,
      count: null,
      desc: "Full report PDF / Print, monthly Excel and Drive backup export.",
    },
  ];
  const activeTabInfo = tabs.find((tab) => tab.id === activeTab) ?? tabs[0];
  const ActiveIcon = activeTabInfo.icon;

  return (
    <div className={`luxury-portal ${styles.shell} min-h-screen space-y-5 p-4 sm:p-5 lg:p-6`}>
      {/* ---------- Header: who + period + search ---------- */}
      <div className={`${styles.hero} p-5 sm:p-6`}>
        <div className="relative z-[1] flex flex-col gap-5 xl:flex-row xl:items-center xl:justify-between">
          <div className="flex min-w-0 flex-1 items-start gap-4">
            <div className={styles.avatar} aria-hidden="true">
              {initials}
            </div>
            <div>
              <p className="flex items-center gap-1.5 text-[11px] font-black uppercase tracking-[0.3em] text-amber-200/90">
                <Award size={13} /> AKSHAYA POOKIPARAMB
              </p>
              <h1 className={`${styles.heroTitle} mt-1 text-2xl font-black tracking-tight sm:text-3xl`}>
                Staff Performance
              </h1>
              <p className="mt-1 text-xs font-semibold text-white/75 sm:text-sm">
                Attendance, billing, credit, salary and reports — all in one place.
              </p>
            </div>
          </div>

          <div className="flex w-full flex-col flex-wrap gap-3 sm:flex-row xl:w-auto">
            <label className="relative block min-w-[13rem] flex-1 sm:w-64 sm:flex-none">
              <Search
                size={17}
                className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-white/60"
              />
              <input
                type="search"
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                placeholder="Search customer / phone…"
                aria-label="Search pending and billed services"
                className={`${styles.control} w-full pl-10 pr-3`}
              />
            </label>

            <select
              value={selectedStaff}
              onChange={(e) => setSelectedStaff(e.target.value)}
              disabled={!!currentUser && !isAdmin}
              aria-label="Select staff member"
              className={`${styles.control} w-full px-4 sm:w-60`}
            >
              {staffList.map((staff) => (
                <option key={staff} value={staff}>
                  {staff === "All" ? "All Staff Members" : staff}
                </option>
              ))}
            </select>

            {isAdmin && (
              <a
                href="/dashboard/settings/attendance-qr"
                title="QR settings moved to Settings"
                className={styles.qrLink}
              >
                <QrCode size={16} /> QR Settings → Settings
              </a>
            )}
          </div>
        </div>
              <div className="relative z-[1] mt-4 flex flex-wrap gap-2 sm:pl-[4.4rem]">
                <span className={styles.chip}>
                  <Users size={13} />
                  {selectedStaff === "All" ? "All Staff Members" : selectedStaff}
                </span>
                <span className={styles.chip}>
                  {monthNames[summaryMonth]} {summaryYear}
                </span>
                <span className={styles.chip}>
                  {isAdmin ? "Admin view — all staff" : "My view — own figures only"}
                </span>
              </div>
      </div>

      {/* ---------- Daily / Monthly / Yearly boxes ---------- */}
      {!loaded ? (
        <div className="grid grid-cols-1 gap-5 md:grid-cols-2 xl:grid-cols-3" aria-label="Loading staff performance">
          <div className={styles.skeleton} />
          <div className={styles.skeleton} />
          <div className={styles.skeleton} />
        </div>
      ) : (
        <SummaryCards
          records={staffRecords}
          attendanceLogs={attendanceRecords}
          selectedStaff={selectedStaff}
          dailyDate={summaryDate}
          setDailyDate={setSummaryDate}
          selectedMonth={summaryMonth}
          selectedYear={summaryYear}
          setSelectedMonth={setSummaryMonth}
          setSelectedYear={setSummaryYear}
          yearlyYear={summaryYear}
          setYearlyYear={setSummaryYear}
        />
      )}

      {/* ---------- Sections ---------- */}
      <div className={styles.tabBar} role="tablist" aria-label="Staff performance sections">
        {tabs.map((tab) => {
          const Icon = tab.icon;
          const active = activeTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              role="tab"
              aria-selected={active}
              onClick={() => setActiveTab(tab.id)}
              className={`${styles.tabBtn} ${active ? styles.tabActive : ""}`}
            >
              <Icon size={17} />
              {tab.label}
              {tab.count !== null && <span className={styles.tabCount}>{tab.count}</span>}
            </button>
          );
        })}
      </div>

      <div key={activeTab} className={styles.panel}>
        <div className={styles.panelHead}>
          <div className={styles.panelIcon}>
            <ActiveIcon size={21} />
          </div>
          <div>
            <h2 className={styles.panelTitle}>{activeTabInfo.label}</h2>
            <p className={styles.panelDesc}>
              {activeTabInfo.desc}{" "}
              <span className="font-black">
                {selectedStaff === "All" ? "All Staff Members" : selectedStaff}
              </span>
            </p>
          </div>
        </div>

        {activeTab === "pending" && (
          <PendingBills
            bills={staffPendingBills}
            selectedStaff={selectedStaff}
            searchQuery={searchQuery}
          />
        )}

        {activeTab === "billed" && (
          <BilledServices
            records={filteredRecords}
            selectedStaff={selectedStaff}
            searchQuery={searchQuery}
          />
        )}

        {activeTab === "attendance" && (
          <AttendanceCalendar
            currentMonth={currentMonth}
            onMonthChange={setCurrentMonth}
            records={attendanceRecords}
            holidays={holidays}
            selectedStaff={selectedStaff}
            staffList={staffList}
            onDateClick={handleDateClick}
          />
        )}

        {activeTab === "salary" && (
          <SalarySection
            records={staffRecords}
            salaryHistory={selectedSalaryHistory}
            selectedStaff={selectedStaff}
            selectedMonth={summaryMonth}
            selectedYear={summaryYear}
            setSelectedMonth={setSummaryMonth}
            setSelectedYear={setSummaryYear}
            onOpenHistory={() => setSalaryHistoryOpen(true)}
          />
        )}

        {activeTab === "report" && (
          <div className="space-y-5">
            <StaffPerformanceReport
              records={records}
              attendanceLogs={attendanceLogs}
              holidays={holidays}
              pendingBills={pendingBills}
              salaryHistory={salaryHistory}
              staffList={staffList}
              selectedStaff={selectedStaff}
              onStaffChange={setSelectedStaff}
              staffLocked={!!currentUser && !isAdmin}
            />

            {isAdmin && (
              <div className="rounded-2xl border border-emerald-200 bg-white p-4 shadow-sm">
                <h3 className="mb-2 text-sm font-extrabold text-slate-800">
                  Monthly Backup Report
                </h3>
                <MonthlyDriveExport
                  records={records}
                  pendingBills={pendingBills}
                  salaryHistory={salaryHistory}
                  attendanceLogs={attendanceLogs}
                  holidays={holidays}
                  staffList={staffList}
                  month={summaryMonth}
                  year={summaryYear}
                />
              </div>
            )}
          </div>
        )}
      </div>

      <AttendanceModal
        open={attendanceModalOpen}
        onClose={closeAttendanceModal}
        date={selectedDate}
        record={selectedRecord}
        holiday={selectedHoliday}
        selectedStaff={selectedStaff}
        onHolidayChange={() => {
          setHolidays(loadHolidays());

          if (selectedDate) {
            setSelectedHoliday(
              getHoliday(loadHolidays(), selectedDate) ?? null
            );
          }
        }}
      />

      <SalaryHistoryModal
        isOpen={salaryHistoryOpen}
        salaryHistory={selectedSalaryHistory}
        onClose={() => setSalaryHistoryOpen(false)}
      />
    </div>
  );
}
