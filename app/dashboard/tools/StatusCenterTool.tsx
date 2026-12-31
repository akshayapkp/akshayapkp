"use client";

/* Status Center (full-page): e-District certificate status + Kerala
   Gazette status, extracted unchanged from the old dashboard popup. */

import React, { useState } from "react";
import { ArrowLeft, ArrowUpRight, ClipboardCheck, ScrollText, Landmark, FileSearch, ReceiptText, ShieldCheck, FolderSearch, CalendarCheck, MapPinned } from "lucide-react";
import {
  CustomStatusLinkCards,
  CustomStatusLinkManager,
  CustomStatusLinksProvider,
} from "./StatusCustomLinks";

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

/* Instant feedback while the government site responds: skeleton card +
   elapsed seconds, so staff can see it is working (gov sites take
   1-5s normally, sometimes much longer). */
function StatusLoading({ source }: { source: string }) {
  const [seconds, setSeconds] = useState(0);
  React.useEffect(() => {
    const started = Date.now();
    const timer = setInterval(
      () => setSeconds(Math.floor((Date.now() - started) / 1000)),
      500
    );
    return () => clearInterval(timer);
  }, []);
  return (
    <div
      role="status"
      aria-live="polite"
      style={{
        marginTop: 16, padding: "16px 18px", borderRadius: 12,
        background: "#eff6ff", border: "1px solid #bfdbfe", color: "#1e40af",
        fontSize: 14, fontWeight: 600,
      }}
    >
      <div>
        {source} സർക്കാർ സൈറ്റിൽ നിന്ന് status എടുക്കുന്നു… {seconds}s
      </div>
      <div style={{ marginTop: 4, fontSize: 12, fontWeight: 500, color: "#3b82f6" }}>
        {seconds >= 8
          ? "സൈറ്റ് ഇപ്പോൾ slow ആണ്, കുറച്ച് wait ചെയ്യൂ…"
          : "സാധാരണ 2–5 സെക്കൻഡ് എടുക്കും."}
      </div>
      <div aria-hidden style={{ marginTop: 12, display: "grid", gap: 8 }}>
        {[82, 58, 70].map((w) => (
          <div key={w} className="status-skeleton-bar" style={{ width: `${w}%` }} />
        ))}
      </div>
      <style jsx>{`
        .status-skeleton-bar {
          height: 12px; border-radius: 6px;
          background: linear-gradient(90deg, #dbeafe, #bfdbfe, #dbeafe);
          background-size: 200% 100%;
          animation: status-shimmer 1.2s linear infinite;
        }
        @keyframes status-shimmer {
          from { background-position: 200% 0; }
          to { background-position: -200% 0; }
        }
      `}</style>
    </div>
  );
}

const CLIENT_TIMEOUT_MS = 30_000;
const CLIENT_SLOW_MSG =
  "സർക്കാർ സൈറ്റ് respond ചെയ്യാൻ വളരെ സമയമെടുക്കുന്നു. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും try ചെയ്യൂ.";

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
      setError("Application number enter ചെയ്യൂ.");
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
        signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(data.error || "Status എടുക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.");
      }

      if (!data.data) {
        setError(`${applNo} എന്ന number-ൽ application കണ്ടെത്തിയില്ല. Number-ഉം certificate type-ഉം ശരിയാണോ എന്ന് check ചെയ്യൂ.`);
        return;
      }

      setResult(data.data);
    } catch (err) {
      setError(
        err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")
          ? CLIENT_SLOW_MSG
          : err instanceof Error
            ? err.message
            : "Status എടുക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ."
      );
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
                <button className="edistrict-button edistrict-clear" type="button" onClick={clearSearch} disabled={loading}>
                  Clear
                </button>
              </div>
            </div>
          </form>

          <div className="edistrict-source">
            Live status source: Kerala Government e-District • Selected service: {selectedCertificate}
          </div>

          {loading && <StatusLoading source="e-District" />}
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
      setError(
        searchType === "applicationNumber"
          ? "Application Number enter ചെയ്യൂ."
          : searchType === "mobileNumber"
            ? "Mobile Number enter ചെയ്യൂ."
            : "പേര് enter ചെയ്യൂ."
      );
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
        signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS),
      });

      const data = await response.json();

      if (!response.ok || !data.success) {
        throw new Error(
          data.error || "Status എടുക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ."
        );
      }

      const apiResults = Array.isArray(data.results)
        ? data.results
        : data.data
          ? [data.data]
          : [];

      if (apiResults.length === 0) {
        setError(`${value} എന്നതിൽ application കണ്ടെത്തിയില്ല. വിവരങ്ങൾ ശരിയാണോ എന്ന് check ചെയ്യൂ.`);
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
        err instanceof Error && (err.name === "TimeoutError" || err.name === "AbortError")
          ? CLIENT_SLOW_MSG
          : err instanceof Error
            ? err.message
            : "Status എടുക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ."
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

        {loading && <StatusLoading source="Kerala Gazette" />}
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
          min-height: 100%;
          display: flex;
          flex-direction: column;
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
          flex: 1 0 auto;
          display: flex;
          flex-direction: column;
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
          flex: 1 0 auto;
          display: flex;
          flex-direction: column;
          justify-content: center;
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


/* ---------- New in-site status services (2026-12-28) ----------
   Irfan's rule: only services whose status is checked and shown
   directly inside our site — no link-redirect options. Revenue
   application status (incl. Tharam Mattam), Pokkuvaravu,
   Thandaper/Tax Dues and PEARL EC (captcha relay: staff types the
   captcha shown here). Ration/Passport/Aadhaar left out — see
   status-center-new-demo/REPORT.md.
   Added 2026-12-30 at Irfan's request: K-SMART file/application
   status (public, no login/captcha) and Passport Seva appointment
   availability (captcha relay, default Kozhikode → PSK
   Malappuram II). */

type GovResult = {
  found: boolean;
  message: string;
  rows: string[][];
  /* EC only: original signed PDF relay (never window.print). */
  ecStage?: string;
  ecDownloadAvailable?: boolean;
  ecDownloadSessionId?: string;
  ecTransactionId?: string;
};
type GovOption = { value: string; label: string };

const DISTRICTS: GovOption[] = [
  { value: "01", label: "തിരുവനന്തപുരം" },
  { value: "02", label: "കൊല്ലം" },
  { value: "03", label: "പത്തനംതിട്ട" },
  { value: "04", label: "ആലപ്പുഴ" },
  { value: "05", label: "കോട്ടയം" },
  { value: "06", label: "ഇടുക്കി" },
  { value: "07", label: "എറണാകുളം" },
  { value: "08", label: "തൃശ്ശൂർ" },
  { value: "09", label: "പാലക്കാട്" },
  { value: "10", label: "മലപ്പുറം" },
  { value: "11", label: "കോഴിക്കോട്" },
  { value: "12", label: "വയനാട്" },
  { value: "13", label: "കണ്ണൂർ" },
  { value: "14", label: "കാസർഗോഡ്" },
];

async function postJson(url: string, payload: unknown, timeoutMs = CLIENT_TIMEOUT_MS) {
  const response = await fetch(url, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(payload),
    signal: AbortSignal.timeout(timeoutMs),
  });
  const data = await response.json().catch(() => ({}));
  if (!response.ok || data.success === false) {
    throw new Error(
      data.error || "Status എടുക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ."
    );
  }
  return data;
}

