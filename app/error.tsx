"use client";

/* Global error boundary (2027-01-01, Website Analyzer round).
 * Plain Malayalam fallback + retry; the error is reported to the
 * Analyzer (sanitized server-side) so admin sees it in Settings →
 * Website Analyzer → Errors with a probable cause. */

import { useEffect } from "react";
import { reportAnalyzerError } from "./components/AnalyzerTracker";

export default function ErrorPage({
  error,
  unstable_retry,
  reset,
}: {
  error: Error & { digest?: string };
  unstable_retry?: () => void;
  reset?: () => void;
}) {
  useEffect(() => {
    console.error(error);
    reportAnalyzerError(
      typeof window !== "undefined" ? window.location.pathname : "/",
      error?.message || "Page error",
    );
  }, [error]);

  const retry = unstable_retry || reset;

  return (
    <div className="mx-auto flex min-h-[60vh] w-full max-w-xl flex-col items-center justify-center gap-4 p-6 text-center">
      <div className="text-5xl" aria-hidden>⚠️</div>
      <h1 className="text-2xl font-black text-slate-900 dark:text-white">
        എന്തോ പ്രശ്നം സംഭവിച്ചു
      </h1>
      <p className="text-sm leading-6 text-slate-500 dark:text-slate-400">
        ഈ page തുറക്കുമ്പോൾ ഒരു error വന്നു. നിങ്ങളുടെ data-ക്ക് ഒന്നും
        സംഭവിച്ചിട്ടില്ല. Error admin-ന്റെ Website Analyzer-ൽ record
        ചെയ്തിട്ടുണ്ട് — കാരണം അവിടെ കാണാം.
      </p>
      <div className="flex flex-wrap justify-center gap-3">
        {retry && (
          <button
            onClick={() => retry()}
            className="rounded-xl bg-indigo-600 px-5 py-3 text-sm font-black text-white hover:bg-indigo-500"
          >
            വീണ്ടും try ചെയ്യൂ
          </button>
        )}
        <a
          href="/dashboard"
          className="rounded-xl border border-slate-300 px-5 py-3 text-sm font-black text-slate-700 hover:bg-slate-50 dark:border-white/20 dark:text-slate-200"
        >
          Dashboard-ലേക്ക് പോകൂ
        </a>
      </div>
    </div>
  );
}
