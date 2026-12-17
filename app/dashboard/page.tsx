"use client";

import SSLCCalculatorTool from "./tools/SSLCCalculatorTool";
import PassportSize from "./tools/PassportSize";
import PhotoStudioTool from "./tools/PhotoStudioTool";
import PDFToolkitTool from "./tools/PDFTool";
import LandAreaConverterTool from "./tools/ConverterTool";
import ImageToTextTool from "./tools/ImageToText";
import ResumeBuilder from "./tools/ResumeBuilder";
import AadhaarStatusPage from "./tools/aadhaar-status/page";
import AadhaarNameChangePage from "./tools/aadhaar-name-change/page";
import PanStatusPage from "./tools/pan-status/page";
import PassportStatusPage from "./tools/passport-status/page";
import TranslatorTool from "./tools/TranslatorTool";
import IncomeAffidavitTool from "./tools/IncomeAffidavitTool";
import AadhaarGazetteTool from "./tools/AadhaarGazetteTool";
import ServiceDocumentGeneratorTool from "./tools/ServiceDocumentGeneratorTool";
import React, { useState, useEffect, useRef } from "react";
import { createPortal } from "react-dom";
import { toPng } from "html-to-image";
import { SERVICE_CATALOG } from "./tools/serviceDocumentCatalog";
import { useRouter } from "next/navigation";
import { supabase } from "@/lib/supabase";
import {
  FileText,
  Wallet,
  Search,
  DollarSign,
  ArrowUpRight,
  Bell,
  History,
  Megaphone,
  ChevronDown,
  ChevronUp,
  ExternalLink,
  Globe,
  Settings,
  GripHorizontal,
  Save,
  ClipboardCheck,
  ScrollText,
  ArrowLeft,
  Rocket,
  CheckCircle2,
  Sparkles,
  Clock,
  CalendarDays,
  Calculator,
  Camera,
  IdCard,
  Languages,
  Ruler,
  ScanText,
  FileEdit,
  FileSignature,
  PenLine,
  Files,
  UserCheck,
} from "lucide-react";

interface WalletItem {
  id: string;
  name: string;
  openingBalance: number;
  currentBalance: number;
  lastUpdated: string;
}

interface ServiceItem {
  id?: string;
  title?: string;
  name?: string;
  serviceName?: string;
  url?: string;
  webUrl?: string;
  link?: string;
  note?: string;
}

interface QuickLinkItem {
  id: number | string;
  name: string;
  url: string;
  bgColor: string;
  isInternal: boolean;
  /** ISO date (YYYY-MM-DD) the tool/feature was added. Drives the "NEW" ribbon for ~21 days. */
  addedOn?: string;
}

/** A tool keeps its "NEW" ribbon for 21 days after its addedOn date. */
const isRecentlyAdded = (addedOn?: string) => {
  if (!addedOn) return false;
  const added = new Date(addedOn).getTime();
  if (!Number.isFinite(added)) return false;
  const days = (Date.now() - added) / (1000 * 60 * 60 * 24);
  return days >= 0 && days <= 21;
};

/** Pick a distinctive icon per Quick Launch tool instead of a single generic one. */
const getToolIcon = (tool: QuickLinkItem) => {
  const key = `${tool.id} ${tool.name} ${tool.url}`.toLowerCase();
  if (key.includes("percentage") || key.includes("sslc")) return Calculator;
  if (key.includes("photo")) return Camera;
  if (key.includes("passport")) return IdCard;
  if (key.includes("translator")) return Languages;
  if (key.includes("pdf")) return FileText;
  if (key.includes("converter")) return Ruler;
  if (key.includes("image to text") || key.includes("image-to-text")) return ScanText;
  if (key.includes("resume")) return FileEdit;
  if (key.includes("income")) return FileSignature;
  if (key.includes("affidavit") || key.includes("application writer") || key.includes("application-writer")) return PenLine;
  if (key.includes("gazette")) return ScrollText;
  if (key.includes("service document")) return Files;
  if (key.includes("name check") || key.includes("name-change")) return UserCheck;
  if (key.includes("status")) return ClipboardCheck;
  return FileText;
};

// Short, human-readable list of what changed in the current app version.
// Update this list (and APP_VERSION below) whenever a new redesign/feature
// ships, so the "Update Available" bubble tells staff something real
// instead of a generic "new version" message.
const WHATS_NEW: string[] = [
  "Quick Launch tool icons now stay clearly visible in white without hovering",
  "The update notice stays fixed on the screen while the dashboard scrolls",
  "Update notice now lists the exact changes included in this release",
];

const CENTRAL_STORAGE_ROW_ID = 999999;
const CENTRAL_STORAGE_KEY = "__smart_akshaya_shared_storage__";

interface LatestEntry {
  billId: string;
  staffName: string;
  customerName: string;
  phone: string;
  serviceName: string;
  totalAmount: number;
  totalPaid: number;
  balance: number;
  dateTime: string;
  timestamp: string;
}

const parseArray = (value: any): any[] => {
  if (!Array.isArray(value)) return [];
  return value;
};