function govErrorText(err: unknown): string {
  return err instanceof Error &&
    (err.name === "TimeoutError" || err.name === "AbortError")
    ? CLIENT_SLOW_MSG
    : err instanceof Error
      ? err.message
      : "Status എടുക്കാൻ കഴിഞ്ഞില്ല. വീണ്ടും try ചെയ്യൂ.";
}

const govInputClass =
  "h-11 w-full rounded-lg border border-slate-300 bg-white px-3 text-sm text-slate-900 outline-none focus:border-blue-500 focus:ring-2 focus:ring-blue-100 disabled:bg-slate-100 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-100 dark:disabled:bg-slate-900";
const govLabelClass =
  "mb-1.5 block text-xs font-bold uppercase tracking-wide text-slate-500 dark:text-slate-400";

function GovShell({
  title,
  subtitle,
  hint,
  children,
}: {
  title: string;
  subtitle: string;
  hint: string;
  children: React.ReactNode;
}) {
  return (
    <main className="bg-[#f3f9ff] p-4 text-[#16324f] dark:bg-slate-950 dark:text-slate-100 sm:p-6">
      <div className="w-full">
        <h1 className="text-2xl font-extrabold tracking-tight">{title}</h1>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">{subtitle}</p>
        <section className="mt-4 rounded-2xl border border-blue-100 bg-white p-4 shadow-sm dark:border-slate-700 dark:bg-slate-900 sm:p-5">
          {children}
          <p className="mt-3 text-xs text-slate-500 dark:text-slate-400">{hint}</p>
        </section>
      </div>
    </main>
  );
}

