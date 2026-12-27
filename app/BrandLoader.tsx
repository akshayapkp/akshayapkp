"use client";

import { useEffect, useLayoutEffect, useState } from "react";

const useIsoLayoutEffect =
  typeof window !== "undefined" ? useLayoutEffect : useEffect;

const SESSION_KEY = "akshaya-brand-loader-shown";

/**
 * Branded smooth loader for the homepage first load.
 *
 * Safety by design:
 * - `pointer-events: none` always, so content underneath is clickable even
 *   while the intro is on screen.
 * - Pure-CSS failsafe: the overlay fades itself out and becomes
 *   `visibility: hidden` within ~1.7s even if JS never runs. The design
 *   stays fully visible ~1.3s (Irfan asked for time to see it), then fades.
 * - Shows once per browser session (sessionStorage); repeat navigation
 *   hides it before paint.
 * - `prefers-reduced-motion`: shortened to a brief fade.
 */
export default function BrandLoader() {
  const [gone, setGone] = useState(false);

  useIsoLayoutEffect(() => {
    let seen = false;
    try {
      seen = sessionStorage.getItem(SESSION_KEY) === "1";
      sessionStorage.setItem(SESSION_KEY, "1");
    } catch {
      /* storage unavailable: still show once, CSS failsafe removes it */
    }
    const reduced = window.matchMedia(
      "(prefers-reduced-motion: reduce)",
    ).matches;
    if (seen || reduced) {
      setGone(true);
      return;
    }
    const timer = window.setTimeout(() => setGone(true), 1800);
    return () => window.clearTimeout(timer);
  }, []);

  if (gone) return null;

  return (
    <div className="akshaya-brand-loader" aria-hidden="true">
      <style>{`
        .akshaya-brand-loader{
          position:fixed;inset:0;z-index:90;pointer-events:none;
          display:flex;flex-direction:column;align-items:center;justify-content:center;gap:14px;
          background:radial-gradient(120% 120% at 50% 0%,#16407e 0%,#0b2547 55%,#071a33 100%);
          animation:akshaya-loader-out .4s ease 1.3s forwards;
        }
        .akshaya-brand-loader__logo{
          width:92px;height:92px;border-radius:50%;object-fit:cover;
          box-shadow:0 0 0 3px rgba(245,197,66,.85),0 18px 44px rgba(0,0,0,.45),0 0 54px rgba(124,58,237,.55);
          animation:akshaya-loader-pop .6s cubic-bezier(.2,1.4,.36,1) both;
        }
        .akshaya-brand-loader__name{
          color:#fff;font-weight:800;letter-spacing:.22em;font-size:15px;text-align:center;
          animation:akshaya-loader-rise .5s ease .18s both;
        }
        .akshaya-brand-loader__name span{color:#f5c542}
        .akshaya-brand-loader__ml{
          color:#bcd4f5;font-size:13px;font-weight:600;text-align:center;margin-top:-8px;
          animation:akshaya-loader-rise .5s ease .3s both;
        }
        .akshaya-brand-loader__bar{
          width:150px;height:3px;border-radius:999px;background:rgba(255,255,255,.18);overflow:hidden;
        }
        .akshaya-brand-loader__bar i{
          display:block;height:100%;width:100%;border-radius:999px;
          background:linear-gradient(90deg,#7c3aed,#f5c542);
          transform-origin:left;animation:akshaya-loader-bar 1.15s ease .1s both;
        }
        @keyframes akshaya-loader-pop{from{opacity:0;transform:scale(.72) translateY(10px)}to{opacity:1;transform:scale(1) translateY(0)}}
        @keyframes akshaya-loader-rise{from{opacity:0;transform:translateY(8px)}to{opacity:1;transform:translateY(0)}}
        @keyframes akshaya-loader-bar{from{transform:scaleX(0)}to{transform:scaleX(1)}}
        @keyframes akshaya-loader-out{to{opacity:0;visibility:hidden}}
        @media (prefers-reduced-motion: reduce){
          .akshaya-brand-loader{animation-duration:.15s;animation-delay:.1s}
          .akshaya-brand-loader__logo,.akshaya-brand-loader__name,
          .akshaya-brand-loader__ml,.akshaya-brand-loader__bar i{animation:none}
        }
      `}</style>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        className="akshaya-brand-loader__logo"
        src="/akshaya-pookiparamb-logo-violet.svg"
        alt=""
        width={92}
        height={92}
      />
      <div className="akshaya-brand-loader__name">
        AKSHAYA <span>POOKIPARAMB</span>
      </div>
      <div className="akshaya-brand-loader__ml">അക്ഷയ പൂക്കിപ്പറമ്പ്</div>
      <div className="akshaya-brand-loader__bar">
        <i />
      </div>
    </div>
  );
}