const readLocalArray = (key: string): any[] => {
  try {
    const parsed = JSON.parse(localStorage.getItem(key) || "[]");
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
};

const loadCentralDashboardStore = async (): Promise<Record<string, any[]> | null> => {
  try {
    // Central storage is only a shared-sync layer. The dashboard must never
    // crash or open the Next.js error overlay when the row is unavailable,
    // blocked by RLS, or temporarily unreachable. Local storage remains the
    // safe fallback inside refreshLatestEntry().
    const { data, error } = await supabase
      .from("feature_permissions")
      .select("id, permissions")
      .eq("id", CENTRAL_STORAGE_ROW_ID)
      .limit(1);

    if (error || !Array.isArray(data) || data.length === 0) {
      return null;
    }

    const payload = data[0]?.permissions;
    if (!payload || typeof payload !== "object") return null;
    if (payload.storageKey && payload.storageKey !== CENTRAL_STORAGE_KEY) return null;

    return payload.data && typeof payload.data === "object"
      ? payload.data as Record<string, any[]>
      : null;
  } catch {
    // Never surface a central-storage read problem to the UI.
    return null;
  }
};


/* Status Center embedded tools: no iframe, no nested Dashboard/sidebar. */
type CertificateOption = {
  name: string;
  code: string;
};

type Result = {
  applicationNumber: string;
  applicantName: string;
  serviceName: string;
  office: string;
  status: string;
};

const CERTIFICATES: CertificateOption[] = [
  { name: "Caste", code: "2" },
  { name: "Community", code: "1" },
  { name: "Domicile", code: "11" },
  { name: "Family Membership", code: "22" },
  { name: "Income", code: "4" },
  { name: "Legal Heir", code: "10" },
  { name: "Minority", code: "93" },
  { name: "Nativity", code: "6" },
  { name: "Non-Creamy Layer", code: "36" },
  { name: "Non-ReMarriage", code: "25" },
  { name: "One and the Same", code: "26" },
  { name: "Possession", code: "13" },
  { name: "Possession and Non-Attachment", code: "27" },
  { name: "Relationship", code: "8" },
];

function StatusEdistrictTool() {
  const [certificateCode, setCertificateCode] = useState("4");
  const [applicationNumber, setApplicationNumber] = useState("");
  const [result, setResult] = useState<Result | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const selectedCertificate = React.useMemo(
    () => CERTIFICATES.find((item) => item.code === certificateCode)?.name ?? "",
    [certificateCode]
  );

  async function trackApplication(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const applNo = applicationNumber.trim();
    if (!applNo) {
      setError("Please enter an application number.");
      setResult(null);
      return;
    }

    setLoading(true);
    setError("");
    setResult(null);

    try {
      const response = await fetch("/api/edistrict-certificate/status", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          applicationNumber: applNo,
          serviceCode: certificateCode,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Unable to fetch application status.");
      }

      if (!data.data) {
        setError(`No application was found for ${applNo}.`);
        return;
      }

      setResult(data.data);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Unable to fetch application status.");
    } finally {
      setLoading(false);
    }
  }

  function clearSearch() {
    setApplicationNumber("");
    setResult(null);
    setError("");
  }

  function printResult() {
    if (!result || result.status.trim().toLowerCase() !== "approved") return;

    // Submit the same POST form used by the official Kerala e-District
    // Print button. This lets the browser use its existing e-District
    // session/cookies instead of trying to recreate that session server-side.
    const form = document.createElement("form");
    form.method = "POST";
    form.action = "https://edistrict.kerala.gov.in/openSearch.pdf";
    form.target = "_blank";
    form.style.display = "none";

    const fields: Record<string, string> = {
      searchService: "qrPrint",
      applNo: result.applicationNumber,
      serviceCode: "",
      hiddenval: "",
      hiddenServiceType: "",
      srvceType: "RC",
      scode: "",
      applicationNo: "",
      token: "",
      ctypecheck: certificateCode,
    };

    Object.entries(fields).forEach(([name, value]) => {
      const input = document.createElement("input");
      input.type = "hidden";
      input.name = name;
      input.value = value;
      form.appendChild(input);
    });

    document.body.appendChild(form);
    form.submit();
    form.remove();
  }

  return (
    <main className="edistrict-page">
      <style jsx global>{`
        .edistrict-page {
          min-height: 0;
          padding: 22px;
          background: #f3f9ff;
          color: #16324f;
          font-family: Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif;
        }
        .edistrict-shell {
          max-width: 1050px;
          margin: 0 auto;
        }
        .edistrict-header {
          margin-bottom: 14px;
        }
        .edistrict-title {
          margin: 0;
          font-size: 24px;
          font-weight: 800;
          letter-spacing: -0.02em;
        }
        .edistrict-subtitle {
          margin: 6px 0 0;
          color: #64748b;
          font-size: 14px;
        }
        .edistrict-card {
          background: #fff;
          border: 1px solid #dbeafe;
          border-radius: 16px;
          box-shadow: 0 8px 28px rgba(30, 64, 175, 0.08);
        }
        .edistrict-form {
          padding: 16px;
        }
        .edistrict-grid {
          display: grid;
          grid-template-columns: minmax(220px, 0.9fr) minmax(280px, 1.4fr) auto;
          gap: 14px;
          align-items: end;
        }
        .edistrict-label {
          display: block;
          margin-bottom: 7px;
          font-size: 12px;
          font-weight: 700;
          color: #475569;
          text-transform: uppercase;
          letter-spacing: 0.04em;
        }
        .edistrict-input,
        .edistrict-select {
          width: 100%;
          height: 44px;
          box-sizing: border-box;
          border: 1px solid #cbd5e1;
          border-radius: 9px;
          padding: 0 12px;
          background: #fff;
          color: #0f172a;
          font-size: 14px;
          outline: none;
        }
        .edistrict-input:focus,
        .edistrict-select:focus {
          border-color: #3b82f6;
          box-shadow: 0 0 0 3px rgba(59, 130, 246, 0.12);
        }
        .edistrict-actions {
          display: flex;
          gap: 8px;
        }
        .edistrict-button {
          height: 44px;
          border: 0;
          border-radius: 9px;
          padding: 0 18px;
          font-weight: 700;
          cursor: pointer;
          white-space: nowrap;
        }
        .edistrict-track {
          background: #2563eb;
          color: white;
        }
        .edistrict-track:disabled {
          opacity: 0.65;
          cursor: wait;
        }
        .edistrict-clear {
          background: #e2e8f0;
          color: #334155;
        }
        .edistrict-source {
          margin-top: 10px;
          font-size: 12px;
          color: #64748b;
        }
        .edistrict-error {
          margin-top: 16px;
          padding: 12px 14px;
          border-radius: 10px;
          background: #fef2f2;
          border: 1px solid #fecaca;
          color: #b91c1c;
          font-size: 14px;
        }
        .edistrict-result {
          margin-top: 18px;
          overflow: hidden;
        }
        .edistrict-result-top {
          padding: 18px 20px;
          border-bottom: 1px solid #e2e8f0;
          display: flex;
          justify-content: space-between;
          gap: 14px;
          align-items: center;
        }
        .edistrict-name {
          margin: 0;
          font-size: 22px;
          font-weight: 800;
          color: #0f172a;
        }
        .edistrict-badge {
          display: inline-flex;
          margin-top: 7px;
          padding: 5px 9px;
          border-radius: 999px;
          background: #eff6ff;
          color: #1d4ed8;
          font-size: 12px;
          font-weight: 800;
        }
        .edistrict-status {
          padding: 10px 14px;
          border-radius: 10px;
          background: #ecfdf5;
          color: #047857;
          font-size: 14px;
          font-weight: 800;
          text-align: right;
        }
        .edistrict-meta {
          display: grid;
          grid-template-columns: repeat(3, 1fr);
          gap: 1px;
          background: #e2e8f0;
        }
        .edistrict-meta-item {
          background: #fff;
          padding: 16px 20px;
        }
        .edistrict-meta-label {
          font-size: 11px;
          color: #64748b;
          text-transform: uppercase;
          font-weight: 700;
          letter-spacing: 0.04em;
        }
        .edistrict-meta-value {
          margin-top: 5px;
          font-size: 14px;
          font-weight: 700;
          color: #0f172a;
        }
        .edistrict-print-button {
          margin: 16px 20px 20px;
          height: 40px;
          border: 0;
          border-radius: 8px;
          padding: 0 16px;
          background: #0f766e;
          color: #fff;
          font-size: 13px;
          font-weight: 700;
          cursor: pointer;
        }
        .edistrict-print-button:hover {
          background: #115e59;
        }
        @media print {
          body * {
            visibility: hidden !important;
          }
          .edistrict-print-area,
          .edistrict-print-area * {
            visibility: visible !important;
          }
          .edistrict-print-area {
            position: absolute !important;
            left: 0 !important;
            top: 0 !important;
            width: 100% !important;
            margin: 0 !important;
            box-shadow: none !important;
            border: 1px solid #cbd5e1 !important;
          }
          .edistrict-print-button {
            display: none !important;
          }
        }
        @media (max-width: 800px) {
          .edistrict-page { padding: 14px; }
          .edistrict-grid { grid-template-columns: 1fr; }
          .edistrict-actions { width: 100%; }
          .edistrict-button { flex: 1; }
          .edistrict-result-top { align-items: flex-start; flex-direction: column; }
          .edistrict-status { text-align: left; }
          .edistrict-meta { grid-template-columns: 1fr 1fr; }
        }
        @media (max-width: 520px) {
          .edistrict-meta { grid-template-columns: 1fr; }
        }
      `}</style>

      <div className="edistrict-shell">
        <header className="edistrict-header">
          <h1 className="edistrict-title">Kerala e-District</h1>
          <p className="edistrict-subtitle">
            Certificate application status tracker
          </p>
        </header>

        <section className="edistrict-card edistrict-form">
          <form onSubmit={trackApplication}>
            <div className="edistrict-grid">
              <div>
                <label className="edistrict-label" htmlFor="certificateType">
                  Certificate Type
                </label>
                <select
                  id="certificateType"
                  className="edistrict-select"
                  value={certificateCode}
                  onChange={(event) => setCertificateCode(event.target.value)}
                >
                  {CERTIFICATES.map((certificate) => (
                    <option key={certificate.code} value={certificate.code}>                      {certificate.name}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label className="edistrict-label" htmlFor="applicationNumber">
                  Application Number
                </label>
                <input
                  id="applicationNumber"
                  className="edistrict-input"
                  value={applicationNumber}
                  onChange={(event) => setApplicationNumber(event.target.value)}
                  placeholder="Enter application number"
                  inputMode="numeric"
                  autoComplete="off"
                />
              </div>

              <div className="edistrict-actions">
                <button className="edistrict-button edistrict-track" type="submit" disabled={loading}>
                  {loading ? "Checking..." : "Check Status"}
                </button>
                <button className="edistrict-button edistrict-clear" type="button" onClick={clearSearch}>
                  Clear
                </button>
              </div>
            </div>
          </form>

          <div className="edistrict-source">
            Live status source: Kerala Government e-District • Selected service: {selectedCertificate}
          </div>

          {error && <div className="edistrict-error">{error}</div>}
        </section>

        {result && (
          <section className="edistrict-card edistrict-result edistrict-print-area">
            <div className="edistrict-result-top">
              <div>
                <h2 className="edistrict-name">{result.applicantName || "Applicant"}</h2>
                <span className="edistrict-badge">
                  APP #{result.applicationNumber}
                </span>
              </div>
              <div className="edistrict-status">{result.status || "Status available"}</div>
            </div>

            <div className="edistrict-meta">
              <div className="edistrict-meta-item">
                <div className="edistrict-meta-label">Application Number</div>
                <div className="edistrict-meta-value">{result.applicationNumber}</div>
              </div>
              <div className="edistrict-meta-item">
                <div className="edistrict-meta-label">Service</div>
                <div className="edistrict-meta-value">{result.serviceName || selectedCertificate}</div>
              </div>
              <div className="edistrict-meta-item">
                <div className="edistrict-meta-label">Office</div>
                <div className="edistrict-meta-value">{result.office || "—"}</div>
              </div>
            </div>

            {result.status.trim().toLowerCase() === "approved" && (
              <button
                className="edistrict-print-button"
                type="button"
                onClick={printResult}
              >
                Print
              </button>
            )}
          </section>
        )}
      </div>
    </main>
  );
}


type SearchType = "applicationNumber" | "mobileNumber" | "name";

type GazetteResult = {
  applicationNumber: string;
  applicantName: string;
  applicationDate: string;
  applicationType: string;
  internalId: string;
  status: string;
  gazetteNumber: string;
  gazetteYear: string;
};

const SEARCH_OPTIONS: {
  value: SearchType;
  label: string;
}[] = [
  { value: "applicationNumber", label: "Application Number" },
  { value: "mobileNumber", label: "Mobile Number" },
  { value: "name", label: "Name" },
];

function StatusGazetteTool() {
  const [searchType, setSearchType] =
    useState<SearchType>("applicationNumber");
  const [searchValue, setSearchValue] = useState("");
  const [results, setResults] = useState<GazetteResult[]>([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const getPlaceholder = () => {
    if (searchType === "applicationNumber") return "e.g. 17846";
    if (searchType === "mobileNumber") return "e.g. 9633105245";
    return "e.g. JAMSHEER";
  };

  const getHint = () => {
    if (searchType === "applicationNumber") {
      return "Enter your Kerala COMPOSE citizen service application number.";
    }
    if (searchType === "mobileNumber") {
      return "Enter the mobile number used for the Kerala COMPOSE application.";
    }
    return "Enter the applicant name as used in the Kerala COMPOSE application.";
  };

  const handleSearchTypeChange = (value: SearchType) => {
    setSearchType(value);
    setSearchValue("");
    setResults([]);
    setError("");
  };

  const trackApplication = async (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();

    const value = searchValue.trim();
    if (!value) {
      setError(`Please enter a ${searchType === "applicationNumber"
        ? "Application Number"
        : searchType === "mobileNumber"
          ? "Mobile Number"
          : "Name"
      }.`);
      return;
    }

    setLoading(true);
    setError("");
    setResults([]);

    try {
      const response = await fetch("/api/kerala-gazette/status", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          searchType,
          searchValue: value,
        }),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "Unable to fetch application status."
        );
      }

      const apiResults = Array.isArray(data.results)
        ? data.results
        : data.data
          ? [data.data]
          : [];

      if (apiResults.length === 0) {
        setError(`No application was found for ${value}.`);
        return;
      }

      setResults(
        apiResults.map((result: any) => ({
          applicationNumber: String(result.applicationNumber ?? ""),
          applicantName: String(result.applicantName ?? ""),
          applicationDate: String(result.applicationDate ?? ""),
          applicationType: String(result.applicationType ?? ""),
          internalId: String(result.internalId ?? ""),
          status: String(
            result.status ?? "Application status available"
          ),
          gazetteNumber: String(result.gazetteNumber ?? ""),
          gazetteYear: String(result.gazetteYear ?? ""),
        }))
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "Unable to fetch the application status."
      );
    } finally {
      setLoading(false);
    }
  };

  return (
    <main className="gazette-page">
      <div className="gazette-container">
        <header className="gazette-header">
          <span className="gazette-emblem">Government of Kerala</span>
          <h1>Kerala Gazette</h1>
          <p className="gazette-subtitle">
            Citizen Services — Application Status Tracker
          </p>
        </header>

        <section className="gazette-card">
          <div className="gazette-card-label">Track Application</div>

          <div className="gazette-search-options" role="radiogroup" aria-label="Search by">
            {SEARCH_OPTIONS.map((option) => (
              <label key={option.value} className="gazette-radio">
                <input
                  type="radio"
                  name="gazette-search-type"
                  value={option.value}
                  checked={searchType === option.value}
                  onChange={() => handleSearchTypeChange(option.value)}
                />
                <span>{option.label}</span>
              </label>
            ))}
          </div>

          <form className="gazette-input-group" onSubmit={trackApplication}>
            <input
              type="text"
              inputMode={
                searchType === "applicationNumber" || searchType === "mobileNumber"
                  ? "numeric"
                  : "text"
              }
              value={searchValue}
              onChange={(event) => {                const nextValue = event.target.value;
                setSearchValue(
                  searchType === "applicationNumber" ||
                    searchType === "mobileNumber"
                    ? nextValue.replace(/\D/g, "")
                    : nextValue
                );
              }}
              placeholder={getPlaceholder()}
              required
              autoFocus
              aria-label={SEARCH_OPTIONS.find(
                (option) => option.value === searchType
              )?.label}
            />

            <button type="submit" disabled={loading}>
              {loading ? "Checking..." : "Track →"}
            </button>
          </form>

          <p className="gazette-hint">{getHint()}</p>
        </section>

        {error && <div className="gazette-error">{error}</div>}

        {results.map((result, index) => (
          <section
            className="gazette-result-card"
            key={`${result.applicationNumber}-${result.internalId}-${index}`}
          >
            <h2 className="gazette-applicant-name">
              {result.applicantName || "Applicant"}
            </h2>

            <span className="gazette-app-id">
              APP #{result.applicationNumber || "—"}
            </span>

            <div className="gazette-status-banner">
              {result.status || "Application status available"}
            </div>

            {result.gazetteNumber &&
              result.gazetteYear &&
              /published/i.test(result.status) && (
              <a
                className="gazette-print-button"
                href={`https://compose.kerala.gov.in/kgCitizenServicefiledownloadpdf?gztnotemp=${encodeURIComponent(result.gazetteNumber)}&gztyeartemp=${encodeURIComponent(result.gazetteYear)}&dstid=&tlkid=&department=&partid=14`}
                target="_blank"
                rel="noreferrer"
              >
                Print Gazette Notification
              </a>
            )}

            <dl className="gazette-meta-grid">
              <div className="gazette-meta-item">
                <dt>Application Date</dt>
                <dd>{result.applicationDate || "—"}</dd>
              </div>

              <div className="gazette-meta-item">
                <dt>Application Type</dt>
                <dd>{result.applicationType || "—"}</dd>
              </div>

              <div className="gazette-meta-item">
                <dt>Internal ID</dt>
                <dd>{result.internalId || "—"}</dd>
              </div>

              <div className="gazette-meta-item">
                <dt>Source</dt>
                <dd>Kerala COMPOSE</dd>
              </div>
            </dl>

            <hr className="gazette-divider" />

            <div className="gazette-source">
              Live status fetched from{" "}
              <a
                href="https://compose.kerala.gov.in"
                target="_blank"
                rel="noreferrer"
              >
                compose.kerala.gov.in
              </a>
            </div>
          </section>
        ))}

        <footer className="gazette-footer">
          Kerala Gazette Citizen Services Status Tracker
        </footer>
      </div>

      <style jsx>{`
        .gazette-page {
          min-height: 100vh;
          background: #f7f9fd;
          color: #1e2d3d;
          font-family:
            Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont,
            "Segoe UI", sans-serif;
          padding: 48px 20px 72px;
        }

        .gazette-container {
          width: 100%;
          max-width: none;
          margin: 0 auto;
        }

        .gazette-header {
          margin-bottom: 32px;
        }

        .gazette-emblem {
          display: block;
          margin-bottom: 10px;
          color: #4a90d9;
          font-size: 11px;
          font-weight: 600;
          letter-spacing: 2.5px;
          text-transform: uppercase;
        }

        h1 {
          margin: 0 0 5px;
          color: #1e2d3d;
          font-size: 28px;
          font-weight: 650;
          letter-spacing: -0.6px;
        }

        .gazette-subtitle {
          margin: 0;
          color: #7a95b0;
          font-size: 13px;
        }

        .gazette-card,
        .gazette-result-card {
          margin-bottom: 18px;
          overflow: hidden;
          border: 1px solid #d6e6f5;
          border-radius: 12px;
          background: #ffffff;
        }

        .gazette-card {
          padding: 25px 26px 21px;
        }

        .gazette-card-label {
          margin-bottom: 13px;
          color: #7a95b0;
          font-size: 11px;
          font-weight: 650;
          letter-spacing: 1.8px;
          text-transform: uppercase;
        }

        .gazette-search-options {
          display: flex;
          flex-wrap: wrap;
          gap: 10px 18px;
          margin-bottom: 16px;
        }

        .gazette-radio {
          display: inline-flex;
          align-items: center;
          gap: 7px;
          color: #48637d;
          font-size: 13px;
          font-weight: 550;
          cursor: pointer;
          user-select: none;
        }

        .gazette-radio input {
          width: 15px;
          height: 15px;
          margin: 0;
          accent-color: #4a90d9;
          cursor: pointer;
        }

        .gazette-input-group {
          display: flex;
          gap: 10px;
        }

        .gazette-input-group input {
          min-width: 0;
          flex: 1;
          border: 1.5px solid #d6e6f5;
          border-radius: 8px;
          outline: none;
          background: #f7f9fd;
          color: #1e2d3d;
          padding: 11px 15px;
          font: inherit;
          font-size: 15px;
          font-weight: 500;
        }

        .gazette-input-group input::placeholder {
          color: #7a95b0;
          font-weight: 400;
        }

        .gazette-input-group input:focus {
          border-color: #4a90d9;
          background: #ffffff;
          box-shadow: 0 0 0 3px rgba(74, 144, 217, 0.12);
        }

        .gazette-input-group button {
          border: 0;
          border-radius: 8px;
          background: #4a90d9;
          color: #ffffff;
          padding: 11px 22px;
          font: inherit;
          font-size: 14px;
          font-weight: 600;
          cursor: pointer;
          white-space: nowrap;
        }

        .gazette-input-group button:hover:not(:disabled) {
          background: #2c6fad;
        }

        .gazette-input-group button:disabled {
          cursor: wait;
          opacity: 0.7;
        }

        .gazette-hint {
          margin: 9px 0 0;
          color: #7a95b0;
          font-size: 12px;
        }

        .gazette-error {
          margin-bottom: 18px;          border: 1px solid #f5c6c6;
          border-radius: 8px;
          background: #fff0f0;
          color: #b84f4f;
          padding: 13px 16px;
          font-size: 14px;
        }

        .gazette-result-card {
          padding: 27px;
        }

        .gazette-applicant-name {
          margin: 0 0 6px;
          color: #1e2d3d;
          font-size: 23px;
          font-weight: 650;
          letter-spacing: -0.35px;
        }

        .gazette-app-id {
          display: inline-block;
          margin-bottom: 21px;
          border-radius: 20px;
          background: #daeaf8;
          color: #2c6fad;
          padding: 3px 12px;
          font-size: 11px;
          font-weight: 650;
          letter-spacing: 1.3px;
          text-transform: uppercase;
        }

        .gazette-status-banner {
          margin-bottom: 23px;
          border-left: 3px solid #4a90d9;
          border-radius: 0 8px 8px 0;
          background: #daeaf8;
          color: #2c6fad;
          padding: 13px 15px;
          font-size: 14px;
          font-weight: 550;
          line-height: 1.5;
        }

        .gazette-print-button {
          display: inline-flex;
          align-items: center;
          justify-content: center;
          margin: -7px 0 24px;
          border-radius: 8px;
          background: #4a90d9;
          color: #ffffff;
          padding: 10px 16px;
          font-size: 13px;
          font-weight: 600;
          text-decoration: none;
        }

        .gazette-print-button:hover {
          background: #2c6fad;
        }

        .gazette-meta-grid {
          display: grid;
          grid-template-columns: 1fr 1fr;
          gap: 18px 24px;
          margin: 0;
        }

        .gazette-meta-item dt {
          margin-bottom: 3px;
          color: #7a95b0;
          font-size: 10px;
          font-weight: 650;
          letter-spacing: 1.7px;
          text-transform: uppercase;
        }

        .gazette-meta-item dd {
          margin: 0;
          color: #1e2d3d;
          font-size: 14px;
          font-weight: 550;
          overflow-wrap: anywhere;
        }

        .gazette-divider {
          margin: 22px 0 15px;
          border: 0;
          border-top: 1px solid #d6e6f5;
        }

        .gazette-source {
          color: #7a95b0;
          font-size: 12px;
          line-height: 1.7;
        }

        .gazette-source a {
          color: #4a90d9;
          text-decoration: none;
        }

        .gazette-source a:hover {
          text-decoration: underline;
        }

        .gazette-footer {
          margin-top: 38px;
          color: #7a95b0;
          text-align: center;
          font-size: 12px;
        }

        @media (max-width: 560px) {
          .gazette-page {
            padding: 30px 14px 50px;
          }

          .gazette-card,
          .gazette-result-card {
            padding: 20px;
          }

          .gazette-search-options {
            flex-direction: column;
            gap: 10px;
          }

          .gazette-input-group {
            flex-direction: column;
          }

          .gazette-input-group button {
            width: 100%;
          }

          .gazette-meta-grid {
            grid-template-columns: 1fr;
            gap: 15px;
          }
        }
      `}</style>
    </main>
  );
}


export default function DashboardPage() {
  const [searchQuery, setSearchQuery] = useState("");
  const [currentUser, setCurrentUser] = useState({
    username: "Admin User",
    role: "admin",
  });

  const [wallets, setWallets] = useState<WalletItem[]>([]);
  const [showWalletDetails, setShowWalletDetails] = useState(false);
  const [todayEntriesCount, setTodayEntriesCount] = useState(0);
  const [completedTodayCount, setCompletedTodayCount] = useState(0);
  const [totalCashCollection, setTotalCashCollection] = useState(0);

  const [showCreditVerificationPopup, setShowCreditVerificationPopup] = useState(false);
  const [creditVerifyMessage, setCreditVerifyMessage] = useState("");
  const [todayDate, setTodayDate] = useState("");
  const [showUpdateBubble, setShowUpdateBubble] = useState(false);
  useEffect(() => {
    let active = true;

    const checkForAppUpdates = async () => {
      try {
        const acceptedSha = localStorage.getItem("smart_akshaya_app_version") || "";
        const updateUrl = new URL("/api/app-updates", window.location.origin);
        if (acceptedSha) updateUrl.searchParams.set("since", acceptedSha);
        const response = await fetch(updateUrl.toString(), { cache: "no-store" });
        if (!response.ok) return;
        const data = await response.json();
        if (!active || !data?.success || !data?.hasUpdate || !data?.latestSha) return;

        const savedVersion = localStorage.getItem("smart_akshaya_app_version") || "";
        if (savedVersion === data.latestSha) return;

        const messages = Array.isArray(data.updates)
          ? data.updates
              .map((item: any) => String(item?.message || "").trim())
              .filter(Boolean)
          : [];

        setUpdateVersion(String(data.version || data.latestSha.slice(0, 7)));
        setUpdateCommit(String(data.latestSha));
        setUpdateItems(messages.length ? messages : ["Akshaya PKP has received a new update."]);
        setShowUpdateBubble(true);
      } catch {
        // An unavailable release check must never affect normal dashboard use.
      }
    };

    void checkForAppUpdates();
    return () => { active = false; };
  }, []);

  const [updateVersion, setUpdateVersion] = useState("Checking...");
  const [updateCommit, setUpdateCommit] = useState("");
  const [updateItems, setUpdateItems] = useState<string[]>([]);

  // Pending credit summary shown inside the attendance popup for the
  // currently logged-in staff/accountant.
  const [pendingCreditBills, setPendingCreditBills] = useState<any[]>([]);
  const [showAllCreditBills, setShowAllCreditBills] = useState(false);

  // Popup States for Tools
  const [showSslcModal, setShowSslcModal] = useState(false);
  const [showPhotoStudioModal, setShowPhotoStudioModal] = useState(false);
  const [showPassportToolModal, setShowPassportToolModal] = useState(false);
  const [showPdfToolkitModal, setShowPdfToolkitModal] = useState(false);
  const [showTranslatorModal, setShowTranslatorModal] = useState(false);
  const [showConverterModal, setShowConverterModal] = useState(false);
  const [showImageToTextModal, setShowImageToTextModal] = useState(false);
  const [showResumeBuilderModal, setShowResumeBuilderModal] = useState(false);
  const [showCustomerFormsModal, setShowCustomerFormsModal] = useState(false);

  // The Resume Builder already has two intentional inner scroll areas
  // (editor and live preview). Lock the dashboard page behind its fullscreen
  // modal so it does not add a third, unrelated scrollbar.
  useEffect(() => {
    if (!showResumeBuilderModal) return;

    const dashboardContent = document.querySelector<HTMLElement>(".dashboard-content");
    const previousDashboardOverflow = dashboardContent?.style.overflow;
    const previousDashboardOverflowY = dashboardContent?.style.overflowY;
    const previousBodyOverflow = document.body.style.overflow;

    if (dashboardContent) {
      dashboardContent.style.overflow = "hidden";
      dashboardContent.style.overflowY = "hidden";
    }
    document.body.style.overflow = "hidden";

    return () => {
      if (dashboardContent) {
        dashboardContent.style.overflow = previousDashboardOverflow || "";
        dashboardContent.style.overflowY = previousDashboardOverflowY || "";
      }
      document.body.style.overflow = previousBodyOverflow;
    };
  }, [showResumeBuilderModal]);
  const [showIncomeAffidavitModal, setShowIncomeAffidavitModal] = useState(false);
  const [showAadhaarGazetteModal, setShowAadhaarGazetteModal] = useState(false);
  const [showServiceDocumentGeneratorModal, setShowServiceDocumentGeneratorModal] = useState(false);
  const [showServiceDirectory, setShowServiceDirectory] = useState(false);
  const [statusCenterView, setStatusCenterView] = useState<"center" | "edistrict" | "gazette" | "aadhaar" | "aadhaar-name" | "pan" | "passport" | null>(null);
  const [isCustomizing, setIsCustomizing] = useState(false);
  const draggedItemIndex = useRef<number | null>(null);
  const draggedOverItemIndex = useRef<number | null>(null);

  // Release details are discovered automatically from GitHub commits.
  const [isDocumentListOpen, setIsDocumentListOpen] = useState(false);
  const [documentSearch, setDocumentSearch] = useState("");
  const [selectedDocumentService, setSelectedDocumentService] = useState<(typeof SERVICE_CATALOG)[number] | null>(null);
  const [documentLanguage, setDocumentLanguage] = useState<"en" | "ml">("en");
  const [expandedDocumentService, setExpandedDocumentService] = useState<string | null>(null);
  const documentPrintRef = useRef<HTMLDivElement>(null);

  const [isNotificationsOpen, setIsNotificationsOpen] = useState(false);
  const notificationRef = useRef<HTMLDivElement>(null);
  const notificationButtonRef = useRef<HTMLButtonElement>(null);
  const [notificationPopupPosition, setNotificationPopupPosition] = useState({ top: 0, left: 0 });

  const [isLatestEntryOpen, setIsLatestEntryOpen] = useState(false);
  const [latestEntry, setLatestEntry] = useState<LatestEntry | null>(null);
  const [latestEntryStaff, setLatestEntryStaff] = useState("ALL");
  const [latestEntryStaffList, setLatestEntryStaffList] = useState<string[]>([]);
  const [latestEntryLoading, setLatestEntryLoading] = useState(false);
  const latestEntryRef = useRef<HTMLDivElement>(null);
  const latestEntryButtonRef = useRef<HTMLButtonElement>(null);
  const [latestEntryPopupPosition, setLatestEntryPopupPosition] = useState({ top: 0, left: 0 });

  // Latest Billed Entry visibility follows the Feature Permissions page.
  // The two permissions are independent: Accountant Access controls Accountant/
  // Account Staff users, while Staff Access controls Staff users.
  const [latestEntryPermission, setLatestEntryPermission] = useState({
    accountantAccess: true,
    staffAccess: true,
  });

  const STATUS_QUICK_LINK: QuickLinkItem = {
    id: 12,
    name: "Status",
    url: "status-center",
    bgColor: "from-blue-600 to-cyan-600",
    isInternal: true,
  };

  const [quickLinks, setQuickLinks] = useState<QuickLinkItem[]>([
    {
      id: 1,
      name: "Percentage Calculator",
      url: "sslc-modal",
      bgColor: "from-purple-500 to-purple-600",
      isInternal: true,
    },
    {
      id: "photo-studio",
      name: "Photo Studio",
      url: "/tools/photo-studio",
      bgColor: "from-blue-600 to-teal-600",
      isInternal: true,
    },
    {
      id: 7,
      name: "Passport Size",
      url: "/tools/passport-size",
      bgColor: "from-rose-500 to-pink-600",
      isInternal: true,
    },
    {
      id: 8,
      name: "Translator",
      url: "/tools/translator",
      bgColor: "from-blue-600 to-cyan-600",
      isInternal: true,
    },
    {
      id: "pdf-tool",
      name: "PDF Tool",
      url: "/tools/pdf-toolkit",
      bgColor: "from-indigo-600 to-violet-700",
      isInternal: true,
    },
    {
      id: 9,
      name: "Converter Tool",
      url: "converter-modal",
      bgColor: "from-emerald-500 to-green-700",
      isInternal: true,
    },
    {
      id: 10,
      name: "Image To Text",
      url: "/tools/image-to-text",
      bgColor: "from-orange-500 to-red-600",
      isInternal: true,
    },
    {
  id: 11,
  name: "Resume Builder",
  url: "/resume-builder",
  bgColor: "from-cyan-500 to-blue-600",
  isInternal: true,
},
    {
      id: "income-affidavit",
      name: "Income Update",
      url: "/income-update",
      bgColor: "from-violet-600 to-fuchsia-600",
      isInternal: true,
    },
    {
      id: "affidavit-form-writer",
      name: "Affidavit & Form Writer",
      url: "/affidavit-writer",
      bgColor: "from-sky-600 to-blue-700",
      isInternal: true,
    },
    {
      id: "application-writer",
      name: "Application Writer",
      url: "/application-writer",
      bgColor: "from-sky-500 to-violet-600",
      isInternal: true,
    },
    {
      id: "aadhaar-gazette",
      name: "Aadhaar Gazette",
      url: "/tools/aadhaar-gazette",
      bgColor: "from-orange-500 to-red-600",
      isInternal: true,
    },
    {
      id: "service-document-generator",
      name: "Service Document Generator",
      url: "/tools/service-document-generator",
      bgColor: "from-cyan-500 to-blue-700",
      isInternal: true,
      addedOn: "2026-11-25",
    },
    {
      id: "customer-forms",
      name: "Customer Forms",
      url: "customer-forms-modal",
      bgColor: "from-emerald-600 to-teal-700",
      isInternal: true,
      addedOn: "2026-12-17",
    },
    {
      id: "aadhaar-name-change-check",
      name: "Aadhaar Name Check",
      url: "/tools/aadhaar-name-change",
      bgColor: "from-blue-600 to-violet-700",
      isInternal: true,
      addedOn: "2026-11-25",
    },
  ]);

  const [announcements, setAnnouncements] = useState<any[]>([]);
  const [serviceDirectory, setServiceDirectory] = useState<ServiceItem[]>([]);

  const router = useRouter();

  useEffect(() => {
const loadDashboardData = () => {
  try {
    const savedWallets = localStorage.getItem("managedWallets");

    if (savedWallets) {
      const parsedWallets = JSON.parse(savedWallets);

      setWallets(
        parsedWallets.map((wallet: any) => ({
          ...wallet,
          openingBalance: Number(wallet.openingBalance || 0),
          currentBalance: Number(wallet.currentBalance || 0),
        }))
      );
    } else {
      setWallets([]);
    }
  } catch (err) {
    console.error("Wallet load failed:", err);
    setWallets([]);
  }
      const savedBills = localStorage.getItem("savedBills");
      if (savedBills) {
        try {
          const bills = JSON.parse(savedBills);
          setTodayEntriesCount(bills.length);
          setCompletedTodayCount(bills.length);
          const totalCash = bills.reduce(
            (acc: number, curr: any) =>
              acc + (Number(curr.totalAmount) || Number(curr.amount) || 0),
            0
          );
          setTotalCashCollection(totalCash);
        } catch (e) {}
      }

      const savedQuickLinksOrder = localStorage.getItem("dashboard_quick_links_order");
      let baseTools = quickLinks;
      if (savedQuickLinksOrder) {
        try {
          const parsedOrder = JSON.parse(savedQuickLinksOrder);
          if (Array.isArray(parsedOrder) && parsedOrder.length > 0) {
            // Preserve the user's saved order, but merge in any tools added
            // in a newer version so new dashboard cards never disappear.
            // Migrate older saved layouts: Crop & Resize + PSC Creator now open one Photo Studio.
            const normalizedOrder: any[] = [];
            let photoStudioAdded = false;
            for (const item of parsedOrder) {
              const legacyUrl = String(item?.url || "");
              const legacyName = String(item?.name || "").toLowerCase();
              const isRemovedQuickTool =
                item?.isInternal !== false &&
                (
                  legacyUrl === "calculator-modal" ||
                  legacyUrl === "cash-counter-modal" ||
                  legacyUrl === "/document-creator" ||
                  legacyUrl === "document-creator" ||
                  legacyName === "calculator" ||
                  legacyName === "cash counter" ||
                  legacyName === "document creator"
                );
              if (isRemovedQuickTool) continue;
              const isLegacyPhotoTool =
                legacyUrl === "crop-resize-modal" ||
                legacyUrl === "psc-modal" ||
                legacyName === "crop & resize" ||
                legacyName === "psc creator";
              if (isLegacyPhotoTool) {
                if (!photoStudioAdded) {
                  normalizedOrder.push({
                    id: "photo-studio",
                    name: "Photo Studio",
                    url: "/tools/photo-studio",
                    bgColor: "from-blue-600 to-teal-600",
                    isInternal: true,
                  });
                  photoStudioAdded = true;
                }
                continue;
              }
              // Move legacy modal cards to their standalone routes so saved layouts do not keep launching old modals.
              if (legacyUrl === "resume-builder-modal" || legacyName === "resume builder") {
                normalizedOrder.push({ ...item, name: "Resume Builder", url: "/resume-builder", isInternal: true });
                continue;
              }
              if (legacyUrl === "income-affidavit-modal" || legacyName === "income affidavit" || legacyName === "income update") {
                normalizedOrder.push({ ...item, name: "Income Update", url: "/income-update", isInternal: true });
                continue;
              }
              if (legacyUrl === "/dashboard/affidavit-writer" || legacyUrl === "/affidavit-writer" || legacyName === "affidavit & form writer") {
                normalizedOrder.push({ ...item, name: "Affidavit & Form Writer", url: "/affidavit-writer", isInternal: true });
                continue;
              }
              const standaloneToolRoutes: Record<string, string> = {
                "sslc-modal": "sslc-modal",
                "/tools/sslc-calculator": "sslc-modal",
                "photo-studio-modal": "/tools/photo-studio",
                "/tools/photo-studio": "/tools/photo-studio",
                "crop-resize-modal": "/tools/photo-studio",
                "psc-modal": "/tools/photo-studio",
                "passport-size-modal": "/tools/passport-size",
                "/tools/passport-size": "/tools/passport-size",
                "translator-modal": "/tools/translator",
                "/tools/translator": "/tools/translator",
                "pdf-toolkit-modal": "/tools/pdf-toolkit",
                "/tools/pdf-toolkit": "/tools/pdf-toolkit",
                "converter-modal": "converter-modal",
                "/tools/land-area-converter": "converter-modal",
                "image-to-text-modal": "/tools/image-to-text",
                "/tools/image-to-text": "/tools/image-to-text",
                "aadhaar-gazette-modal": "/tools/aadhaar-gazette",
                "/tools/aadhaar-gazette": "/tools/aadhaar-gazette",
                "service-document-generator-modal": "/tools/service-document-generator",
                "/tools/service-document-generator": "/tools/service-document-generator",
                "aadhaar-name-check-modal": "/tools/aadhaar-name-change",
              };
              const legacyNameRoutes: Record<string, string> = {
                "sslc percentage": "sslc-modal",
                "photo studio": "/tools/photo-studio",
                "passport size": "/tools/passport-size",
                "translator": "/tools/translator",
                "pdf tool": "/tools/pdf-toolkit",
                "converter tool": "converter-modal",
                "image to text": "/tools/image-to-text",
                "aadhaar gazette": "/tools/aadhaar-gazette",
                "service document generator": "/tools/service-document-generator",
                "aadhaar name check": "/tools/aadhaar-name-change",
              };
              const legacyToolRoute = standaloneToolRoutes[legacyUrl] || legacyNameRoutes[legacyName];
              if (legacyToolRoute && item?.isInternal !== false) {
                normalizedOrder.push({ ...item, url: legacyToolRoute, isInternal: true });
                continue;
              }
              normalizedOrder.push(item);
            }
            const savedKeys = new Set(
              normalizedOrder.map((item: any) => String(item?.url || item?.id || ""))
            );
            const newlyAddedTools = quickLinks.filter(
              (item: any) => !savedKeys.has(String(item?.url || item?.id || ""))
            );
            baseTools = [...normalizedOrder, ...newlyAddedTools];
          }
        } catch (e) {}
      }

      // Keep the Status Center card available even when an older
      // saved dashboard layout does not contain it yet.
      if (!baseTools.some((item: any) => String(item?.url || "") === "status-center")) {
        baseTools = [...baseTools, STATUS_QUICK_LINK];
      }

      const customHubLinks = localStorage.getItem("hub_quick_links");
      if (customHubLinks) {
        try {
          const parsedCustom = JSON.parse(customHubLinks);
          const formattedCustom = parsedCustom.map((item: any) => ({
            id: item.id || Date.now() + Math.random(),
            name: item.name || "External Tool",
            url: item.url || "#",
            bgColor: "from-indigo-500 to-violet-600",
            isInternal: false,
          }));
          setQuickLinks([...baseTools, ...formattedCustom]);
        } catch (e) {
          setQuickLinks(baseTools);
        }
      } else {
        setQuickLinks(baseTools);
      }

// REPLACE ONLY THIS BLOCK

let loadedServices: any[] = [];

const savedManagedServices = localStorage.getItem("managedServices");

if (savedManagedServices) {
  try {
    const parsedServices = JSON.parse(savedManagedServices);

    if (Array.isArray(parsedServices)) {
      loadedServices = parsedServices;
    }
  } catch (err) {
    console.error("Error loading managedServices:", err);
  }
}

const filteredWithUrls = loadedServices
  .filter(
    (service: any) =>
      service.portalUrl &&
      service.portalUrl.trim() !== ""
  )
  .map((service: any) => ({
    id: service.id,
    title: service.name,
    url: service.portalUrl,
    note: service.portalUrl.replace(/^https?:\/\//, ""),
  }));

setServiceDirectory(filteredWithUrls);
    };

    loadDashboardData();

    const updateDateTime = () => {
      const now = new Date();
      setTodayDate(
        now.toLocaleDateString([], { weekday: "long", year: "numeric", month: "long", day: "numeric" })
      );
    };

    updateDateTime();
    const timer = setInterval(updateDateTime, 1000);

    const storedUser = localStorage.getItem("loggedInUser");
    if (storedUser) {
      try {
        const parsed = JSON.parse(storedUser);
        setCurrentUser({
          username: parsed.username || "Admin User",
          role: parsed.role || "staff",
        });

        // Restore the attendance-time credit overview. Only pending credit
        // bills belonging to the logged-in user are shown. Different versions
        // of the billing data used different staff identity field names, so
        // compare all known identity fields without changing the stored data.
        try {          let savedCreditBills = JSON.parse(
            localStorage.getItem("smart_akshaya_bills") || "[]"
          );

          // Remove the three old demo credit bills from this browser and
          // the shared Supabase store so they do not return after refresh.
          const isOldDemoCreditBill = (bill: any) => {
            const name = String(bill?.customerName ?? "").trim().toLowerCase();
            const mobile = String(bill?.mobileNumber ?? "").replace(/\D/g, "");
            const owed = Number(bill?.owedAmount ?? 0);
            const staffValues = [
              bill?.staffName,
              bill?.staff,
              bill?.staffUsername,
              bill?.username,
              bill?.createdBy,
              bill?.employeeName,
            ]
              .map((value) =>
                typeof value === "object"
                  ? [
                      value?.username,
                      value?.name,
                      value?.fullName,
                      value?.displayName,
                      value?.staffName,
                    ]
                      .filter(Boolean)
                      .join(" ")
                  : String(value ?? "")
              )
              .join(" ")
              .trim()
              .toLowerCase();

            // Legacy demo credit records that were used while testing the
            // Sahla staff dashboard. These are removed once from both local
            // and shared storage; newly created real credits are untouched.
            const legacyDemo =
              name === "irfan" &&
              mobile === "8589868773" &&
              [50, 1700, 167].includes(owed);

            const screenshotDemo =
              name === "irfan" &&
              owed === 2150 &&
              staffValues.includes("sahla") &&
              (mobile === "8589868773" ||
                mobile === "8589888773" ||
                !mobile);

            return legacyDemo || screenshotDemo;
          };

          if (Array.isArray(savedCreditBills)) {
            const cleanedLocalCreditBills = savedCreditBills.filter(
              (bill: any) => !isOldDemoCreditBill(bill)
            );

            if (cleanedLocalCreditBills.length !== savedCreditBills.length) {
              savedCreditBills = cleanedLocalCreditBills;
              localStorage.setItem(
                "smart_akshaya_bills",
                JSON.stringify(cleanedLocalCreditBills)
              );
            }

            void (async () => {
              try {
                const { data: centralRow, error: centralReadError } = await supabase
                  .from("feature_permissions")
                  .select("permissions")
                  .eq("id", CENTRAL_STORAGE_ROW_ID)
                  .maybeSingle();

                const centralPermissions = centralRow?.permissions as any;
                const remoteBills = centralPermissions?.data?.smart_akshaya_bills;

                if (!centralReadError && Array.isArray(remoteBills)) {
                  const cleanedRemoteBills = remoteBills.filter(
                    (bill: any) => !isOldDemoCreditBill(bill)
                  );

                  if (cleanedRemoteBills.length !== remoteBills.length) {
                    await supabase
                      .from("feature_permissions")
                      .update({
                        permissions: {
                          ...centralPermissions,
                          data: {
                            ...(centralPermissions.data || {}),
                            smart_akshaya_bills: cleanedRemoteBills,
                          },
                        },
                        updated_at: new Date().toISOString(),
                      })
                      .eq("id", CENTRAL_STORAGE_ROW_ID);
                  }
                }
              } catch (cleanupError) {
                console.warn("Demo credit cleanup could not update shared storage:", cleanupError);
              }
            })();
          }

          const normalizeStaffValue = (value: unknown) =>
            String(value ?? "")
              .trim()
              .replace(/\\s+/g, " ")
              .toLowerCase();

          const isAdminUser = String(parsed.role || "").trim().toLowerCase() === "admin";
          const loggedInUserValues = [
            parsed.username,
            parsed.name,
            parsed.fullName,
            parsed.displayName,
            parsed.staffName,
          ].map(normalizeStaffValue).filter(Boolean);

          if (Array.isArray(savedCreditBills)) {
            const outstandingCredits = savedCreditBills
              .filter((bill: any) => Number(bill?.owedAmount || 0) > 0)
              .filter((bill: any) => {
                if (isAdminUser) return true;
                const billStaffValues = [
                  bill?.staffName, bill?.staff, bill?.staffUsername,
                  bill?.username, bill?.createdBy, bill?.employeeName,
                ].flatMap((value) => {
                  if (value && typeof value === "object") {
                    return [value.username, value.name, value.fullName, value.displayName, value.staffName]
                      .map(normalizeStaffValue).filter(Boolean);
                  }
                  return [normalizeStaffValue(value)].filter(Boolean);
                });
                return billStaffValues.some((billStaff: string) => loggedInUserValues.includes(billStaff));
              })
              .sort((a: any, b: any) => {
                const aTime = new Date(a?.dateTime || a?.date || a?.createdAt || 0).getTime();
                const bTime = new Date(b?.dateTime || b?.date || b?.createdAt || 0).getTime();
                return Number.isFinite(aTime) && Number.isFinite(bTime) ? bTime - aTime : 0;
              });

            setPendingCreditBills(outstandingCredits);
            setShowAllCreditBills(false);
            setCreditVerifyMessage("");
            // Show the popup only when this account has outstanding credits
            // that have not yet been verified. Admin sees all staff credits.
            if (outstandingCredits.some((bill: any) => bill?.creditVerified !== true)) {
              setShowCreditVerificationPopup(true);
            } else {
              setShowCreditVerificationPopup(false);
            }
          } else {
            setPendingCreditBills([]);
            setShowCreditVerificationPopup(false);
          }
        } catch {
          setPendingCreditBills([]);
        }

        // Attendance is handled by the office QR flow; dashboard popup is for credit verification only.

        const savedAnnouncements = localStorage.getItem("hub_announcements");
        if (savedAnnouncements) {
          const parsedAnnouncements = JSON.parse(savedAnnouncements);
          const username = parsed.username || "Admin User";
          const hiddenKey = `hidden_notifications_${username}`;
          const hiddenIds = JSON.parse(localStorage.getItem(hiddenKey) || "[]");
          const filtered = parsedAnnouncements.filter((item: any) => {
            if (hiddenIds.includes(item.id)) return false;
            if (item.targetAll) return true;
            return item.selectedStaff?.includes(username);
          });
          setAnnouncements(filtered);
        }
      } catch (err) {}
    }

    const handleClickOutside = (event: MouseEvent) => {
      const target = event.target as Node;

      if (notificationRef.current && !notificationRef.current.contains(target)) {
        setIsNotificationsOpen(false);
      }

      if (latestEntryRef.current && !latestEntryRef.current.contains(target)) {
        const insideLatestPopup = (target as HTMLElement)?.closest?.("[data-latest-entry-popup]");
        if (!insideLatestPopup) setIsLatestEntryOpen(false);
      }
    };
    document.addEventListener("mousedown", handleClickOutside);

    return () => {
      document.removeEventListener("mousedown", handleClickOutside);
      clearInterval(timer);
    };
  }, []);

  useEffect(() => {
  if (!isNotificationsOpen) return;

  const updateNotificationPopupPosition = () => {
    const button = notificationButtonRef.current;
    if (!button) return;
    const rect = button.getBoundingClientRect();
    const popupWidth = Math.min(384, window.innerWidth - 24);
    const left = Math.max(12, Math.min(rect.right - popupWidth, window.innerWidth - popupWidth - 12));
    setNotificationPopupPosition({ top: rect.bottom + 8, left });
  };

  updateNotificationPopupPosition();
  window.addEventListener("resize", updateNotificationPopupPosition);
  window.addEventListener("scroll", updateNotificationPopupPosition, true);
  return () => {
    window.removeEventListener("resize", updateNotificationPopupPosition);
    window.removeEventListener("scroll", updateNotificationPopupPosition, true);
  };
  }, [isNotificationsOpen]);

  useEffect(() => {
  if (!isLatestEntryOpen) return;


    const updateLatestEntryPopupPosition = () => {
      const button = latestEntryButtonRef.current;
      if (!button) return;

      const rect = button.getBoundingClientRect();
      const popupWidth = Math.min(416, window.innerWidth - 24);
      const sidePadding = 12;

      const left = Math.max(sidePadding, Math.min(rect.right - popupWidth, window.innerWidth - popupWidth - sidePadding));

      // Keep the popup clearly below the topbar so the trigger icon remains visible.
      const top = rect.bottom + 14;
      setLatestEntryPopupPosition({ top, left });
    };

    const frame = window.requestAnimationFrame(updateLatestEntryPopupPosition);
    window.addEventListener("resize", updateLatestEntryPopupPosition);
    window.addEventListener("scroll", updateLatestEntryPopupPosition, true);

    return () => {
      window.cancelAnimationFrame(frame);
      window.removeEventListener("resize", updateLatestEntryPopupPosition);
      window.removeEventListener("scroll", updateLatestEntryPopupPosition, true);
    };
  }, [isLatestEntryOpen]);

  const refreshLatestEntry = async (requestedStaff = latestEntryStaff) => {
    setLatestEntryLoading(true);

    try {
      const localPerformance = readLocalArray("performanceRecords");
      const localServices = readLocalArray("serviceEntries");
      const localDeleted = new Set(readLocalArray("deletedBillIds").map(String));

      let remoteStore: Record<string, any[]> | null = null;
      try {
        remoteStore = await loadCentralDashboardStore();
      } catch {
        remoteStore = null;
      }

      const performanceRecords = parseArray(remoteStore?.performanceRecords).length
        ? parseArray(remoteStore?.performanceRecords)
        : localPerformance;

      const serviceEntries = parseArray(remoteStore?.serviceEntries).length
        ? parseArray(remoteStore?.serviceEntries)
        : localServices;

      const mergedPerformance = new Map<string, any>();

      [...performanceRecords, ...localPerformance].forEach((record: any, index: number) => {
        if (!record || typeof record !== "object") return;

        const key = String(
          record.billId ||
          record.id ||
          `${record.staffName || "staff"}-${record.timestamp || record.date || index}`
        );

        if (!mergedPerformance.has(key)) {
          mergedPerformance.set(key, record);
        }
      });

      const mergedServices = new Map<string, any>();
      [...serviceEntries, ...localServices].forEach((entry: any, index: number) => {
        if (!entry || typeof entry !== "object") return;

        const key = String(
          entry.id ||
          `${entry.billId || "bill"}-${entry.serviceName || entry.service || "service"}-${index}`
        );

        if (!mergedServices.has(key)) {
          mergedServices.set(key, entry);
        }
      });

      const allServices = Array.from(mergedServices.values());

      const staffNames = Array.from(
        new Set(
          Array.from(mergedPerformance.values())
            .map((record: any) => String(record.staffName || record.staff || "").trim())
            .filter(Boolean)
        )
      ).sort((a, b) => a.localeCompare(b));

      setLatestEntryStaffList(staffNames);

      const candidates = Array.from(mergedPerformance.values())
        .filter((record: any) => {
          const billKey = String(record.billId || record.id || "").trim();
          if (billKey && localDeleted.has(billKey)) return false;

          const staffName = String(record.staffName || record.staff || "").trim();
          return requestedStaff === "ALL" || staffName === requestedStaff;
        })
        .sort((a: any, b: any) => {
          const aTime = new Date(a.timestamp || a.createdAt || a.dateTime || a.date || 0).getTime();
          const bTime = new Date(b.timestamp || b.createdAt || b.dateTime || b.date || 0).getTime();
          return bTime - aTime;
        });

      const latest = candidates[0];

      if (!latest) {
        setLatestEntry(null);
        return;
      }

      const billId = String(latest.billId || latest.id || "").trim();

      const billServices = allServices.filter(
        (entry: any) =>
          String(entry.billId || entry.billID || entry.invoiceId || "").trim() === billId
      );

      const uniqueServiceNames = Array.from(
        new Set(
          billServices
            .map((entry: any) => String(entry.serviceName || entry.service || entry.name || "").trim())
            .filter(Boolean)
        )
      );

      const serviceName =
        uniqueServiceNames.length > 0
          ? uniqueServiceNames.join(" + ")
          : String(latest.serviceName || latest.service || "Service");

      const calculatedServiceTotal = billServices.reduce(
        (sum: number, entry: any) =>
          sum + (Number(entry.totalAmount) || Number(entry.total) || 0),
        0
      );

      setLatestEntry({
        billId,
        staffName: String(latest.staffName || latest.staff || "Admin"),
        customerName: String(latest.customerName || latest.name || "Walk-in"),
        phone: String(latest.phone || latest.customerPhone || latest.mobile || "-"),
        serviceName,
        totalAmount: Number(latest.totalAmount) || calculatedServiceTotal || 0,
        totalPaid: Number(latest.totalPaid ?? latest.paidAmount ?? latest.receivedAmount) || 0,
        balance: Number(latest.balance ?? latest.owedAmount ?? latest.pendingAmount) || 0,
        dateTime: String(latest.dateTime || latest.date || latest.timestamp || "-"),
        timestamp: String(latest.timestamp || latest.createdAt || latest.dateTime || latest.date || ""),
      });
    } catch (error) {
      console.error("Failed to load latest billed entry:", error);
      setLatestEntry(null);
    } finally {
      setLatestEntryLoading(false);
    }
  };

  const handleLatestEntryToggle = async () => {
    const nextOpen = !isLatestEntryOpen;
    setIsLatestEntryOpen(nextOpen);

    if (nextOpen) {
      await refreshLatestEntry("ALL");
    }
  };

  const handleLatestEntryStaffChange = async (staff: string) => {
    setLatestEntryStaff(staff);
    await refreshLatestEntry(staff);
  };

  const handleClearAllNotifications = () => {
    const username = currentUser.username;
    const hiddenKey = `hidden_notifications_${username}`;
    const hiddenIds = announcements.map((item) => item.id);
    localStorage.setItem(hiddenKey, JSON.stringify(hiddenIds));
    setAnnouncements([]);
  };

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

  useEffect(() => {
    let cancelled = false;

    const loadLatestEntryPermission = async () => {
      try {
        const { data, error } = await supabase
          .from("feature_permissions")
          .select("permissions")
          .eq("id", 1)
          .maybeSingle();

        if (error || !data?.permissions || cancelled) return;

        const permissions = Array.isArray(data.permissions)
          ? data.permissions
          : [];

        const latestPermission = permissions.find(
          (item: any) =>
            item?.featureName === "Latest Billed Entry" ||
            String(item?.id) === "17"
        );

        if (latestPermission) {
          setLatestEntryPermission({
            accountantAccess: latestPermission.accountantAccess !== false,
            staffAccess: latestPermission.staffAccess !== false,
          });
        }
      } catch {
        // Keep the existing default access if permissions cannot be read.
      }
    };

    loadLatestEntryPermission();

    return () => {
      cancelled = true;
    };
  }, []);

  const handleSaveLayout = () => {
    localStorage.setItem("dashboard_quick_links_order", JSON.stringify(quickLinks));
    setIsCustomizing(false);
  };

  const netWalletBalance = wallets.reduce((acc, curr) => acc + curr.currentBalance, 0);
  const isAdmin = currentUser.role.toLowerCase().trim() === "admin";
  const normalizedRole = currentUser.role.toLowerCase().trim();
  const isAccountantRole =
    normalizedRole === "accountant" ||
    normalizedRole === "account" ||
    normalizedRole === "accounts" ||
    normalizedRole === "account staff" ||
    normalizedRole === "accounts staff" ||
    normalizedRole.includes("accountant") ||
    normalizedRole.includes("account staff") ||
    normalizedRole.includes("accounts staff");

  // Keep the Latest Billed Entry trigger visible in the dashboard header.
  // Its popup/data loading remains unchanged.
  const canViewLatestEntry = true;

  const displayRoleTitle = isAdmin ? "Admin User" : `${currentUser.username} User`;

  const filteredServices = serviceDirectory.filter(
    (s) =>
      (s.title && s.title.toLowerCase().includes(searchQuery.toLowerCase())) ||
      (s.note && s.note.toLowerCase().includes(searchQuery.toLowerCase()))
  );

  const verifyTodaysCredits = async () => {
    const identity = (item: any) => String(item?.id || item?.billNumber || [item?.customerName, item?.mobileNumber, item?.date, item?.staffName].join('|'));
    const creditIdsToVerify = new Set(pendingCreditBills.map(identity));
    const verifiedAt = new Date().toISOString();
    try {
      const { data: centralRow, error: readError } = await supabase.from('feature_permissions').select('permissions').eq('id', CENTRAL_STORAGE_ROW_ID).maybeSingle();
      if (readError) throw readError;
      const centralPermissions = (centralRow?.permissions || {}) as any;
      const remoteBills = centralPermissions?.data?.smart_akshaya_bills;
      if (Array.isArray(remoteBills)) {
        const updatedRemoteBills = remoteBills.map((item: any) => creditIdsToVerify.has(identity(item)) ? { ...item, creditVerified: true, creditVerifiedAt: verifiedAt, creditVerifiedBy: currentUser.username } : item);
        const { error: writeError } = await supabase.from('feature_permissions').update({ permissions: { ...centralPermissions, data: { ...(centralPermissions.data || {}), smart_akshaya_bills: updatedRemoteBills } }, updated_at: verifiedAt }).eq('id', CENTRAL_STORAGE_ROW_ID);
        if (writeError) throw writeError;
      }
      const localBills = JSON.parse(localStorage.getItem('smart_akshaya_bills') || '[]');
      if (Array.isArray(localBills)) {
        const updatedLocalBills = localBills.map((item: any) => creditIdsToVerify.has(identity(item)) ? { ...item, creditVerified: true, creditVerifiedAt: verifiedAt, creditVerifiedBy: currentUser.username } : item);
        localStorage.setItem('smart_akshaya_bills', JSON.stringify(updatedLocalBills));
      }
      setPendingCreditBills((items) => items.map((item: any) => ({ ...item, creditVerified: true, creditVerifiedAt: verifiedAt, creditVerifiedBy: currentUser.username })));
      setCreditVerifyMessage('');
    } catch (error) {
      console.error('Credit verification could not be saved:', error);
      setCreditVerifyMessage('Verification could not be saved. Please try again.');
    }
  };
  const areStaffCreditsVerified = pendingCreditBills.length > 0 && pendingCreditBills.every((bill: any) => bill?.creditVerified === true);
  return (
    <div className="relative min-h-full overflow-x-hidden bg-transparent p-2 sm:p-3 lg:p-4 xl:p-5">
      <div className="smart-akshaya-tool-layer contents">
        {showSslcModal && <SSLCCalculatorTool onClose={() => setShowSslcModal(false)} />}
        {showPhotoStudioModal && <PhotoStudioTool onClose={() => setShowPhotoStudioModal(false)} />}
        {showPassportToolModal && <PassportSize onClose={() => setShowPassportToolModal(false)} />}
        {showPdfToolkitModal && <PDFToolkitTool onClose={() => setShowPdfToolkitModal(false)} />}
        {showTranslatorModal && <TranslatorTool onClose={() => setShowTranslatorModal(false)} />}
        {showConverterModal && <LandAreaConverterTool onClose={() => setShowConverterModal(false)} />}
        {showImageToTextModal && <ImageToTextTool onClose={() => setShowImageToTextModal(false)} />}
        {showIncomeAffidavitModal && <IncomeAffidavitTool onClose={() => setShowIncomeAffidavitModal(false)} />}
        {showAadhaarGazetteModal && <AadhaarGazetteTool onClose={() => setShowAadhaarGazetteModal(false)} />}
        {showServiceDocumentGeneratorModal && <ServiceDocumentGeneratorTool onClose={() => setShowServiceDocumentGeneratorModal(false)} />}
        {showCustomerFormsModal && (
          <div className="fixed inset-0 z-[10050] flex items-center justify-center bg-slate-950/60 p-3 backdrop-blur-sm" onMouseDown={(e) => { if (e.target === e.currentTarget) setShowCustomerFormsModal(false); }}>
            <section className="w-full max-w-3xl overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl">
              <header className="flex items-center justify-between border-b border-slate-100 bg-slate-50 px-5 py-4">
                <div><p className="text-[10px] font-bold uppercase tracking-[0.18em] text-emerald-700">Utilities</p><h2 className="mt-1 text-xl font-extrabold text-slate-900">Customer Forms</h2><p className="mt-1 text-xs text-slate-500">Choose a form to open the Malayalam online application.</p></div>
                <button type="button" onClick={() => setShowCustomerFormsModal(false)} aria-label="Close Customer Forms" className="rounded-lg px-3 py-1 text-2xl text-slate-400 hover:bg-slate-200">×</button>
              </header>
              <div className="grid gap-3 p-5 sm:grid-cols-3">
                {[
                  { title: "Income Affidavit", subtitle: "വരുമാന സാക്ഷ്യപത്രം", url: "https://akshayahub.in/Pages/IncomeAffidavit.aspx?lang=ml&t=10b09ec1fabb46eb995586d6f3b8cf2c" },
                  { title: "Police Clearance", subtitle: "പോലീസ് ക്ലിയറൻസ്", url: "https://akshayahub.in/Pages/PoliceClearance.aspx?lang=ml&t=6e5e16bbe7bb4a20bc7644089d5d3703" },
                  { title: "Ration Card Reduction", subtitle: "റേഷൻ കാർഡ് കുറയ്ക്കൽ", url: "https://akshayahub.in/Pages/RationCardReduction.aspx?lang=ml&t=d27d965f1a304a8080ee783385b2db34" },
                ].map((form) => (
                  <a key={form.title} href={form.url} target="_blank" rel="noopener noreferrer" className="group flex min-h-32 flex-col justify-center rounded-xl border border-slate-200 border-t-4 border-t-emerald-600 bg-white p-4 text-center shadow-sm transition hover:-translate-y-0.5 hover:border-emerald-300 hover:bg-emerald-50/50 hover:shadow-md">
                    <span className="text-sm font-extrabold text-slate-800 group-hover:text-emerald-800">{form.title}</span>
                    <span className="mt-2 text-xs text-slate-500">{form.subtitle}</span>
                    <span className="mt-4 inline-flex items-center justify-center gap-1 text-[11px] font-bold text-emerald-700">Open Form <ExternalLink size={13}/></span>
                  </a>
                ))}
              </div>
              <footer className="border-t border-slate-100 bg-slate-50 px-5 py-3 text-[11px] text-slate-500">Complete the form on AkshayaHub, download the PDF, and send it to the Akshaya centre. No customer submissions are stored in this tool.</footer>
            </section>
          </div>
        )}
        {showResumeBuilderModal && (
  <div
    className="fixed inset-0 z-[10000] flex items-stretch justify-stretch bg-slate-950/55 backdrop-blur-[6px]"
    onMouseDown={(e) => {
      if (e.target === e.currentTarget) {
        setShowResumeBuilderModal(false);
      }
    }}
  >
    <div className="relative h-[100dvh] w-full max-w-none overflow-hidden rounded-none bg-slate-100 shadow-2xl dark:bg-slate-950">
      <button
        type="button"
        aria-label="Close Resume Builder"
        onClick={() => setShowResumeBuilderModal(false)}
        className="absolute right-3 top-3 z-[100] flex h-10 w-10 items-center justify-center rounded-full border border-slate-200 bg-white/95 text-xl font-bold text-slate-600 shadow-lg"
      >
        ×
      </button>

      <div className="h-full min-h-0 overflow-hidden">
        <ResumeBuilder />
      </div>
    </div>
  </div>
)}
      </div>

      {showCreditVerificationPopup && pendingCreditBills.length > 0 && (
        <div className='fixed inset-0 z-[9999] flex items-center justify-center bg-slate-950/65 p-4 backdrop-blur-md'>
          <section role='dialog' aria-modal='true' aria-labelledby='staff-credit-title' className='premium-enter relative w-full max-w-md overflow-hidden rounded-[26px] border border-white/80 bg-white/95 shadow-[0_30px_80px_rgba(15,23,42,0.32)]'>
            <header className='relative bg-gradient-to-br from-indigo-600 via-teal-600 to-amber-500 px-5 py-5 pr-14 text-white'>
              <button type='button' aria-label='Close credit verification' title='Close' onClick={() => setShowCreditVerificationPopup(false)} className='absolute right-3 top-3 flex h-8 w-8 items-center justify-center rounded-full border border-white/30 bg-white/15 text-xl font-bold text-white transition hover:bg-white/25'>×</button>
              <p className='text-[10px] font-extrabold uppercase tracking-[0.18em] text-white/75'>{String(currentUser.role).toLowerCase() === 'admin' ? 'All Staff Credit Summary' : 'Staff Credit Summary'}</p>
              <h2 id='staff-credit-title' className='mt-1 text-xl font-black tracking-tight'>{String(currentUser.role).toLowerCase() === 'admin' ? 'All Staff Credit List' : 'Your Credit List'}</h2>
              <p className='mt-1 text-xs font-medium text-white/85'>{String(currentUser.role).toLowerCase() === 'admin' ? 'All staff' : currentUser.username} · {pendingCreditBills.length} pending credit bill{pendingCreditBills.length === 1 ? '' : 's'}</p>
            </header>
            <div className='max-h-[58vh] space-y-3 overflow-y-auto p-4 sm:p-5'>
              {pendingCreditBills.slice(0, showAllCreditBills ? pendingCreditBills.length : 3).map((bill: any, index: number) => {
                const billKey = String(bill?.id || bill?.billNumber || [bill?.customerName, bill?.mobileNumber, bill?.date, index].join('|'));
                return (
                  <article key={billKey} className='rounded-2xl border border-slate-200 bg-white p-4 shadow-sm'>
                    <div className='flex items-start justify-between gap-3'>
                      <div className='min-w-0'>
                        <h3 className='truncate text-sm font-black text-slate-800'>{bill?.customerName || 'Customer'}</h3>
                        <p className='mt-1 text-xs text-slate-500'>{bill?.mobileNumber || bill?.customerPhone || 'No mobile number'}</p>
                        {bill?.billNumber && <p className='mt-1 text-[11px] text-slate-400'>Bill: {bill.billNumber}</p>}
                      </div>
                      <p className='shrink-0 text-base font-black text-rose-600'>₹{Number(bill?.owedAmount || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}</p>
                    </div>
                    <p className='mt-2 border-t border-slate-100 pt-2 text-[11px] font-semibold text-slate-500'>{bill?.date || 'Today'}</p>
                  </article>
                );
              })}
              {pendingCreditBills.length > 3 && (
                <button
                  type='button'
                  onClick={() => setShowAllCreditBills((value) => !value)}
                  aria-expanded={showAllCreditBills}
                  className='mx-auto flex items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-bold text-indigo-700 transition hover:bg-indigo-50'
                >
                  {showAllCreditBills ? 'Show less' : `Show all ${pendingCreditBills.length} credits`}
                  <span aria-hidden='true' className='text-base leading-none'>{showAllCreditBills ? '⌃' : '⌄'}</span>
                </button>
              )}
              {creditVerifyMessage && <p role='status' className='rounded-xl bg-amber-50 p-3 text-xs font-semibold text-amber-800'>{creditVerifyMessage}</p>}
              <div className='pt-1'>
                {areStaffCreditsVerified ? (
                  <div role='status' className='flex w-full items-center justify-center gap-2 rounded-2xl border border-emerald-200 bg-emerald-50 px-5 py-4 text-sm font-black text-emerald-700'><CheckCircle2 size={22} className='text-emerald-600' /> Credit Verified</div>
                ) : (
                  <button type='button' onClick={() => void verifyTodaysCredits()} className='flex w-full items-center justify-center gap-2 rounded-2xl bg-gradient-to-r from-indigo-600 via-teal-600 to-emerald-600 px-5 py-4 text-sm font-black text-white shadow-[0_12px_28px_rgba(13,148,136,0.25)] transition hover:-translate-y-0.5'>Verify All Credits</button>
                )}
              </div>
            </div>
          </section>
        </div>
      )}
      {showUpdateBubble && typeof document !== "undefined" && createPortal((
        <div role="dialog" aria-label="New update available" className="premium-enter pointer-events-auto fixed bottom-6 right-6 z-[2147483000] w-[18rem] max-w-[calc(100vw-2rem)] overflow-hidden rounded-[22px] border border-white/70 bg-white/95 shadow-[0_24px_60px_rgba(15,23,42,0.32)] backdrop-blur-xl">
          <div className="flex items-center gap-3 bg-gradient-to-br from-indigo-600 via-teal-600 to-amber-500 px-4 py-4 text-white">
            <div className="premium-tilt flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/25">
              <Rocket size={18} />
            </div>
            <div className="min-w-0">
              <h3 className="flex items-center gap-1 text-sm font-black">
                New Update Available <Sparkles size={13} className="text-amber-200" />
              </h3>
              <p className="text-[10px] font-medium text-indigo-50/90">Version {updateVersion}</p>
            </div>
          </div>

          <div className="p-4">
            <p className="mb-2 text-[9px] font-black uppercase tracking-[0.14em] text-slate-400">What&apos;s new</p>
            <ul className="mb-4 space-y-1.5">
              {updateItems.map((item, index) => (
                <li key={`${index}-${item}`} className="flex items-start gap-2 text-[11px] leading-4 text-slate-600">
                  <CheckCircle2 size={13} className="mt-0.5 shrink-0 text-teal-600" />
                  <span>{item}</span>
                </li>
              ))}
            </ul>
            <button
              onClick={() => {
                localStorage.setItem("smart_akshaya_app_version", updateCommit);
                setShowUpdateBubble(false);
                window.location.reload();
              }}
              className="w-full rounded-xl bg-gradient-to-r from-indigo-600 to-teal-600 py-2.5 text-xs font-black text-white shadow-md transition hover:-translate-y-0.5 hover:shadow-lg"
            >
              Update Now
            </button>
          </div>
        </div>
      ), document.body)}

      <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden" aria-hidden="true">
        <div className="absolute -left-24 -top-24 h-80 w-80 rounded-full bg-indigo-500/10 blur-3xl" />
        <div className="absolute right-0 top-1/4 h-96 w-96 rounded-full bg-teal-500/10 blur-3xl" />
        <div className="absolute bottom-0 left-1/3 h-80 w-80 rounded-full bg-amber-400/10 blur-3xl" />
      </div>

      <div className="dashboard-page-frame relative z-[100] isolate mx-auto w-full max-w-[1600px] space-y-2.5 pb-5">
        <div className="dashboard-topbar relative flex items-center justify-between rounded-2xl border border-white/70 bg-white/80 px-4 py-2 shadow-[0_12px_40px_rgba(15,23,42,0.08)] backdrop-blur-xl mb-0">
          <div>
            <h2 className="text-lg font-bold text-slate-800">Dashboard</h2>
          </div>

          <div className="dashboard-topbar-actions flex items-center gap-2" style={{ display: "flex", alignItems: "center", gap: 8, flexShrink: 0, position: "relative", zIndex: 50, visibility: "visible", opacity: 1 }}>
            <div className="relative" ref={notificationRef}>
              <button
                type="button"
                ref={notificationButtonRef}
                onClick={() => setIsNotificationsOpen(!isNotificationsOpen)}
                className="notification-trigger relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-700 shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-slate-50 hover:shadow-md"
                style={{ display: "flex", width: 40, minWidth: 40, height: 40, alignItems: "center", justifyContent: "center", padding: 8, color: "#334155", backgroundColor: "#ffffff", borderColor: "#cbd5e1", opacity: 1, visibility: "visible" }}
                aria-label="Notifications"
                title="Notifications"
              >
                <Bell size={19} aria-hidden="true" style={{ color: "#334155", stroke: "#334155", opacity: 1 }} />
                {announcements.length > 0 && (
                  <span className="absolute top-1 right-1 w-2.5 h-2.5 bg-rose-500 rounded-full ring-2 ring-white"></span>
                )}
              </button>

            {isNotificationsOpen && typeof document !== "undefined" &&
              createPortal(
              <div
                className="fixed z-[2147483647] w-[min(24rem,calc(100vw-1.5rem))] max-h-[calc(100vh-1.5rem)] overflow-y-auto overflow-x-hidden bg-white rounded-2xl shadow-[0_18px_45px_rgba(15,23,42,0.18)] border border-slate-100 animate-in fade-in slide-in-from-top-2"
                style={{ top: notificationPopupPosition.top, left: notificationPopupPosition.left }}
                onMouseDown={(event) => event.stopPropagation()}
              >
                <div className="p-4 border-b border-slate-100 flex justify-between items-center bg-white">
                  <div>
                    <h4 className="font-bold text-slate-800 text-sm">Notifications</h4>
                    <p className="text-xs text-slate-500">{announcements.length} unread message(s)</p>
                  </div>
                  {announcements.length > 0 && (
                    <button
                      onClick={handleClearAllNotifications}
                      className="text-xs font-semibold text-emerald-600 hover:text-emerald-700 flex items-center gap-1 bg-emerald-50 px-2.5 py-1 rounded-md transition"
                    >
                      Clear All
                    </button>
                  )}
                </div>
                <div className="max-h-80 overflow-y-auto divide-y divide-slate-50">
                  {announcements.length === 0 ? (                    <div className="p-8 text-center text-slate-400 text-sm">No new notifications.</div>
                  ) : (
                    announcements.map((item) => (
                      <div key={item.id} className="p-4 hover:bg-slate-50/80 transition flex items-start gap-3 relative">
                        <span className="absolute top-4 left-3 w-2 h-2 bg-emerald-500 rounded-full mt-1"></span>
                        <div className="p-2.5 bg-emerald-50 text-emerald-600 rounded-xl shrink-0 ml-2">
                          <Megaphone size={18} />
                        </div>
                        <div className="flex-1 min-w-0">
                          <div className="flex justify-between items-baseline">
                            <p className="text-sm font-bold text-slate-800 truncate">{item.title}</p>
                            <span className="text-[10px] text-slate-400 shrink-0">{item.date}</span>
                          </div>
                          {item.subtitle && <p className="text-xs font-semibold text-slate-600 mt-0.5">{item.subtitle}</p>}
                          <p className="text-xs text-slate-500 mt-1">{item.content}</p>
                        </div>
                      </div>
                    ))
                  )}
                </div>
              </div>,
              document.body
            )}
            </div>

            {canViewLatestEntry && (
            <div className="relative z-[20]" ref={latestEntryRef}>
              <button
                type="button"
                ref={latestEntryButtonRef}
                onClick={handleLatestEntryToggle}
                className={`latest-billed-entry-trigger relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-indigo-600 bg-indigo-600 text-white shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:bg-indigo-700 hover:shadow-md ${isLatestEntryOpen ? "ring-2 ring-indigo-200" : ""}`}
                style={{ display: "flex", width: 40, minWidth: 40, height: 40, alignItems: "center", justifyContent: "center", padding: 0, color: "#ffffff", backgroundColor: "#4f46e5", borderColor: "#4f46e5", opacity: 1, visibility: "visible" }}
                aria-label="Latest billed entry"
                title="Latest billed entry"
              >
                <FileText size={20} strokeWidth={2.5} aria-hidden="true" style={{ color: "#ffffff", stroke: "#ffffff" }} />
              </button>
            </div>
            )}
            <button type="button" onClick={() => { setIsDocumentListOpen(true); setSelectedDocumentService(null); setDocumentSearch(""); }} className="relative flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-sky-200 bg-white text-sky-700 shadow-sm hover:bg-sky-50" aria-label="Website document list" title="Website Document List"><Globe size={19} /></button>
          </div>
        </div>
        {isDocumentListOpen && typeof document !== "undefined" && createPortal(
          <div className="fixed inset-0 z-[2147483000] flex items-center justify-center bg-slate-950/45 p-3" onMouseDown={(event) => { if (event.target === event.currentTarget) { setIsDocumentListOpen(false); setExpandedDocumentService(null); } }}>
            <section className="w-full max-w-lg max-h-[82vh] overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-2xl" onMouseDown={(event) => event.stopPropagation()}>
              <header className="flex items-center justify-between border-b border-slate-100 px-4 py-3">
                <div><h3 className="text-sm font-extrabold text-slate-800">Website Services</h3><p className="mt-0.5 text-[11px] text-slate-500">Select a service to view required documents.</p></div>
                <div className="flex items-center gap-2">
                  <div className="flex rounded-full border border-slate-200 bg-slate-50 p-0.5">
                    <button type="button" onClick={() => setDocumentLanguage("en")} className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${documentLanguage==="en"?"bg-emerald-600 text-white":"text-slate-500"}`}>EN</button>
                    <button type="button" onClick={() => setDocumentLanguage("ml")} className={`rounded-full px-2.5 py-1 text-[10px] font-bold ${documentLanguage==="ml"?"bg-emerald-600 text-white":"text-slate-500"}`}>ML</button>
                  </div>
                  <button type="button" onClick={() => {setIsDocumentListOpen(false);setExpandedDocumentService(null);}} className="rounded-lg px-2 py-1 text-lg text-slate-400 hover:bg-slate-100" aria-label="Close">×</button>
                </div>
              </header>
              <div className="p-3">
                <input value={documentSearch} onChange={(event) => setDocumentSearch(event.target.value)} placeholder="Search services..." className="mb-2 h-10 w-full rounded-xl border border-slate-200 px-3 text-sm text-slate-800 outline-none focus:border-emerald-400" autoFocus />
                <div className="max-h-[64vh] overflow-y-auto rounded-xl border border-slate-100">
                  {SERVICE_CATALOG.filter((service) => (service.name + " " + service.ml).toLowerCase().includes(documentSearch.toLowerCase())).map((service) => {
                    const expanded=expandedDocumentService===service.name;
                    const normalizeServiceName=(value:string)=>value.normalize("NFKC").toLowerCase().replace(/[^\p{L}\p{N}]+/gu,"").trim();
                    const serviceKey=normalizeServiceName(service.name);
                    const matched=serviceDirectory.find((item)=>normalizeServiceName(item.title||item.name||item.serviceName||"")===serviceKey);
                    const rawServiceUrl=matched?.url||matched?.webUrl||matched?.link;
                    const serviceUrl=rawServiceUrl && (rawServiceUrl.trim().toLowerCase().startsWith("https://") || rawServiceUrl.trim().toLowerCase().startsWith("http://")) ? rawServiceUrl.trim() : undefined;
                    const title=documentLanguage==="ml"?service.ml:service.name;
                    const docs=service.docs.map((item,index)=>({label:documentLanguage==="ml"?item.ml:item.en,index:index+1}));
                    return <article key={service.name} className="border-b border-slate-100 last:border-b-0">
                      <div role="button" tabIndex={0} onClick={() => setExpandedDocumentService(expanded?null:service.name)} onKeyDown={(event) => { if(event.key==="Enter"||event.key===" "){event.preventDefault();setExpandedDocumentService(expanded?null:service.name);} }} aria-expanded={expanded} className="flex min-h-12 cursor-pointer items-center gap-2 px-3 py-2 hover:bg-emerald-50/60">
                        <div className="min-w-0 flex-1 py-1 text-left">
                          {serviceUrl ? <a href={serviceUrl} target="_self" rel="noopener noreferrer" onClick={(event)=>event.stopPropagation()} className="block truncate text-xs font-extrabold text-slate-800 hover:text-emerald-700 hover:underline">{title}</a> : <span className="block truncate text-xs font-extrabold text-slate-800">{title}</span>}
                          <span className="mt-0.5 block truncate text-[10px] text-slate-400">{documentLanguage==="ml"?service.name:service.ml}</span>
                        </div>
                        {serviceUrl ? <a href={serviceUrl} target="_self" rel="noopener noreferrer" onClick={(event)=>event.stopPropagation()} title="Open service website" className="shrink-0 rounded-md p-2 text-emerald-700 hover:bg-emerald-50"><ExternalLink size={15}/></a> : null}
                      </div>
                      {expanded && <div className="border-t border-emerald-100 bg-white px-3 pb-3 pt-2">
                        <div className="cursor-pointer rounded-lg px-1 py-1" onClick={() => setExpandedDocumentService(null)} title="Click to hide documents">
                          <h4 className="text-sm font-extrabold uppercase text-emerald-700">{title}</h4>
                        </div>
                        <ol className="mt-2 space-y-1.5">
                          {docs.map((doc)=><li key={doc.index} className="flex gap-2 rounded-md px-1 py-1 text-xs text-slate-700"><span className="font-bold text-emerald-700">{doc.index}.</span><span className="font-medium">{doc.label}</span></li>)}
                        </ol>
                        {!docs.length && <p className="mt-2 text-xs text-slate-500">{documentLanguage==="ml"?"രേഖകളുടെ വിവരങ്ങൾക്ക് സെന്ററുമായി ബന്ധപ്പെടുക.":"Please contact the service centre for document requirements."}</p>}
                        <div className="mt-3 flex justify-end gap-2 border-t border-slate-100 pt-3">
                          <button type="button" onClick={() => { const titleText=service.name; const docRows=service.docs.map((d,i)=>`<tr><td>${i+1}</td><td>${documentLanguage==="ml"?d.ml:d.en}</td></tr>`).join(""); const pageTitle=documentLanguage==="ml"?service.ml:service.name; const w=window.open("","_blank"); if(!w){alert("Please allow pop-ups to print.");return;} w.document.write(`<!doctype html><html><head><meta charset="utf-8"><title>Document List</title><style>@page{size:A4;margin:15mm}body{font-family:Arial,'Noto Sans Malayalam',sans-serif;color:#18345b}.head{text-align:center;border-bottom:2px solid #168f75;padding-bottom:12px}.head img{height:60px;object-fit:contain}.head h1{color:#087c67;margin:4px 0}.head p{margin:4px;font-size:12px}h2{text-align:center;color:#087c67;font-size:18px;margin-top:22px}table{width:100%;border-collapse:collapse;margin-top:15px}td,th{border:1px solid #777;padding:9px;text-align:left}th{background:#e8f5f1}</style></head><body><div class="head"><img src="/akshaya-logo.png"><h1>Akshaya e Centre</h1><b>POOKIPARAMB</b><p>POOKIPARAMB, MALAPPURAM<br>9037296582 | 9447906582</p></div><h2>${pageTitle}</h2><table><thead><tr><th style="width:45px">#</th><th>Documents Required</th></tr></thead><tbody>${docRows}</tbody></table></body></html>`);w.document.close();w.focus();window.setTimeout(()=>w.print(),500); }} className="rounded-lg bg-indigo-600 px-3 py-2 text-[11px] font-bold text-white">Print A4</button>
                          <button type="button" onClick={async () => { try { const titleText=documentLanguage==="ml"?service.ml:service.name; const node=document.getElementById("akshaya-document-share-card"); if(!node) return; const titleNode=node.querySelector("[data-share-title]"); if(titleNode) titleNode.textContent=titleText; const listNode=node.querySelector("[data-share-documents]"); if(listNode) listNode.innerHTML=service.docs.map((d,i)=>`<div style="display:flex;gap:12px;padding:10px 0;border-bottom:1px solid #dbeafe"><b style="color:#087c67">${i+1}.</b><span>${(documentLanguage==="ml"?d.ml:d.en).replace(/[&<>"']/g,c=>({"&":"&amp;","<":"&lt;",">":"&gt;",'"':"&quot;","'":"&#039;"}[c]||c))}</span></div>`).join(""); const dataUrl=await toPng(node,{pixelRatio:2,backgroundColor:"#fff",cacheBust:true}); const blob=await fetch(dataUrl).then(r=>r.blob()); if(!navigator.clipboard?.write||typeof ClipboardItem==="undefined") throw new Error("Image clipboard unavailable"); await navigator.clipboard.write([new ClipboardItem({"image/png":blob})]); alert("Akshaya document list image copied. Open WhatsApp and paste it."); } catch(error) { console.error(error); alert("Image copy failed. Please allow clipboard permission and try again."); } }} className="rounded-lg bg-emerald-600 px-3 py-2 text-[11px] font-bold text-white">WhatsApp</button>
                        </div>
                      </div>}
                    </article>;
                  })}
                </div>
              </div>
              <div id="akshaya-document-share-card" style={{position:"fixed",left:"-12000px",top:0,width:"720px",padding:"36px",background:"#ffffff",color:"#18345b",fontFamily:"Arial,'Noto Sans Malayalam',sans-serif",zIndex:-1}}>
                <div style={{display:"flex",alignItems:"center",gap:"20px",borderBottom:"3px solid #168f75",paddingBottom:"18px"}}>
                  <img src="/akshaya-logo.png" alt="" style={{width:"88px",height:"88px",objectFit:"contain"}}/>
                  <div style={{flex:1,textAlign:"center"}}><div style={{fontSize:"30px",fontWeight:900,color:"#087c67"}}>Akshaya e Centre</div><div style={{fontSize:"20px",fontWeight:800}}>POOKIPARAMB</div><div style={{fontSize:"15px"}}>POOKIPARAMB, MALAPPURAM</div><div style={{fontSize:"15px",fontWeight:700}}>9037296582 | 9447906582</div></div>
                </div>
                <h2 data-share-title style={{fontSize:"24px",fontWeight:900,color:"#087c67",textAlign:"center",margin:"26px 0"}}></h2>
                <div style={{fontSize:"18px",fontWeight:800,marginBottom:"10px"}}>DOCUMENTS REQUIRED</div>
                <div data-share-documents style={{fontSize:"19px"}}></div>
              </div>
            </section>
          </div>, document.body
        )}

        <div className="dashboard-welcome relative overflow-hidden rounded-[24px] border border-white/20 bg-gradient-to-br from-slate-950 via-indigo-950 to-teal-900 px-5 py-4 text-white shadow-[0_20px_55px_rgba(79,70,229,0.20)] sm:px-6 sm:py-5">
          <div className="relative z-10 pr-2 sm:pr-52">
            <p className="mb-0.5 text-[9px] font-bold uppercase tracking-[0.18em] text-indigo-200">{todayDate}</p>
            <h3 className="text-xl font-black tracking-tight sm:text-2xl">Welcome back, {currentUser.username}!</h3>
          </div>
          <div className="absolute bottom-3 right-4 hidden min-w-[150px] rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-right backdrop-blur-xl sm:block">
            <p className="text-[10px] opacity-80 uppercase font-semibold">Logged in as</p>
            <p className="text-xs font-bold">{displayRoleTitle}</p>
          </div>
        </div>

        <div className="dashboard-stat-grid grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
          <div className="premium-tilt group flex h-[78px] items-center justify-between gap-2 rounded-2xl border border-white/80 bg-white/85 p-3 shadow-[0_10px_35px_rgba(15,23,42,0.07)] backdrop-blur-xl transition-shadow duration-200 hover:shadow-[0_18px_45px_rgba(15,23,42,0.11)]">
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">Today's Entries</p>
              <p className="mt-0.5 text-lg font-bold leading-none">{todayEntriesCount}</p>
            </div>
            <div className="rounded-xl bg-emerald-50 p-2 text-emerald-600 shadow-sm transition-transform duration-200 group-hover:scale-105">
              <FileText size={19} />
            </div>
          </div>

          <div className="premium-tilt group flex h-[78px] items-center justify-between gap-2 rounded-2xl border border-white/80 bg-white/85 p-3 shadow-[0_10px_35px_rgba(15,23,42,0.07)] backdrop-blur-xl transition-shadow duration-200 hover:shadow-[0_18px_45px_rgba(15,23,42,0.11)]">
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">Completed Today</p>
              <p className="mt-0.5 text-lg font-bold leading-none">{completedTodayCount}</p>
            </div>
            <div className="rounded-xl bg-blue-50 p-2 text-blue-600 shadow-sm transition-transform duration-200 group-hover:scale-105">
              <Wallet size={22} />
            </div>
          </div>

          <div className="premium-tilt group flex h-[78px] items-center justify-between gap-2 rounded-2xl border border-white/80 bg-white/85 p-3 shadow-[0_10px_35px_rgba(15,23,42,0.07)] backdrop-blur-xl transition-shadow duration-200 hover:shadow-[0_18px_45px_rgba(15,23,42,0.11)]">
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400">Total Cash Collection</p>
              <p className="mt-0.5 text-lg font-bold leading-none">₹{totalCashCollection.toFixed(2)}</p>
            </div>
            <div className="rounded-xl bg-rose-50 p-2 text-rose-600 shadow-sm transition-transform duration-200 group-hover:scale-105">
              <DollarSign size={22} />
            </div>
          </div>

          <div
            onClick={() => setShowWalletDetails(!showWalletDetails)}
            className="premium-tilt group flex h-[78px] cursor-pointer items-center justify-between gap-2 rounded-2xl border border-white/80 bg-white/85 p-3 shadow-[0_10px_35px_rgba(15,23,42,0.07)] backdrop-blur-xl transition-shadow duration-200 hover:border-fuchsia-300/60 hover:shadow-[0_18px_45px_rgba(15,23,42,0.11)]"
          >
            <div>
              <p className="whitespace-nowrap text-[10px] font-semibold uppercase tracking-[0.08em] text-slate-400 flex items-center gap-1">
                Net Wallet Balance {showWalletDetails ? <ChevronUp size={14} /> : <ChevronDown size={14} />}
              </p>
              <p className={`mt-0.5 text-lg font-bold leading-none ${netWalletBalance < 0 ? "text-rose-600" : "text-emerald-600"}`}>
                ₹{netWalletBalance.toFixed(2)}
              </p>
            </div>
            <div className="rounded-xl bg-fuchsia-50 p-2 text-fuchsia-600 shadow-sm transition-transform duration-200 group-hover:scale-105">
              <Wallet size={22} />
            </div>
          </div>
        </div>

        {showWalletDetails && (
          <div className="rounded-3xl border border-white/80 bg-white/65 p-5 shadow-sm backdrop-blur-xl animate-in fade-in slide-in-from-top-2">
            <h4 className="font-bold text-slate-800 text-sm mb-4 flex items-center gap-2">
              <Wallet size={16} className="text-fuchsia-600" /> Individual Wallet Balances
            </h4>
            <div className="grid grid-cols-2 sm:grid-cols-4 gap-4">
              {wallets.map((w) => (
                <div key={w.id} className="bg-white p-4 rounded-xl border border-slate-100 shadow-xs flex flex-col justify-between">
                  <span className="text-xs font-bold text-slate-500 uppercase">{w.name}</span>
                  <span className={`text-lg font-black mt-2 ${w.currentBalance < 0 ? "text-rose-500" : "text-emerald-600"}`}>
                    ₹{w.currentBalance.toFixed(2)}
                  </span>
                </div>
              ))}
            </div>
          </div>
        )}

        <div className="dashboard-quick-launch relative overflow-hidden rounded-3xl border border-white/80 bg-white/85 p-4 shadow-[0_12px_40px_rgba(15,23,42,0.07)] backdrop-blur-xl">
          <div
            className="pointer-events-none absolute inset-0 opacity-70"
            aria-hidden="true"
            style={{
              backgroundImage:
                "radial-gradient(circle at 1px 1px, rgba(79,70,229,0.09) 1px, transparent 0)",
              backgroundSize: "20px 20px",
            }}
          />
          <div className="relative">
          <div className="flex items-center justify-between mb-2.5">
            <div>
              <h4 className="font-bold text-slate-800">Quick Launch Tools</h4>
              <p className="text-xs text-slate-400">
                {isCustomizing ? "Drag and drop cards using your mouse to rearrange" : "Frequently used utilities"}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {!isCustomizing ? (
                <button
                  onClick={() => setIsCustomizing(true)}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-semibold bg-slate-100 text-slate-700 hover:bg-slate-200 transition"
                >
                  <Settings size={14} />
                  Customize Layout
                </button>
              ) : (
                <button
                  onClick={handleSaveLayout}
                  className="flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-bold bg-emerald-600 text-white hover:bg-emerald-700 shadow-md transition"
                >
                  <Save size={14} />
                  Save Layout
                </button>
              )}
            </div>
          </div>

          <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4 xl:grid-cols-5">
            {quickLinks.map((tool, index) => {
              // Only built-in dashboard tools may be routed to local modals.
              // User-added Quick Hub links should always follow their URL.
              const isInternalTool = tool.isInternal;
              const isSslc = isInternalTool && (tool.name.toLowerCase().includes("sslc") || (tool.url && tool.url.toLowerCase().includes("sslc")));
              const isPhotoStudio = isInternalTool && (tool.url === "photo-studio-modal" || tool.name.toLowerCase().includes("photo studio"));
              const isCropResize = isInternalTool && (tool.name.toLowerCase().includes("crop") || (tool.url && tool.url.toLowerCase().includes("crop")));
              const isPsc = isInternalTool && (tool.name.toLowerCase().includes("psc") || (tool.url && tool.url.toLowerCase().includes("psc")));
              const isPassport = isInternalTool && (tool.name.toLowerCase().includes("passport") || (tool.url && tool.url.toLowerCase().includes("passport")));
              const isPdfTool = isInternalTool && (tool.name.toLowerCase().includes("pdf") || tool.url === "pdf-toolkit-modal");
              const isTranslatorTool = isInternalTool && (tool.name.toLowerCase().includes("translator") || tool.url === "translator-modal");
              const isConverterTool = isInternalTool && (tool.name.toLowerCase().includes("converter") || tool.url === "converter-modal");
              const isImageToTextTool = isInternalTool && (tool.name.toLowerCase().includes("image") || tool.url === "image-to-text-modal");
              const isResumeBuilderTool = isInternalTool && (tool.url === "resume-builder-modal");
              const isIncomeAffidavitTool = isInternalTool && (tool.url === "income-affidavit-modal");
              const isAadhaarGazetteTool = isInternalTool && (tool.url === "aadhaar-gazette-modal");
              const isServiceDocumentGeneratorTool = isInternalTool && (tool.url === "service-document-generator-modal");
              const isAadhaarNameCheckTool = isInternalTool && (tool.url === "aadhaar-name-check-modal");
              const isStatusCenter = isInternalTool && (tool.url === "status-center");
              const isCustomerForms = isInternalTool && tool.url === "customer-forms-modal";
              const showNewBadge = isRecentlyAdded(tool.addedOn);
              const ToolIcon = getToolIcon(tool);
              return (
                <div
                  key={`${tool.id}-${index}`}
                  draggable={isCustomizing}
                  onDragStart={() => (draggedItemIndex.current = index)}
                  onDragEnter={() => (draggedOverItemIndex.current = index)}
                  onDragEnd={handleDragSort}
                  onDragOver={(e) => e.preventDefault()}
                  className={`relative flex flex-col transition-transform ${isCustomizing ? "cursor-grab active:cursor-grabbing" : ""}`}
                >
                  {showNewBadge && (
                    <span className="pointer-events-none absolute -right-1.5 -top-1.5 z-10 rounded-full bg-amber-400 px-2 py-0.5 text-[9px] font-black uppercase tracking-wider text-slate-900 shadow-[0_4px_12px_rgba(245,158,11,0.4)]">
                      New
                    </span>
                  )}
                  <a
                    href={isCustomizing || isStatusCenter || isSslc || isConverterTool || isCustomerForms ? undefined : tool.url}
                    onClick={(e) => {
                      if (isCustomizing) {
                        e.preventDefault();
                        return;
                      }
                      if (isSslc) {
                        e.preventDefault();
                        setShowSslcModal(true);
                        return;
                      }
                      if (isConverterTool) {
                        e.preventDefault();
                        setShowConverterModal(true);
                        return;
                      }
                      if (isStatusCenter) {
                        e.preventDefault();
                        setStatusCenterView("center");
                        return;
                      }
                      if (isCustomerForms) {
                        e.preventDefault();
                        setShowCustomerFormsModal(true);
                        return;
                      }
                    }}
                    target={tool.isInternal ? "_self" : "_blank"}
                    rel="noopener noreferrer"
                    className={`dashboard-tool-card premium-tilt premium-enter group relative flex h-28 flex-col justify-between overflow-hidden p-3 bg-gradient-to-br ${
                      tool.bgColor || "from-indigo-500 to-violet-600"
                    } text-white rounded-2xl shadow-[0_12px_30px_rgba(15,23,42,0.14)] transition-shadow duration-200 hover:shadow-[0_18px_40px_rgba(15,23,42,0.22)] ${
                      isCustomizing ? "ring-2 ring-indigo-400 ring-offset-2 opacity-95" : ""
                    }`}
                    style={{ animationDelay: `${(index % 10) * 45}ms` }}
                  >
                    <span
                      className="pointer-events-none absolute -right-5 -top-5 h-16 w-16 rounded-full bg-white/10 blur-xl transition-transform duration-300 group-hover:scale-125"
                      aria-hidden="true"
                    />
                    <div className="relative flex items-start justify-between">
                      <span className="relative z-20 flex h-9 w-9 shrink-0 items-center justify-center rounded-xl bg-white/15 ring-1 ring-white/30">
                        <ToolIcon
                          size={19}
                          aria-hidden="true"
                          className="relative z-30 block shrink-0 text-white"
                          color="#FFFFFF"
                          strokeWidth={2.4}
                          style={{ opacity: 1, visibility: "visible", filter: "drop-shadow(0 1px 2px rgba(15,23,42,.45))" }}
                        />
                      </span>
                      {isCustomizing ? (
                        <GripHorizontal size={20} className="text-white/80" />
                      ) : (
                        !tool.isInternal && <ExternalLink size={16} className="opacity-75" />
                      )}
                    </div>
                    <div className="relative">
                      <span className="text-sm font-bold block truncate">{tool.name}</span>
      <span className="text-xs opacity-80">
  {(
    tool.isInternal ||
    isSslc ||
    isCropResize ||
    isPsc ||
    isPassport ||
    isPdfTool ||
    isConverterTool ||
    isImageToTextTool ||
    isResumeBuilderTool ||
    isIncomeAffidavitTool ||
    isAadhaarGazetteTool ||
    isServiceDocumentGeneratorTool ||
    isAadhaarNameCheckTool
  )
    ? "Internal Tool"
    : "External Link"}
</span>
                    </div>
                  </a>
                </div>
              );
            })}
          </div>
          </div>
        </div>

        {statusCenterView && (
          <div
            className="fixed inset-0 z-[10000] flex items-center justify-center bg-slate-950/55 p-3 backdrop-blur-[5px] sm:p-5"
            onMouseDown={(e) => {
              if (e.target === e.currentTarget) setStatusCenterView(null);
            }}
          >
            <div className="relative flex h-auto max-h-[80vh] w-[min(92vw,950px)] flex-col overflow-hidden rounded-3xl border border-white/70 bg-white shadow-2xl">
              <div className="shrink-0 overflow-hidden bg-gradient-to-br from-slate-950 via-indigo-950 to-teal-900 px-4 py-3 text-white sm:px-5">
                <div className="relative z-10 flex items-center justify-between gap-3">
                  <div className="flex min-w-0 items-center gap-3">
                    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-white/10 ring-1 ring-white/15">
                      {statusCenterView === "center" ? (
                        <ClipboardCheck size={19} />
                      ) : statusCenterView === "edistrict" ? (
                        <ClipboardCheck size={19} />
                      ) : statusCenterView === "gazette" ? (
                        <ScrollText size={19} />
                      ) : (
                        <FileText size={19} />
                      )}
                    </div>
                    <div className="min-w-0">
                      <h3 className="truncate text-base font-black tracking-tight sm:text-lg">
                        {statusCenterView === "center"
                          ? "Status Center"
                          : statusCenterView === "edistrict"
                          ? "e-District Status"
                          : statusCenterView === "gazette"
                          ? "Gazette Notification"
                          : statusCenterView === "aadhaar"
                          ? "Aadhaar Status"
                          : statusCenterView === "aadhaar-name"
                          ? "Aadhaar Name Check"
                          : statusCenterView === "pan"
                          ? "PAN Card Status"
                          : "Status Service"}
                      </h3>
                      <p className="truncate text-[10px] text-indigo-200 sm:text-xs">
                        {statusCenterView === "center"
                          ? "Government application status & certificate services"
                          : "Live government status service"}
                      </p>
                    </div>
                  </div>

                  <div className="flex shrink-0 items-center gap-2">
                    {statusCenterView !== "center" && (
                      <button
                        type="button"
                        onClick={() => setStatusCenterView(statusCenterView === "aadhaar-name" ? null : "center")}
                        className="flex h-8 items-center gap-1.5 rounded-lg bg-white/10 px-2.5 text-[11px] font-bold text-white ring-1 ring-white/10 transition hover:bg-white/20"
                      >
                        <ArrowLeft size={13} />
                        Back
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={() => setStatusCenterView(null)}
                      className="flex h-8 w-8 items-center justify-center rounded-full bg-white/10 text-lg font-bold text-white transition hover:bg-white/20"
                      aria-label="Close"
                      title="Close"
                    >
                      ×
                    </button>
                  </div>
                </div>
              </div>

              <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain">
                {statusCenterView === "center" ? (
                  <div className="px-4 py-3.5 sm:px-5 sm:py-4">
                    <div className="mb-3">
                      <p className="text-[9px] font-extrabold uppercase tracking-[0.18em] text-indigo-600">
                        Available Services
                      </p>
                      <h4 className="mt-0.5 text-sm font-black text-slate-800">
                        Check application status
                      </h4>
                    </div>

                    {/* Small dashboard-style tiles: ready for many more status services. */}
                    <div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">
                      <button
                        type="button"
                        onClick={() => setStatusCenterView("edistrict")}
                        className="group min-h-[104px] rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white p-3.5 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                            <ClipboardCheck size={16} />
                          </div>
                          <ArrowUpRight size={15} className="text-slate-300 transition group-hover:text-blue-600" />
                        </div>
                        <h5 className="mt-2.5 text-[11px] font-black text-slate-800">e-District</h5>
                        <p className="mt-0.5 text-[9px] leading-3.5 text-slate-500">
                          Certificate application status
                        </p>
                      </button>

                      <button
                        type="button"
                        onClick={() => setStatusCenterView("gazette")}
                        className="group min-h-[104px] rounded-2xl border border-violet-100 bg-gradient-to-br from-violet-50 to-white p-3.5 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-violet-600 text-white shadow-sm">
                            <ScrollText size={16} />
                          </div>
                          <ArrowUpRight size={15} className="text-slate-300 transition group-hover:text-violet-600" />
                        </div>
                        <h5 className="mt-2.5 text-[11px] font-black text-slate-800">Kerala Gazette</h5>
                        <p className="mt-0.5 text-[9px] leading-3.5 text-slate-500">
                          Gazette application status
                        </p>
                      </button>

                      {/* Future status-service tiles can be added here using the same compact style. */}
                    </div>
                  </div>
                ) : (
<div className="status-tool-host">
  {statusCenterView === "edistrict" ? (
    <StatusEdistrictTool />
  ) : statusCenterView === "gazette" ? (
    <StatusGazetteTool />
) : statusCenterView === "aadhaar" ? (
  <AadhaarStatusPage />
) : statusCenterView === "aadhaar-name" ? (
  <AadhaarNameChangePage />
) : statusCenterView === "pan" ? (
     <PanStatusPage />
   ) : statusCenterView === "passport" ? (
     <PassportStatusPage />
   ) : null}
</div>
                )}
              </div>
            </div>

            <style jsx global>{`
              /* Keep embedded status tools compact inside the Dashboard popup. */
              .status-tool-host {
                min-height: 0;
                width: 100%;
                background: #ffffff;
              }

              /* Embedded status pages must size to their CONTENT, not to 100vh.
                 The standalone Gazette page intentionally uses min-height: 100vh;
                 this override applies only inside the Dashboard popup. */
              .status-tool-host .gazette-page {
                min-height: 0 !important;
                height: auto !important;
                padding: 24px 20px 28px !important;
                background: #f7f9fd !important;
              }

              .status-tool-host .edistrict-page {
                min-height: 0 !important;
                height: auto !important;
                padding: 22px !important;
              }

              .status-tool-host .gazette-container,
              .status-tool-host .edistrict-shell {
                max-width: none !important;
                width: 100% !important;
              }

              .status-tool-host .gazette-header {
                margin-bottom: 14px !important;
              }

              .status-tool-host .gazette-footer {
                margin-top: 16px !important;
              }
            `}</style>
          </div>
        )}

        <div className="rounded-3xl border border-white/80 bg-white/85 p-4 shadow-[0_12px_40px_rgba(15,23,42,0.07)] backdrop-blur-xl">
          <div 
            onClick={() => setShowServiceDirectory(!showServiceDirectory)}
            className="flex items-center justify-between cursor-pointer select-none"
          >
            <div className="flex items-center gap-3">
              <span className="text-[10px] font-bold text-indigo-600 uppercase tracking-widest bg-indigo-50 px-3 py-1 rounded-full">
                Service Directory
              </span>
              <h4 className="text-base font-bold text-slate-800">Quickly Access Any Service</h4>
            </div>
            <button className="p-2 bg-slate-50 hover:bg-slate-100 rounded-full text-slate-600 transition">
              {showServiceDirectory ? <ChevronUp size={20} /> : <ChevronDown size={20} />}
            </button>
          </div>

          {showServiceDirectory && (
            <div className="mt-6 pt-6 border-t border-slate-100 flex flex-col items-center text-center animate-in fade-in slide-in-from-top-2">
              <div className="relative w-full max-w-lg mb-6">
                <Search className="absolute left-4 top-1/2 -translate-y-1/2 text-slate-400" size={18} />
                <input
                  type="text"
                  placeholder="Search for a service..."
                  className="w-full pl-12 pr-4 py-3 bg-slate-50 border border-slate-200 rounded-full focus:outline-none focus:ring-2 focus:ring-indigo-500 text-sm transition"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                />
              </div>

              <div className="grid w-full grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-4">
                {filteredServices.length === 0 ? (
                  <div className="col-span-full py-8 text-slate-400 text-sm">No services with URLs found matching your search.</div>
                ) : (
                  filteredServices.map((service, index) => (
                    <a
                      key={index}
                      href={service.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center justify-between rounded-2xl border border-slate-200/80 bg-white/70 p-4 text-left shadow-sm backdrop-blur transition-all duration-200 hover:-translate-y-0.5 hover:border-indigo-300 hover:bg-indigo-50/50 hover:shadow-md"
                    >
                      <div className="min-w-0 pr-2">
                        <p className="text-sm font-semibold text-slate-700 truncate group-hover:text-indigo-600 transition">{service.title}</p>
                        <p className="text-[10px] text-slate-400 mt-0.5 truncate">{service.note}</p>
                      </div>
                      <ArrowUpRight size={16} className="text-slate-400 shrink-0 group-hover:text-indigo-600 transition" />
                    </a>
                  ))
                )}
              </div>
            </div>
          )}
        </div>

      {canViewLatestEntry && isLatestEntryOpen && typeof document !== "undefined" &&
        createPortal(
          <div
            data-latest-entry-popup
            className="fixed z-[999999] w-[min(26rem,calc(100vw-1.5rem))] max-h-[calc(100vh-1.5rem)] overflow-y-auto rounded-2xl border border-slate-100 bg-white shadow-2xl animate-in fade-in slide-in-from-top-2"
            style={{
              top: latestEntryPopupPosition.top,
              left: latestEntryPopupPosition.left,
            }}
            onMouseDown={(e) => e.stopPropagation()}
          >
            <div className="border-b border-slate-100 bg-slate-50/60 p-4">
              <div className="flex items-center justify-between gap-3">
                <div>
                  <h4 className="text-sm font-bold text-slate-800">Latest Billed Entry</h4>
                  <p className="mt-0.5 text-xs text-slate-500">Latest bill from all staff</p>
                </div>
                <History size={18} className="shrink-0 text-indigo-600" />
              </div>

              <select
                value={latestEntryStaff}
                onChange={(e) => void handleLatestEntryStaffChange(e.target.value)}
                className="mt-3 w-full rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 outline-none focus:border-indigo-400 focus:ring-2 focus:ring-indigo-100"
              >
                <option value="ALL">All Staff — Latest Entry</option>
                {latestEntryStaffList.map((staff) => (
                  <option key={staff} value={staff}>
                    {staff}
                  </option>
                ))}
              </select>
            </div>

            {latestEntryLoading ? (
              <div className="p-8 text-center text-sm text-slate-400">
                Loading latest entry...
              </div>
            ) : latestEntry ? (
              <div className="p-4">
                <div className="rounded-2xl border border-indigo-100 bg-indigo-50/60 p-4">
                  <div className="flex items-start justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-indigo-500">Staff</p>
                      <p className="truncate text-sm font-bold text-slate-800">{latestEntry.staffName}</p>
                    </div>
                    <div className="shrink-0 text-right">
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Total</p>
                      <p className="text-lg font-black text-indigo-700">₹{latestEntry.totalAmount.toFixed(2)}</p>
                    </div>
                  </div>

                  <div className="mt-4 space-y-2.5">
                    <div>
                      <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Service</p>
                      <p className="text-sm font-semibold text-slate-700">{latestEntry.serviceName}</p>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Customer</p>
                        <p className="truncate text-xs font-semibold text-slate-700">{latestEntry.customerName}</p>
                      </div>
                      <div>
                        <p className="text-[10px] font-bold uppercase tracking-wider text-slate-400">Mobile</p>
                        <p className="truncate text-xs font-semibold text-slate-700">{latestEntry.phone}</p>
                      </div>
                    </div>

                    <div className="grid grid-cols-2 gap-3">
                      <div className="rounded-xl border border-slate-100 bg-white p-2.5">
                        <p className="text-[10px] text-slate-400">Paid</p>
                        <p className="text-sm font-bold text-emerald-600">₹{latestEntry.totalPaid.toFixed(2)}</p>
                      </div>
                      <div className="rounded-xl border border-slate-100 bg-white p-2.5">
                        <p className="text-[10px] text-slate-400">Balance</p>
                        <p className={`text-sm font-bold ${latestEntry.balance > 0 ? "text-rose-600" : "text-emerald-600"}`}>
                          ₹{latestEntry.balance.toFixed(2)}
                        </p>
                      </div>
                    </div>

                    <div className="pt-1 text-[10px] text-slate-400">{latestEntry.dateTime}</div>
                  </div>
                </div>
              </div>
            ) : (
              <div className="p-8 text-center text-sm text-slate-400">No billed entries found.</div>
            )}
          </div>,
          document.body
        )}
      </div>
    </div>
  );
}