function GovResultView({
  result,
  source,
}: {
  result: GovResult;
  source: string;
}) {
  if (!result.found) {
    return (
      <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
        {result.message}
      </div>
    );
  }
  return (
    <section className="mt-4 overflow-hidden rounded-xl border border-emerald-200 bg-white dark:border-emerald-900 dark:bg-slate-900">
      <div className="border-b border-emerald-100 bg-emerald-50 px-4 py-3 text-sm font-extrabold text-emerald-800 dark:border-emerald-900 dark:bg-emerald-950 dark:text-emerald-300">
        Status കിട്ടി — {source}
      </div>
      {result.message && (
        <p className="whitespace-pre-line px-4 py-3 text-sm font-semibold text-slate-800 dark:text-slate-200">
          {result.message}
        </p>
      )}
      {result.rows.length > 0 && (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-sm">
            <tbody>
              {result.rows.map((row, i) => (
                <tr key={i} className={i % 2 ? "bg-slate-50 dark:bg-slate-800/60" : "bg-white dark:bg-slate-900"}>
                  {row.map((cell, j) => (
                    <td
                      key={j}
                      className={`whitespace-pre-line border-b border-slate-100 px-4 py-2.5 align-top dark:border-slate-800 ${
                        j === 0 && row.length > 1
                          ? "w-56 font-bold text-slate-600 dark:text-slate-400"
                          : "font-semibold text-slate-900 dark:text-slate-100"
                      }`}
                    >
                      {cell || "—"}
                    </td>
                  ))}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
      {result.ecStage ? (
        <EcResultActions result={result} />
      ) : (
        <button
          type="button"
          onClick={() => window.print()}
          className="m-4 h-10 rounded-lg bg-teal-700 px-4 text-sm font-bold text-white hover:bg-teal-800 print:hidden"
        >
          Print
        </button>
      )}
    </section>
  );
}

/* EC result actions: Download/Print relay the ORIGINAL digitally
   signed EC PDF from PEARL through our server — never a screenshot
   of this page. Not-ready stages get a clear Malayalam note instead
   of a dead button. */
function EcResultActions({ result }: { result: GovResult }) {
  const [busy, setBusy] = useState<"" | "download" | "print">("");
  const [error, setError] = useState("");

  async function fetchEcPdf(): Promise<Blob> {
    const response = await fetch("/api/ec-status/download", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        sessionId: result.ecDownloadSessionId,
        transactionId: result.ecTransactionId,
      }),
      signal: AbortSignal.timeout(45_000),
    });
    const type = response.headers.get("content-type") || "";
    if (!response.ok || !type.includes("application/pdf")) {
      const data = await response.json().catch(() => ({}));
      throw new Error(
        data.error || "Original EC PDF കിട്ടിയില്ല. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും try ചെയ്യൂ."
      );
    }
    return response.blob();
  }

  async function download() {
    setBusy("download");
    setError("");
    try {
      const blob = await fetchEcPdf();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = "EC.pdf";
      a.click();
      setTimeout(() => URL.revokeObjectURL(url), 60_000);
    } catch (err) {
      setError(govErrorText(err));
    } finally {
      setBusy("");
    }
  }

  async function printPdf() {
    setBusy("print");
    setError("");
    const win = window.open("", "_blank");
    try {
      const blob = await fetchEcPdf();
      const url = URL.createObjectURL(blob);
      if (win) {
        win.location.href = url;
      } else {
        const a = document.createElement("a");
        a.href = url;
        a.download = "EC.pdf";
        a.click();
      }
      setTimeout(() => URL.revokeObjectURL(url), 120_000);
    } catch (err) {
      win?.close();
      setError(govErrorText(err));
    } finally {
      setBusy("");
    }
  }

  if (!result.ecDownloadAvailable) {
    return (
      <p className="m-4 rounded-lg border border-amber-200 bg-amber-50 px-3 py-2 text-sm font-semibold text-amber-800 dark:border-amber-900 dark:bg-amber-950 dark:text-amber-300">
        {result.ecStage === "issued-not-signed"
          ? "Certificate issued ആയി, പക്ഷേ digital signing കഴിഞ്ഞിട്ടില്ല. Signing കഴിഞ്ഞാൽ original EC PDF ഇവിടെ നിന്ന് download ചെയ്യാം. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും check ചെയ്യൂ."
          : "EC ഇതുവരെ ready ആയിട്ടില്ല (in process). Ready ആയാൽ original signed EC PDF ഇവിടെ നിന്ന് തന്നെ download / print ചെയ്യാം. കുറച്ച് കഴിഞ്ഞ് വീണ്ടും check ചെയ്യൂ."}
      </p>
    );
  }

  return (
    <div className="m-4 print:hidden">
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => void download()}
          disabled={busy !== ""}
          className="h-10 rounded-lg bg-teal-700 px-4 text-sm font-bold text-white hover:bg-teal-800 disabled:opacity-60"
        >
          {busy === "download" ? "Downloading…" : "Download EC PDF"}
        </button>
        <button
          type="button"
          onClick={() => void printPdf()}
          disabled={busy !== ""}
          className="h-10 rounded-lg bg-blue-700 px-4 text-sm font-bold text-white hover:bg-blue-800 disabled:opacity-60"
        >
          {busy === "print" ? "Opening…" : "Print EC PDF"}
        </button>
      </div>
      <p className="mt-2 text-xs text-slate-500 dark:text-slate-400">
        PEARL-ലെ original digitally signed EC PDF ആണ് കിട്ടുക.
      </p>
      {error ? (
        <p className="mt-2 rounded-lg border border-red-200 bg-red-50 px-3 py-2 text-sm font-semibold text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          {error}
        </p>
      ) : null}
    </div>
  );
}

function useGovSearch(source: string) {
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");
  const [result, setResult] = useState<GovResult | null>(null);

  async function run(fn: () => Promise<GovResult>) {
    setLoading(true);
    setError("");
    setResult(null);
    try {
      setResult(await fn());
    } catch (err) {
      setError(govErrorText(err));
    } finally {
      setLoading(false);
    }
  }

  const feedback = (
    <>
      {loading && <StatusLoading source={source} />}
      {error && (
        <div className="mt-4 rounded-xl border border-red-200 bg-red-50 px-4 py-3 text-sm text-red-700 dark:border-red-900 dark:bg-red-950 dark:text-red-300">
          {error}
        </div>
      )}
      {result && <GovResultView result={result} source={source} />}
    </>
  );

  return { loading, error, setError, result, run, feedback };
}

const REVENUE_SERVICES: GovOption[] = [
  { value: "3", label: "തരമാറ്റം (Tharam Mattam)" },
  { value: "1", label: "തണ്ടപ്പേർ പകർപ്പ് (Thandapper Pakarppu)" },
  { value: "2", label: "Location Map" },
  { value: "5", label: "FMB" },
  { value: "6", label: "e-BTR" },
  { value: "50", label: "LTIN (Application Number)" },
];

function StatusRevenueApplicationTool() {
  const [service, setService] = useState("3");
  const [applicationNumber, setApplicationNumber] = useState("");
  const search = useGovSearch("Revenue");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const number = applicationNumber.trim();
    if (!number) {
      search.setError("Application Number enter ചെയ്യൂ.");
      return;
    }
    void search.run(async () => {
      const data = await postJson("/api/revenue-status", {
        kind: "application",
        service,
        applicationNumber: number,
      });
      return { found: !!data.found, message: data.message ?? "", rows: data.rows ?? [] };
    });
  }

  return (
    <GovShell
      title="Revenue Application Status"
      subtitle="തരമാറ്റം ഉൾപ്പെടെ Revenue അപേക്ഷകളുടെ status"
      hint="Customer കയ്യിൽ കരുതേണ്ടത്: അപേക്ഷിച്ചപ്പോൾ കിട്ടിയ Application Number (ഉദാ: 1/2022/1134). Source: Revenue Department, Kerala."
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-[1fr_1.2fr_auto] sm:items-end">
        <div>
          <label className={govLabelClass} htmlFor="rev-service">Service</label>
          <select id="rev-service" className={govInputClass} value={service} onChange={(e) => setService(e.target.value)}>
            {REVENUE_SERVICES.map((s) => (
              <option key={s.value} value={s.value}>{s.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={govLabelClass} htmlFor="rev-appno">Application Number</label>
          <input
            id="rev-appno"
            className={govInputClass}
            value={applicationNumber}
            onChange={(e) => setApplicationNumber(e.target.value)}
            placeholder="ഉദാ: 1/2022/1134"
            autoComplete="off"
          />
        </div>
        <button type="submit" disabled={search.loading} className="h-11 rounded-lg bg-blue-600 px-5 text-sm font-bold text-white disabled:opacity-60">
          {search.loading ? "Checking..." : "Check Status"}
        </button>
      </form>
      {search.feedback}
    </GovShell>
  );
}

async function fetchRevenueOptions(payload: Record<string, string>): Promise<GovOption[]> {
  const data = await postJson("/api/revenue-status", { kind: "options", ...payload });
  return Array.isArray(data.options) ? data.options : [];
}

function StatusPokkuvaravuTool() {
  const [district, setDistrict] = useState("10");
  const [sros, setSros] = useState<GovOption[]>([]);
  const [sro, setSro] = useState("");
  const [year, setYear] = useState(String(new Date().getFullYear()));
  const [docNo, setDocNo] = useState("");
  const [docDate, setDocDate] = useState("");
  const [optionsLoading, setOptionsLoading] = useState(false);
  const search = useGovSearch("Revenue Pokkuvaravu");
  const years = React.useMemo(() => {
    const now = new Date().getFullYear();
    return Array.from({ length: now - 2014 }, (_, i) => String(now - i));
  }, []);

  React.useEffect(() => {
    let alive = true;
    setOptionsLoading(true);
    setSro("");
    fetchRevenueOptions({ option: "sro", district })
      .then((options) => { if (alive) setSros(options); })
      .catch(() => { if (alive) setSros([]); })
      .finally(() => { if (alive) setOptionsLoading(false); });
    return () => { alive = false; };
  }, [district]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!sro || !docNo.trim()) {
      search.setError("SRO select ചെയ്ത് Document Number enter ചെയ്യൂ.");
      return;
    }
    const [y, m, d] = docDate.split("-");
    void search.run(async () => {
      const data = await postJson("/api/revenue-status", {
        kind: "pokkuvaravu",
        district,
        sro,
        year,
        docNo: docNo.trim(),
        docDate: docDate ? `${d}-${m}-${y}` : "",
      });
      return { found: !!data.found, message: data.message ?? "", rows: data.rows ?? [] };
    });
  }

  return (
    <GovShell
      title="പോക്കുവരവ് Status"
      subtitle="Pokkuvaravu (mutation) — registered document വെച്ച് check ചെയ്യാം"
      hint="Customer കയ്യിൽ കരുതേണ്ടത്: registered deed-ന്റെ Document Number, Year, SRO, Document Date. Source: Revenue Department Verify Land."
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className={govLabelClass} htmlFor="pv-district">District</label>
          <select id="pv-district" className={govInputClass} value={district} onChange={(e) => setDistrict(e.target.value)}>
            {DISTRICTS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </div>
        <div>
          <label className={govLabelClass} htmlFor="pv-sro">Sub-Registrar Office (SRO)</label>
          <select id="pv-sro" className={govInputClass} value={sro} onChange={(e) => setSro(e.target.value)} disabled={optionsLoading}>
            <option value="">{optionsLoading ? "SRO list എടുക്കുന്നു…" : "SRO select ചെയ്യൂ"}</option>
            {sros.map((s) => <option key={s.value} value={s.value}>{s.label}</option>)}
          </select>
        </div>
        <div>
          <label className={govLabelClass} htmlFor="pv-year">Year</label>
          <select id="pv-year" className={govInputClass} value={year} onChange={(e) => setYear(e.target.value)}>
            {years.map((y) => <option key={y} value={y}>{y}</option>)}
          </select>
        </div>
        <div>
          <label className={govLabelClass} htmlFor="pv-docno">Document Number</label>
          <input id="pv-docno" className={govInputClass} value={docNo} onChange={(e) => setDocNo(e.target.value.replace(/\D/g, ""))} placeholder="Document No" inputMode="numeric" autoComplete="off" />
        </div>
        <div>
          <label className={govLabelClass} htmlFor="pv-docdate">Document Date</label>
          <input id="pv-docdate" type="date" className={govInputClass} value={docDate} onChange={(e) => setDocDate(e.target.value)} />
        </div>
        <div className="flex items-end">
          <button type="submit" disabled={search.loading} className="h-11 w-full rounded-lg bg-blue-600 px-5 text-sm font-bold text-white disabled:opacity-60">
            {search.loading ? "Checking..." : "Check Status"}
          </button>
        </div>
      </form>
      {search.feedback}
    </GovShell>
  );
}

function StatusThandaperTool() {
  const [district, setDistrict] = useState("10");
  const [taluks, setTaluks] = useState<GovOption[]>([]);
  const [taluk, setTaluk] = useState("");
  const [villages, setVillages] = useState<GovOption[]>([]);
  const [village, setVillage] = useState("");
  const [searchTypes, setSearchTypes] = useState<GovOption[]>([]);
  const [searchType, setSearchType] = useState("");
  const [blocks, setBlocks] = useState<GovOption[]>([]);
  const [block, setBlock] = useState("");
  const [mode, setMode] = useState<"tp" | "survey">("tp");
  const [number, setNumber] = useState("");
  const [subNumber, setSubNumber] = useState("");
  const search = useGovSearch("Revenue Thandaper");

  React.useEffect(() => {
    setTaluk(""); setVillage(""); setSearchType(""); setBlock("");
    fetchRevenueOptions({ option: "taluk", district }).then(setTaluks).catch(() => setTaluks([]));
  }, [district]);
  React.useEffect(() => {
    setVillage(""); setSearchType(""); setBlock("");
    if (taluk) fetchRevenueOptions({ option: "village", district, taluk }).then(setVillages).catch(() => setVillages([]));
  }, [district, taluk]);
  React.useEffect(() => {
    setSearchType(""); setBlock("");
    if (village) fetchRevenueOptions({ option: "searchtype", district, taluk, village }).then(setSearchTypes).catch(() => setSearchTypes([]));
  }, [district, taluk, village]);
  React.useEffect(() => {
    setBlock("");
    if (searchType) fetchRevenueOptions({ option: "block", district, taluk, village, searchType }).then(setBlocks).catch(() => setBlocks([]));
  }, [district, taluk, village, searchType]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!taluk || !village || !block || !number.trim()) {
      search.setError("Taluk, Village, Block select ചെയ്ത് Number enter ചെയ്യൂ.");
      return;
    }
    void search.run(async () => {
      const data = await postJson("/api/revenue-status", {
        kind: "thandaper",
        district, taluk, village, block, mode,
        number: number.trim(), subNumber: subNumber.trim(),
      });
      return { found: !!data.found, message: data.message ?? "", rows: data.rows ?? [] };
    });
  }

  const cascade = (
    id: string, label: string, value: string,
    options: GovOption[], onChange: (v: string) => void, placeholder: string
  ) => (
    <div>
      <label className={govLabelClass} htmlFor={id}>{label}</label>
      <select id={id} className={govInputClass} value={value} onChange={(e) => onChange(e.target.value)} disabled={options.length === 0}>
        <option value="">{placeholder}</option>
        {options.map((o) => <option key={o.value} value={o.value}>{o.label}</option>)}
      </select>
    </div>
  );

  return (
    <GovShell
      title="തണ്ടപ്പേര് / നികുതി കുടിശ്ശിക"
      subtitle="Thandaper / Tax Dues & Ownership check"
      hint="Customer കയ്യിൽ കരുതേണ്ടത്: പഴയ tax receipt (തണ്ടപ്പേർ number-ഉം village-ഉം അതിലുണ്ട്). Source: Revenue Department Verify Land."
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        <div>
          <label className={govLabelClass} htmlFor="tp-district">District</label>
          <select id="tp-district" className={govInputClass} value={district} onChange={(e) => setDistrict(e.target.value)}>
            {DISTRICTS.map((d) => <option key={d.value} value={d.value}>{d.label}</option>)}
          </select>
        </div>
        {cascade("tp-taluk", "Taluk", taluk, taluks, setTaluk, "Taluk select ചെയ്യൂ")}
        {cascade("tp-village", "Village", village, villages, setVillage, "Village select ചെയ്യൂ")}
        {cascade("tp-searchtype", "Search By", searchType, searchTypes, setSearchType, "Search type select ചെയ്യൂ")}
        {cascade("tp-block", "Block", block, blocks, setBlock, "Block select ചെയ്യൂ")}
        <div>
          <span className={govLabelClass}>Number Type</span>
          <div className="flex h-11 items-center gap-4 text-sm font-semibold text-slate-700">
            <label className="flex items-center gap-1.5">
              <input type="radio" name="tp-mode" checked={mode === "tp"} onChange={() => setMode("tp")} />
              തണ്ടപ്പേർ No
            </label>
            <label className="flex items-center gap-1.5">
              <input type="radio" name="tp-mode" checked={mode === "survey"} onChange={() => setMode("survey")} />
              Survey No
            </label>
          </div>
        </div>
        <div>
          <label className={govLabelClass} htmlFor="tp-number">{mode === "tp" ? "Thandaper Number" : "Survey Number"}</label>
          <input id="tp-number" className={govInputClass} value={number} onChange={(e) => setNumber(e.target.value.replace(/\D/g, ""))} placeholder={mode === "tp" ? "TP No" : "Survey No"} inputMode="numeric" autoComplete="off" />
        </div>
        <div>
          <label className={govLabelClass} htmlFor="tp-sub">Sub Number (ഉണ്ടെങ്കിൽ)</label>
          <input id="tp-sub" className={govInputClass} value={subNumber} onChange={(e) => setSubNumber(e.target.value)} placeholder="Sub No" autoComplete="off" />
        </div>
        <div className="flex items-end">
          <button type="submit" disabled={search.loading} className="h-11 w-full rounded-lg bg-blue-600 px-5 text-sm font-bold text-white disabled:opacity-60">
            {search.loading ? "Checking..." : "Check"}
          </button>
        </div>
      </form>
      {search.feedback}
    </GovShell>
  );
}

function StatusEcTool() {
  const [transactionId, setTransactionId] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [captchaImage, setCaptchaImage] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const search = useGovSearch("PEARL EC");

  const loadCaptcha = React.useCallback(async () => {
    setCaptchaLoading(true);
    setCaptcha("");
    try {
      const response = await fetch("/api/ec-status/captcha", {
        signal: AbortSignal.timeout(CLIENT_TIMEOUT_MS),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false) {
        throw new Error(data.error || "Captcha എടുക്കാൻ കഴിഞ്ഞില്ല.");
      }
      setSessionId(data.sessionId);
      setCaptchaImage(data.captchaImage);
    } catch (err) {
      setCaptchaImage("");
      search.setError(govErrorText(err));
    } finally {
      setCaptchaLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => { void loadCaptcha(); }, [loadCaptcha]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!transactionId.trim() || !captcha.trim()) {
      search.setError("Transaction ID-ഉം captcha-യും enter ചെയ്യൂ.");
      return;
    }
    if (!sessionId) {
      search.setError("Captcha refresh ചെയ്തിട്ട് വീണ്ടും try ചെയ്യൂ.");
      return;
    }
    void search.run(async () => {
      try {
        const data = await postJson("/api/ec-status/status", {
          sessionId,
          transactionId: transactionId.trim(),
          captcha: captcha.trim(),
        });
        return {
          found: !!data.found,
          message: data.message ?? "",
          rows: data.rows ?? [],
          ecStage: data.isEc ? (data.stage ?? "message") : undefined,
          ecDownloadAvailable: !!data.downloadAvailable,
          ecDownloadSessionId: data.downloadSessionId ?? "",
          ecTransactionId: transactionId.trim().toUpperCase(),
        };
      } finally {
        // Captcha is single-use; load a fresh one for the next search.
        // (The download session is separate and stays valid 15 min.)
        void loadCaptcha();
      }
    });
  }

  return (
    <GovShell
      title="Encumbrance Certificate (EC) Status"
      subtitle="PEARL — Registration Department application status"
      hint="Customer കയ്യിൽ കരുതേണ്ടത്: EC apply ചെയ്തപ്പോൾ SMS-ൽ വന്ന Transaction ID (ആദ്യത്തെ അക്ഷരം P/E/T ഉൾപ്പെടെ full number). Captcha ചിത്രത്തിൽ കാണുന്നത് അതേപടി type ചെയ്യൂ."
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-[1.2fr_1fr_auto] sm:items-end">
        <div>
          <label className={govLabelClass} htmlFor="ec-txn">Transaction ID / Token No</label>
          <input
            id="ec-txn"
            className={govInputClass}
            value={transactionId}
            onChange={(e) => setTransactionId(e.target.value.toUpperCase())}
            placeholder="ഉദാ: E123456789"
            autoComplete="off"
          />
        </div>
        <div>
          <label className={govLabelClass} htmlFor="ec-captcha">Captcha</label>
          <div className="flex items-center gap-2">
            {captchaImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={captchaImage} alt="Captcha" className="h-11 rounded-lg border border-slate-300 bg-white" />
            ) : (
              <div className="flex h-11 w-[120px] items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-xs text-slate-500">
                {captchaLoading ? "Loading…" : "—"}
              </div>
            )}
            <button type="button" onClick={() => void loadCaptcha()} disabled={captchaLoading} className="h-11 rounded-lg bg-slate-200 px-3 text-sm font-bold text-slate-700 disabled:opacity-60" aria-label="Captcha refresh">
              ↻
            </button>
            <input
              id="ec-captcha"
              className={govInputClass}
              value={captcha}
              onChange={(e) => setCaptcha(e.target.value)}
              placeholder="Captcha"
              autoComplete="off"
            />
          </div>
        </div>
        <button type="submit" disabled={search.loading || captchaLoading} className="h-11 rounded-lg bg-blue-600 px-5 text-sm font-bold text-white disabled:opacity-60">
          {search.loading ? "Checking..." : "Check Status"}
        </button>
      </form>
      {search.feedback}
    </GovShell>
  );
}


function StatusEnteBhoomiLtinTool() {
  const [ltin, setLtin] = useState("");
  const [captcha, setCaptcha] = useState("");
  const [captchaImage, setCaptchaImage] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const search = useGovSearch("Ente Bhoomi");

  const loadCaptcha = React.useCallback(async () => {
    setCaptchaLoading(true);
    setCaptcha("");
    try {
      const response = await fetch("/api/entebhoomi-ltin/captcha", {
        signal: AbortSignal.timeout(45_000),
      });
      const data = await response.json().catch(() => ({}));
      if (!response.ok || data.success === false) {
        throw new Error(data.error || "Captcha എടുക്കാൻ കഴിഞ്ഞില്ല.");
      }
      setSessionId(data.sessionId);
      setCaptchaImage(data.captchaImage);
    } catch (err) {
      setCaptchaImage("");
      search.setError(govErrorText(err));
    } finally {
      setCaptchaLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  React.useEffect(() => { void loadCaptcha(); }, [loadCaptcha]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!ltin.trim() || !captcha.trim()) {
      search.setError("LTIN code-ഉം captcha-യും enter ചെയ്യൂ.");
      return;
    }
    if (!sessionId) {
      search.setError("Captcha refresh ചെയ്തിട്ട് വീണ്ടും try ചെയ്യൂ.");
      return;
    }
    void search.run(async () => {
      try {
        const data = await postJson(
          "/api/entebhoomi-ltin/status",
          {
            sessionId,
            ltin: ltin.trim(),
            captcha: captcha.trim(),
          },
          45_000
        );
        return { found: !!data.found, message: data.message ?? "", rows: data.rows ?? [] };
      } finally {
        // Captcha is single-use; load a fresh one for the next search.
        void loadCaptcha();
      }
    });
  }

  return (
    <GovShell
      title="Ente Bhoomi LTIN Status"
      subtitle="എന്റെ ഭൂമി — land transaction (LTIN) application status"
      hint="Customer കയ്യിൽ കരുതേണ്ടത്: Ente Bhoomi-യിൽ അപേക്ഷിച്ചപ്പോൾ കിട്ടിയ LTIN code (ഉദാ: 2020ABCDEF). Captcha ചിത്രത്തിൽ കാണുന്നത് അതേപടി type ചെയ്യൂ. Site slow ആകാം, കുറച്ച് wait ചെയ്യൂ."
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-[1.2fr_1fr_auto] sm:items-end">
        <div>
          <label className={govLabelClass} htmlFor="eb-ltin">LTIN Code</label>
          <input
            id="eb-ltin"
            className={govInputClass}
            value={ltin}
            onChange={(e) => setLtin(e.target.value.toUpperCase())}
            placeholder="ഉദാ: 2020ABCDEF"
            autoComplete="off"
          />
        </div>
        <div>
          <label className={govLabelClass} htmlFor="eb-captcha">Captcha</label>
          <div className="flex items-center gap-2">
            {captchaImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={captchaImage} alt="Captcha" className="h-11 rounded-lg border border-slate-300 bg-white" />
            ) : (
              <div className="flex h-11 w-[120px] items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-xs text-slate-500">
                {captchaLoading ? "Loading…" : "—"}
              </div>
            )}
            <button type="button" onClick={() => void loadCaptcha()} disabled={captchaLoading} className="h-11 rounded-lg bg-slate-200 px-3 text-sm font-bold text-slate-700 disabled:opacity-60" aria-label="Captcha refresh">
              ↻
            </button>
            <input
              id="eb-captcha"
              className={govInputClass}
              value={captcha}
              onChange={(e) => setCaptcha(e.target.value)}
              placeholder="Captcha"
              autoComplete="off"
            />
          </div>
        </div>
        <button type="submit" disabled={search.loading || captchaLoading} className="h-11 rounded-lg bg-blue-600 px-5 text-sm font-bold text-white disabled:opacity-60">
          {search.loading ? "Checking..." : "Check Status"}
        </button>
      </form>
      {search.feedback}
    </GovShell>
  );
}

function StatusKsmartTool() {
  const [mode, setMode] = useState<"file" | "application">("file");
  const [number, setNumber] = useState("");
  const search = useGovSearch("K-SMART");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const value = number.trim();
    if (!value) {
      search.setError(
        mode === "file"
          ? "File No enter ചെയ്യൂ."
          : "Application / Inward Number enter ചെയ്യൂ."
      );
      return;
    }
    void search.run(async () => {
      const data = await postJson("/api/ksmart-status", { mode, number: value });
      return { found: !!data.found, message: data.message ?? "", rows: data.rows ?? [] };
    });
  }

  return (
    <GovShell
      title="K-SMART File / Application Status"
      subtitle="പഞ്ചായത്ത് / നഗരസഭ K-SMART അപേക്ഷയുടെ status-ഉം file ഇപ്പോൾ ഏത് seat-ൽ ആണെന്നും"
      hint="Customer കയ്യിൽ കരുതേണ്ടത്: K-SMART acknowledgement-ലെ File No (ഉദാ: 1234567-2026) അല്ലെങ്കിൽ Application / Inward Number. Login/OTP വേണ്ട. Source: K-SMART, LSGD Kerala."
    >
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-[1fr_1.4fr_auto] sm:items-end">
        <div>
          <label className={govLabelClass} htmlFor="ks-mode">Search By</label>
          <select
            id="ks-mode"
            className={govInputClass}
            value={mode}
            onChange={(e) => setMode(e.target.value as "file" | "application")}
          >
            <option value="file">File No</option>
            <option value="application">Application / Inward Number</option>
          </select>
        </div>
        <div>
          <label className={govLabelClass} htmlFor="ks-number">
            {mode === "file" ? "File No" : "Application / Inward Number"}
          </label>
          <input
            id="ks-number"
            className={govInputClass}
            value={number}
            onChange={(e) => setNumber(e.target.value.toUpperCase())}
            placeholder={mode === "file" ? "ഉദാ: 1234567-2026" : "Acknowledgement-ലെ number"}
            autoComplete="off"
          />
        </div>
        <button type="submit" disabled={search.loading} className="h-11 rounded-lg bg-blue-600 px-5 text-sm font-bold text-white disabled:opacity-60">
          {search.loading ? "Checking..." : "Check Status"}
        </button>
      </form>
      {search.feedback}
    </GovShell>
  );
}

function PassportAppointmentForm() {
  const [offices, setOffices] = useState<GovOption[]>([]);
  const [centres, setCentres] = useState<GovOption[]>([]);
  // Centre is in Malappuram district: RPO Kozhikode (id 24 on the
  // official list) serves it; default centre PSK Malappuram II.
  // Staff can change both — lists come live from Passport Seva.
  const [pboId, setPboId] = useState("24");
  const [pskName, setPskName] = useState("PSK Malappuram II");
  const [captcha, setCaptcha] = useState("");
  const [captchaImage, setCaptchaImage] = useState("");
  const [sessionId, setSessionId] = useState("");
  const [captchaLoading, setCaptchaLoading] = useState(false);
  const search = useGovSearch("Passport Seva");

  const loadCaptcha = React.useCallback(async () => {
    setCaptchaLoading(true);
    setCaptcha("");
    try {
      const data = await postJson("/api/passport-appointment", { kind: "captcha" });
      setSessionId(data.sessionId);
      setCaptchaImage(data.captchaImage);
    } catch (err) {
      setCaptchaImage("");
      search.setError(govErrorText(err));
    } finally {
      setCaptchaLoading(false);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const loadCentres = React.useCallback(async (officeId: string) => {
    try {
      const data = await postJson("/api/passport-appointment", {
        kind: "options",
        pboId: officeId,
      });
      if (Array.isArray(data.offices) && data.offices.length > 0) {
        setOffices(data.offices);
      }
      const list: GovOption[] = Array.isArray(data.centres) ? data.centres : [];
      setCentres(list);
      setPskName((current) =>
        list.some((c) => c.value === current)
          ? current
          : list.find((c) => c.value === "PSK Malappuram II")?.value ?? ""
      );
    } catch {
      // Keep the Kozhikode/Malappuram defaults; check will surface
      // a friendly error if Passport Seva is unreachable.
    }
  }, []);

  React.useEffect(() => {
    void loadCaptcha();
    void loadCentres("24");
  }, [loadCaptcha, loadCentres]);

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!pboId || !captcha.trim()) {
      search.setError("Passport Office select ചെയ്ത് captcha enter ചെയ്യൂ.");
      return;
    }
    if (!sessionId) {
      search.setError("Captcha refresh ചെയ്തിട്ട് വീണ്ടും try ചെയ്യൂ.");
      return;
    }
    void search.run(async () => {
      try {
        const data = await postJson("/api/passport-appointment", {
          kind: "check",
          pboId,
          pskName,
          captcha: captcha.trim(),
          sessionId,
        });
        return { found: !!data.found, message: data.message ?? "", rows: data.rows ?? [] };
      } finally {
        // Captcha is single-use; load a fresh one for the next check.
        void loadCaptcha();
      }
    });
  }

  return (
    <>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-[1fr_1.2fr_1.2fr_auto] lg:items-end">
        <div>
          <label className={govLabelClass} htmlFor="pp-office">Passport Office (RPO)</label>
          <select
            id="pp-office"
            className={govInputClass}
            value={pboId}
            onChange={(e) => {
              setPboId(e.target.value);
              setCentres([]);
              void loadCentres(e.target.value);
            }}
          >
            {offices.length === 0 && <option value="24">Kozhikode</option>}
            {offices.map((o) => (
              <option key={o.value} value={o.value}>{o.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={govLabelClass} htmlFor="pp-centre">PSK / POPSK Centre</label>
          <select
            id="pp-centre"
            className={govInputClass}
            value={pskName}
            onChange={(e) => setPskName(e.target.value)}
          >
            <option value="">എല്ലാ centres-ഉം (All centres)</option>
            {centres.length === 0 && (
              <option value="PSK Malappuram II">PSK Malappuram II</option>
            )}
            {centres.map((c) => (
              <option key={c.value} value={c.value}>{c.label}</option>
            ))}
          </select>
        </div>
        <div>
          <label className={govLabelClass} htmlFor="pp-captcha">Captcha</label>
          <div className="flex items-center gap-2">
            {captchaImage ? (
              // eslint-disable-next-line @next/next/no-img-element
              <img src={captchaImage} alt="Captcha" className="h-14 w-[150px] shrink-0 rounded-lg border border-slate-300 bg-white object-contain dark:border-slate-600" />
            ) : (
              <div className="flex h-14 w-[150px] shrink-0 items-center justify-center rounded-lg border border-slate-300 bg-slate-50 text-xs text-slate-500 dark:border-slate-600 dark:bg-slate-800 dark:text-slate-400">
                {captchaLoading ? "Loading…" : "—"}
              </div>
            )}
            <button type="button" onClick={() => void loadCaptcha()} disabled={captchaLoading} className="h-11 rounded-lg bg-slate-200 px-3 text-sm font-bold text-slate-700 disabled:opacity-60 dark:bg-slate-700 dark:text-slate-100" aria-label="Captcha refresh">
              ↻
            </button>
            <input
              id="pp-captcha"
              className={govInputClass}
              value={captcha}
              onChange={(e) => setCaptcha(e.target.value.toUpperCase())}
              placeholder="Captcha"
              autoComplete="off"
            />
          </div>
        </div>
        <button type="submit" disabled={search.loading || captchaLoading} className="h-11 rounded-lg bg-blue-600 px-5 text-sm font-bold text-white disabled:opacity-60">
          {search.loading ? "Checking..." : "Check Availability"}
        </button>
      </form>
      {search.feedback}
    </>
  );
}

function PassportTrackForm() {
  const [fileNo, setFileNo] = useState("");
  const [dob, setDob] = useState("");
  const search = useGovSearch("Passport Seva");

  function submit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!fileNo.trim() || !dob) {
      search.setError("File Number-ഉം Date of Birth-ഉം enter ചെയ്യൂ.");
      return;
    }
    const [yyyy, mm, dd] = dob.split("-");
    void search.run(async () => {
      const data = await postJson(
        "/api/passport-appointment",
        { kind: "track", fileNo: fileNo.trim(), dob: `${dd}-${mm}-${yyyy}` },
        55_000
      );
      return { found: !!data.found, message: data.message ?? "", rows: data.rows ?? [] };
    });
  }

  return (
    <>
      <form onSubmit={submit} className="grid gap-4 sm:grid-cols-[1.4fr_1fr_auto] sm:items-end">
        <div>
          <label className={govLabelClass} htmlFor="pp-fileno">File Number</label>
          <input
            id="pp-fileno"
            className={govInputClass}
            value={fileNo}
            onChange={(e) => setFileNo(e.target.value.toUpperCase())}
            placeholder="ഉദാ: KOZ071234567890"
            autoComplete="off"
            maxLength={15}
          />
        </div>
        <div>
          <label className={govLabelClass} htmlFor="pp-dob">Date of Birth</label>
          <input
            id="pp-dob"
            type="date"
            className={govInputClass}
            value={dob}
            onChange={(e) => setDob(e.target.value)}
            autoComplete="off"
          />
        </div>
        <button type="submit" disabled={search.loading} className="h-11 rounded-lg bg-blue-600 px-5 text-sm font-bold text-white disabled:opacity-60">
          {search.loading ? "Checking..." : "Track Status"}
        </button>
      </form>
      {search.feedback}
    </>
  );
}

function StatusPassportAppointmentTool() {
  const [tab, setTab] = useState<"appointment" | "track">("appointment");
  const tabClass = (active: boolean) =>
    `h-10 flex-1 rounded-lg px-3 text-sm font-bold transition sm:flex-none sm:px-5 ${
      active
        ? "bg-blue-600 text-white shadow-sm"
        : "bg-slate-100 text-slate-600 hover:bg-slate-200 dark:bg-slate-800 dark:text-slate-300 dark:hover:bg-slate-700"
    }`;
  return (
    <GovShell
      title="Passport Services"
      subtitle={
        tab === "appointment"
          ? "ഏത് PSK/POPSK-ൽ ഏറ്റവും അടുത്ത appointment തീയതി കിട്ടും എന്ന് (Normal / Tatkaal / PCC)"
          : "Passport application status — File Number + Date of Birth (captcha/login വേണ്ട)"
      }
      hint={
        tab === "appointment"
          ? "Login വേണ്ട. Passport Office-ഉം centre-ഉം select ചെയ്ത് captcha type ചെയ്താൽ മതി. Kozhikode RPO-യുടെ appointment opening time ഉച്ചയ്ക്ക് 1:30 ആണ്. Source: Passport Seva, Ministry of External Affairs."
          : "Customer കയ്യിൽ കരുതേണ്ടത്: acknowledgement-ലെ File Number-ഉം Date of Birth-ഉം. Source: Passport Seva Virtual Assistant, Ministry of External Affairs."
      }
    >
      <div className="mb-4 flex gap-2">
        <button type="button" className={tabClass(tab === "appointment")} onClick={() => setTab("appointment")}>
          Appointment Availability
        </button>
        <button type="button" className={tabClass(tab === "track")} onClick={() => setTab("track")}>
          Track Application Status
        </button>
      </div>
      {tab === "appointment" ? <PassportAppointmentForm /> : <PassportTrackForm />}
    </GovShell>
  );
}

type StatusView = "center" | "edistrict" | "gazette" | "revenue-application" | "pokkuvaravu" | "thandaper" | "ec" | "entebhoomi-ltin" | "ksmart" | "passport-appointment";

export default function StatusCenterTool() {
  const [view, setView] = useState<StatusView>("center");

  if (view !== "center") {
    return (
      <div className="h-full overflow-y-auto bg-[var(--staff-background,#f7f3ff)] dark:bg-slate-950">
        <div className="flex min-h-full w-full flex-col px-4 py-3 sm:px-6">
          <button
            type="button"
            onClick={() => setView("center")}
            className="mb-3 flex items-center gap-1.5 rounded-xl bg-white px-3 py-2 text-xs font-extrabold text-slate-700 shadow-sm ring-1 ring-slate-200 transition hover:bg-slate-100 dark:bg-slate-900 dark:text-slate-200 dark:ring-slate-700 dark:hover:bg-slate-800"
          >
            <ArrowLeft size={14} /> Status Center
          </button>
          <div className="flex-1 overflow-hidden rounded-3xl border border-slate-200 bg-white shadow-sm dark:border-slate-700 dark:bg-slate-900">
            {view === "edistrict" ? (
              <StatusEdistrictTool />
            ) : view === "gazette" ? (
              <StatusGazetteTool />
            ) : view === "revenue-application" ? (
              <StatusRevenueApplicationTool />
            ) : view === "pokkuvaravu" ? (
              <StatusPokkuvaravuTool />
            ) : view === "thandaper" ? (
              <StatusThandaperTool />
            ) : view === "ksmart" ? (
              <StatusKsmartTool />
            ) : view === "passport-appointment" ? (
              <StatusPassportAppointmentTool />
            ) : view === "entebhoomi-ltin" ? (
              <StatusEnteBhoomiLtinTool />
            ) : (
              <StatusEcTool />
            )}
          </div>
        </div>
      </div>
    );
  }

  return (
    <CustomStatusLinksProvider>
    <div className="h-full overflow-y-auto bg-[var(--staff-background,#f7f3ff)] dark:bg-slate-950">
      <div className="flex min-h-full w-full flex-col px-4 py-3 sm:px-6">
        <p className="text-[10px] font-extrabold uppercase tracking-[0.18em] text-blue-600">
          Available Services
        </p>
        <h2 className="mt-0.5 text-lg font-black tracking-tight text-slate-800 dark:text-slate-100">
          Check application status
        </h2>
        <p className="mt-1 text-sm text-slate-500 dark:text-slate-400">
          Government application status &amp; certificate services
        </p>
        <div className="mt-3 grid min-h-0 flex-1 grid-cols-2 gap-2 [grid-auto-rows:minmax(0,1fr)] sm:grid-cols-3 lg:grid-cols-4">
          <button
            type="button"
            onClick={() => setView("edistrict")}
            className="group min-h-[92px] rounded-2xl border border-blue-100 bg-gradient-to-br from-blue-50 to-white dark:border-slate-700 dark:bg-slate-900 dark:bg-none p-3.5 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-blue-300 hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-blue-600 text-white shadow-sm">
                <ClipboardCheck size={19} />
              </div>
              <ArrowUpRight size={16} className="text-slate-300 transition group-hover:text-blue-600" />
            </div>
            <h3 className="mt-3 text-sm font-black text-slate-800 dark:text-slate-100">e-District</h3>
            <p className="mt-0.5 text-xs leading-4 text-slate-500 dark:text-slate-400">
              Certificate application status
            </p>
          </button>
          <button
            type="button"
            onClick={() => setView("gazette")}
            className="group min-h-[92px] rounded-2xl border border-violet-100 bg-gradient-to-br from-violet-50 to-white dark:border-slate-700 dark:bg-slate-900 dark:bg-none p-3.5 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:border-violet-300 hover:shadow-md"
          >
            <div className="flex items-start justify-between gap-2">
              <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-violet-600 text-white shadow-sm">
                <ScrollText size={19} />
              </div>
              <ArrowUpRight size={16} className="text-slate-300 transition group-hover:text-violet-600" />
            </div>
            <h3 className="mt-3 text-sm font-black text-slate-800 dark:text-slate-100">Kerala Gazette</h3>
            <p className="mt-0.5 text-xs leading-4 text-slate-500 dark:text-slate-400">
              Gazette application status
            </p>
          </button>
          {[
            {
              view: "revenue-application" as const,
              title: "Revenue Application",
              desc: "തരമാറ്റം, തണ്ടപ്പേർ പകർപ്പ്, FMB… status",
              icon: <Landmark size={19} />,
              ring: "border-emerald-100 hover:border-emerald-300",
              bg: "from-emerald-50 to-white",
              chip: "bg-emerald-600",
            },
            {
              view: "pokkuvaravu" as const,
              title: "പോക്കുവരവ്",
              desc: "Pokkuvaravu (mutation) status",
              icon: <FileSearch size={19} />,
              ring: "border-teal-100 hover:border-teal-300",
              bg: "from-teal-50 to-white",
              chip: "bg-teal-600",
            },
            {
              view: "thandaper" as const,
              title: "തണ്ടപ്പേര് / നികുതി",
              desc: "Thandaper, tax dues & ownership",
              icon: <ReceiptText size={19} />,
              ring: "border-amber-100 hover:border-amber-300",
              bg: "from-amber-50 to-white",
              chip: "bg-amber-600",
            },
            {
              view: "ec" as const,
              title: "EC Status",
              desc: "Encumbrance Certificate (PEARL)",
              icon: <ShieldCheck size={19} />,
              ring: "border-rose-100 hover:border-rose-300",
              bg: "from-rose-50 to-white",
              chip: "bg-rose-600",
            },
            {
              view: "entebhoomi-ltin" as const,
              title: "Ente Bhoomi LTIN Status",
              desc: "Land transaction (LTIN) status",
              icon: <MapPinned size={19} />,
              ring: "border-green-100 hover:border-green-300",
              bg: "from-green-50 to-white",
              chip: "bg-green-600",
            },
            {
              view: "ksmart" as const,
              title: "K-SMART Status",
              desc: "പഞ്ചായത്ത്/നഗരസഭ file & application status",
              icon: <FolderSearch size={19} />,
              ring: "border-cyan-100 hover:border-cyan-300",
              bg: "from-cyan-50 to-white",
              chip: "bg-cyan-600",
            },
            {
              view: "passport-appointment" as const,
              title: "Passport Services",
              desc: "Appointment dates & application status",
              icon: <CalendarCheck size={19} />,
              ring: "border-indigo-100 hover:border-indigo-300",
              bg: "from-indigo-50 to-white",
              chip: "bg-indigo-600",
            },
          ].map((card) => (
            <button
              key={card.view}
              type="button"
              onClick={() => setView(card.view)}
              className={`group min-h-[92px] rounded-2xl border bg-gradient-to-br p-3.5 text-left shadow-sm transition-all duration-200 hover:-translate-y-0.5 hover:shadow-md dark:border-slate-700 dark:bg-slate-900 dark:bg-none ${card.ring} ${card.bg}`}
            >
              <div className="flex items-start justify-between gap-2">
                <div className={`flex h-10 w-10 items-center justify-center rounded-xl text-white shadow-sm ${card.chip}`}>
                  {card.icon}
                </div>
                <ArrowUpRight size={16} className="text-slate-300 transition group-hover:text-blue-600" />
              </div>
              <h3 className="mt-3 text-sm font-black text-slate-800 dark:text-slate-100">{card.title}</h3>
              <p className="mt-0.5 text-xs leading-4 text-slate-500 dark:text-slate-400">{card.desc}</p>
            </button>
          ))}
          <CustomStatusLinkCards />
        </div>
        <CustomStatusLinkManager />
      </div>
    </div>
    </CustomStatusLinksProvider>
  );
}
