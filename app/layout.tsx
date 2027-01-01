import type { Metadata, Viewport } from "next";
import { Inter, Noto_Sans_Malayalam } from "next/font/google";
import "./globals.css";
import "./animation-upgrade.css";
import SessionActivity from "./session-activity";
import RevealManager from "./components/RevealManager";
import ThemeManager from "./components/ThemeManager";
import MascotBuddy from "./components/mascot/MascotBuddy";
import VisitorTracker from "./components/VisitorTracker";
import AnalyzerTracker from "./components/AnalyzerTracker";
import { AppPopupProvider } from "@/lib/components/AppPopup";
import { APPEARANCE_PREPAINT_SCRIPT } from "@/lib/appearance-themes";

export const viewport: Viewport = {
  width: "device-width",
  initialScale: 1,
  viewportFit: "cover",
};

// Trust Blue pilot: Malayalam-first font stack, self-hosted by next/font.
const notoSansMalayalam = Noto_Sans_Malayalam({
  subsets: ["malayalam", "latin"],
  weight: ["400", "600", "800"],
  display: "swap",
  variable: "--font-malayalam",
});

const inter = Inter({
  subsets: ["latin"],
  display: "swap",
  variable: "--font-inter",
});

export const metadata: Metadata = {
  title: "Akshaya Pookiparamb",
  description:
    "സർക്കാർ സേവനങ്ങൾ എളുപ്പത്തിൽ, വേഗത്തിൽ — സേവനം തിരഞ്ഞെടുത്ത് അപേക്ഷിക്കാം, അപേക്ഷാ സ്റ്റാറ്റസ് അറിയാം, രേഖകൾ WhatsApp വഴി അയയ്ക്കാം.",
  icons: {
    icon: "/akshaya-pookiparamb-logo-violet.svg",
    shortcut: "/akshaya-pookiparamb-logo-violet.svg",
    apple: "/akshaya-pookiparamb-logo-violet.svg",
  },
};

export default function RootLayout({
  children,
}: {
  children: React.ReactNode;
}) {
  return (
    <html
      lang="ml"
      suppressHydrationWarning
      className={`${notoSansMalayalam.variable} ${inter.variable} bg-[#f7faff]`}
    >
      <head>
        {/* Apply the saved dark/light choice before first paint (no flash,
            choice persists across reloads). */}
        <script
          dangerouslySetInnerHTML={{
            __html:
              "try{if(localStorage.getItem('theme')==='dark'){document.documentElement.classList.add('dark')}}catch(e){}"+
              APPEARANCE_PREPAINT_SCRIPT +
              /* Reveal arming: customer/home surface ignores the old
                 per-visitor Animation OFF (button removed 2027-01-01,
                 nobody stuck OFF); staff surface still honours it.
                 Reduced-motion always wins. */
              "try{var staffOff=document.documentElement.dataset.surface==='staff'&&localStorage.getItem('akshaya-animation')==='off';if(!staffOff&&!window.matchMedia('(prefers-reduced-motion: reduce)').matches){document.documentElement.classList.add('reveal-armed');window.__revealFailsafe=setTimeout(function(){document.querySelectorAll('[data-reveal]').forEach(function(n){n.classList.add('reveal-in')})},3000)}}catch(e){}",
          }}
        />
      </head>
      <body suppressHydrationWarning className="min-h-screen bg-slate-50 dark:bg-slate-950 text-slate-900 dark:text-slate-100 transition-colors duration-300">
        <SessionActivity />
        <VisitorTracker />
        <AnalyzerTracker />
        <ThemeManager />
        {children}
        <AppPopupProvider />
        <RevealManager />
        <MascotBuddy />
      </body>
    </html>
  );
}
