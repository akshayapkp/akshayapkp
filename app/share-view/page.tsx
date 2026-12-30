import type { Metadata } from "next";
import ShareViewClient from "./ShareViewClient";

/* Public one-time customer view page — never indexed, never gated. */
export const metadata: Metadata = {
  title: "AKSHAYA POOKIPARAMB — വിവരങ്ങൾ പരിശോധിക്കൂ",
  description: "നിങ്ങളുടെ അപേക്ഷയുടെ വിവരങ്ങൾ കാണാൻ മാത്രം പരിശോധിക്കാം.",
  robots: { index: false, follow: false, nocache: true },
};

export default function Page() {
  return <ShareViewClient />;
}
