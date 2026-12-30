"use client";

/* Mascot character rigs — original SVG, ported faithfully from the
 * approved demo (~/workspace/akshaya/mascot-buddy-demo). One shared
 * rig (legs/arms/head/face states) so every character walks, waves,
 * dances, laughs, cries and sleeps the same way; CSS in
 * mascot.module.css drives the parts from data-state / data-face on
 * the wrapper. Akshaya Chechi (blue saree, gold border, jasmine) is
 * the main character; Udai is an original drawing in the spirit of
 * UIDAI's mascot (fingerprint badge), not copied artwork. */

import React, { useId } from "react";
import type { MascotCharacterId, MascotMode } from "@/lib/mascot-buddy";
import { MASCOT_CHARACTERS } from "@/lib/mascot-buddy";

/** Face states shared by every character (CSS shows one at a time). */
function Faces() {
  return (
    <>
      <g className="mb-eyes mb-eyes-normal">
        <ellipse cx="83" cy="69" rx="7" ry="9.5" fill="#2B2118" />
        <ellipse cx="117" cy="69" rx="7" ry="9.5" fill="#2B2118" />
        <circle cx="86" cy="65" r="2.8" fill="#fff" />
        <circle cx="120" cy="65" r="2.8" fill="#fff" />
        <path d="M75 63 l-5-3 M125 63 l5-3" stroke="#2B2118" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g className="mb-eyes mb-eyes-happy" stroke="#2B2118" strokeWidth="4.2" fill="none" strokeLinecap="round">
        <path d="M74 71 q9-12 18 0" />
        <path d="M108 71 q9-12 18 0" />
      </g>
      <g className="mb-eyes mb-eyes-cry">
        <ellipse cx="83" cy="71" rx="6.6" ry="7.6" fill="#2B2118" />
        <ellipse cx="117" cy="71" rx="6.6" ry="7.6" fill="#2B2118" />
        <circle cx="85" cy="68" r="2.2" fill="#fff" />
        <circle cx="119" cy="68" r="2.2" fill="#fff" />
        <path d="M73 58 l19 6 M127 58 l-19 6" stroke="#2B2118" strokeWidth="3.4" strokeLinecap="round" />
      </g>
      <g className="mb-eyes mb-eyes-dizzy" stroke="#2B2118" strokeWidth="3.8" strokeLinecap="round">
        <path d="M76 62 l14 14 M90 62 l-14 14" />
        <path d="M110 62 l14 14 M124 62 l-14 14" />
      </g>
      <g className="mb-eyes mb-eyes-love" fill="#E11D63">
        <path d="M83 79 c-11-8-12-18-4.6-21 c3.7-1.5 7.4.9 4.6 4.6 c-2.8-3.7.9-6.1 4.6-4.6 c7.4 3 6.4 13-4.6 21z" />
        <path d="M117 79 c-11-8-12-18-4.6-21 c3.7-1.5 7.4.9 4.6 4.6 c-2.8-3.7.9-6.1 4.6-4.6 c7.4 3 6.4 13-4.6 21z" />
      </g>
      <g className="mb-eyes mb-eyes-sleep" stroke="#2B2118" strokeWidth="3.8" fill="none" strokeLinecap="round">
        <path d="M74 69 q9 7 18 0" />
        <path d="M108 69 q9 7 18 0" />
      </g>
      <g className="mb-scold-brows" stroke="#2B2118" strokeWidth="4" strokeLinecap="round">
        <path d="M72 56 l20 8 M128 56 l-20 8" />
      </g>
      <path d="M100 76 q4 5 0 8" stroke="#B97A4E" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path className="mb-mouth mb-mouth-smile" d="M86 92 q14 11 28 0" stroke="#9C3D2E" strokeWidth="4.2" fill="none" strokeLinecap="round" />
      <g className="mb-mouth mb-mouth-open">
        <path d="M84 90 q16 18 32 0 q-3 18-16 18 q-13 0-16-18z" fill="#7C2D12" />
        <path d="M90 102 q10 7 20 0 q-3 6-10 6 q-7 0-10-6z" fill="#F2789F" />
        <path d="M86 91 q14 7 28 0 l-2 5 q-12 5-24 0z" fill="#fff" />
      </g>
      <g className="mb-mouth mb-mouth-laugh">
        <path d="M81 88 q19 23 38 0 q-2 25-19 25 q-17 0-19-25z" fill="#7C2D12" />
        <path d="M88 104 q12 9 24 0 q-3 9-12 9 q-9 0-12-9z" fill="#F2789F" />
        <path d="M83 89 q17 9 34 0 l-2.6 7 q-14.4 6-28.8 0z" fill="#fff" />
      </g>
      <path className="mb-mouth mb-mouth-cry" d="M86 101 q7-6 14 0 q7 6 14 0" stroke="#9C3D2E" strokeWidth="4" fill="none" strokeLinecap="round" />
      <path className="mb-mouth mb-mouth-wobble" d="M86 96 q7 5 14 0 q7-5 14 0" stroke="#9C3D2E" strokeWidth="4" fill="none" strokeLinecap="round" />
      <ellipse className="mb-mouth mb-mouth-o" cx="100" cy="97" rx="7.4" ry="9.4" fill="#7C2D12" />
      <ellipse className="mb-mouth mb-mouth-small" cx="100" cy="96" rx="4.6" ry="5.6" fill="#A85B32" />
      <g className="mb-tears" fill="#38BDF8">
        <path className="mb-tear" d="M75 78 q6.4 11 0 15.6 q-6.4-4.6 0-15.6z" />
        <path className="mb-tear mb-tear2" d="M125 78 q6.4 11 0 15.6 q-6.4-4.6 0-15.6z" />
      </g>
      <g className="mb-laugh-lines" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round">
        <path d="M44 52 l-12-8 M42 76 h-15 M48 98 l-12 8" />
        <path d="M156 52 l12-8 M158 76 h15 M152 98 l12 8" />
      </g>
      <g className="mb-stars" fill="#F59E0B">
        <path className="mb-star" d="M46 20 l3.4 7.4 8 .8-6 5.4 1.8 7.9-7.2-4.2-7.2 4.2 1.8-7.9-6-5.4 8-.8z" />
        <path className="mb-star" d="M140 14 l3 6.6 7.2.7-5.4 4.9 1.6 7-6.4-3.7-6.4 3.7 1.6-7-5.4-4.9 7.2-.7z" />
        <circle cx="100" cy="6" r="4" fill="#38BDF8" />
      </g>
    </>
  );
}

function Head({ hair, extra }: { hair: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <g className="mb-part mb-head">
      <rect x="91" y="88" width="18" height="20" rx="7" fill="#C9854F" />
      <circle cx="60" cy="70" r="10" fill="#D99A63" />
      <circle cx="140" cy="70" r="10" fill="#D99A63" />
      <ellipse cx="100" cy="64" rx="41" ry="43" fill="#E8AC72" />
      <ellipse cx="100" cy="82" rx="30" ry="24" fill="#F2BE8C" />
      {hair}
      <ellipse cx="72" cy="84" rx="9" ry="6" fill="#F49A8A" opacity=".7" />
      <ellipse cx="128" cy="84" rx="9" ry="6" fill="#F49A8A" opacity=".7" />
      <path d="M74 58 q9-6 18-2 M108 56 q9-4 18 2" stroke="#2B2118" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      {extra}
      <Faces />
    </g>
  );
}

function Arms({ sleeve, cuff }: { sleeve: string; cuff?: string }) {
  return (
    <>
      <g className="mb-part mb-arm-l">
        <rect x="53" y="100" width="27" height="36" rx="13" fill={sleeve} />
        {cuff ? <path d="M54 128 h25" stroke={cuff} strokeWidth="5" /> : null}
        <rect x="60" y="130" width="15" height="40" rx="7.5" fill="#D99A63" />
        <circle cx="67" cy="178" r="10" fill="#D99A63" />
      </g>
      <g className="mb-part mb-arm-r">
        <rect x="120" y="100" width="27" height="36" rx="13" fill={sleeve} />
        {cuff ? <path d="M121 128 h25" stroke={cuff} strokeWidth="5" /> : null}
        <rect x="125" y="130" width="15" height="40" rx="7.5" fill="#D99A63" />
        <circle cx="133" cy="178" r="10" fill="#D99A63" />
      </g>
      <g className="mb-namaste-arms">
        <path d="M66 112 Q58 148 92 138" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <path d="M134 112 Q142 148 108 138" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <path d="M100 108 q-9 14-7 30 q1 7 7 7 q6 0 7-7 q2-16-7-30z" fill="#E8AC72" stroke="#C9854F" strokeWidth="2" />
        <path d="M100 112 v28" stroke="#C9854F" strokeWidth="2.2" strokeLinecap="round" />
      </g>
      <g className="mb-laugh-arm">
        <path d="M133 112 Q148 142 119 104" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <circle cx="116" cy="101" r="10" fill="#D99A63" />
      </g>
    </>
  );
}

function Legs({ pants, shoe }: { pants: string; shoe: string }) {
  return (
    <>
      <g className="mb-part mb-leg-l">
        <rect x="76" y="152" width="21" height="52" rx="9" fill={pants} />
        <rect x="81" y="198" width="12" height="16" rx="5" fill="#C9854F" />
        <path d="M74 212 q-3 12 8 12 h21 q7 0 5-8 q-2-8-13-8 h-13 q-7 0-8 4z" fill={shoe} />
      </g>
      <g className="mb-part mb-leg-r">
        <rect x="103" y="152" width="21" height="52" rx="9" fill={pants} />
        <rect x="107" y="198" width="12" height="16" rx="5" fill="#C9854F" />
        <path d="M101 212 q-3 12 8 12 h21 q7 0 5-8 q-2-8-13-8 h-13 q-7 0-8 4z" fill={shoe} />
      </g>
    </>
  );
}

/** Welcome badge (customer) / staff ID card (staff) — CSS by mode. */
function Badges() {
  return (
    <>
      <g className="mb-welcome-badge">
        <circle cx="132" cy="124" r="13" fill="#F59E0B" stroke="#fff" strokeWidth="3" />
        <text x="132" y="130" textAnchor="middle" fontSize="14">🙏</text>
      </g>
      <g className="mb-id-card">
        <path d="M87 102 L100 132 L113 102" fill="none" stroke="#1D4ED8" strokeWidth="4" strokeLinecap="round" />
        <rect x="86" y="130" width="28" height="36" rx="5" fill="#fff" stroke="#C7D2FE" strokeWidth="2" />
        <rect x="86" y="130" width="28" height="10" rx="5" fill="#1D4ED8" />
        <circle cx="100" cy="149" r="6" fill="#DBEAFE" />
        <path d="M91 161 h18 M94 165 h12" stroke="#93C5FD" strokeWidth="2.4" strokeLinecap="round" />
      </g>
    </>
  );
}

const CHECHI_OUTFITS: Record<MascotMode, { saree: string; shade: string; pallu: string; blouse: string }> = {
  customer: { saree: "#1D4ED8", shade: "#1E40AF", pallu: "#2563EB", blouse: "#9D2463" },
  login: { saree: "#1E40AF", shade: "#172F7A", pallu: "#1D4ED8", blouse: "#7C2D5E" },
  staff: { saree: "#2456C8", shade: "#1D439E", pallu: "#2F6BEB", blouse: "#6D28D9" },
};

function Chechi({ mode, goldId }: { mode: MascotMode; goldId: string }) {
  const o = CHECHI_OUTFITS[mode];
  return (
    <>
      {/* braid behind shoulder with jasmine */}
      <g fill="#241611">
        <circle cx="146" cy="76" r="10" /><circle cx="150" cy="94" r="9" />
        <circle cx="151" cy="111" r="8" /><circle cx="150" cy="127" r="7" />
      </g>
      <g fill="#FFF7E6">
        <circle cx="142" cy="70" r="3" /><circle cx="150" cy="82" r="3" /><circle cx="146" cy="100" r="2.6" />
        <circle cx="153" cy="116" r="2.4" /><circle cx="147" cy="131" r="2.2" />
      </g>
      {/* sandals peeking under the saree */}
      <g className="mb-part mb-leg-l">
        <rect x="82" y="200" width="13" height="20" rx="6" fill="#C9854F" />
        <path d="M76 218 q-3 10 7 10 h20 q7 0 5-7 q-2-7-12-7 h-13 q-6 0-7 4z" fill="#92400E" />
        <path d="M82 216 q7-6 14 0" stroke="#F59E0B" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      </g>
      <g className="mb-part mb-leg-r">
        <rect x="105" y="200" width="13" height="20" rx="6" fill="#C9854F" />
        <path d="M99 218 q-3 10 7 10 h20 q7 0 5-7 q-2-7-12-7 h-13 q-6 0-7 4z" fill="#92400E" />
        <path d="M105 216 q7-6 14 0" stroke="#F59E0B" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      </g>
      {/* saree skirt, pleats, gold border */}
      <g className="mb-part mb-skirt">
        <path d="M71 144 L129 144 L144 214 Q100 226 56 214 Z" fill={o.saree} />
        <path d="M71 144 L84 144 L78 218 Q66 216 56 214 Z" fill={o.shade} opacity=".55" />
        <g stroke="#172F7A" strokeWidth="2.6" opacity=".5" strokeLinecap="round">
          <path d="M86 150 L80 210" /><path d="M100 150 L100 213" /><path d="M114 150 L120 210" />
        </g>
        <path d="M58 200 Q100 211 142 200 L144 214 Q100 226 56 214 Z" fill={`url(#${goldId})`} />
        <path d="M59 197 Q100 208 141 197" stroke="#FDE68A" strokeWidth="2.6" fill="none" />
        <rect x="69" y="140" width="62" height="9" rx="4.5" fill={`url(#${goldId})`} />
      </g>
      {/* blouse + pallu sash */}
      <path d="M67 106 Q100 94 133 106 L129 146 L71 146 Z" fill={o.blouse} />
      <path d="M64 100 L86 94 L136 142 L118 149 L62 114 Z" fill={o.pallu} />
      <path d="M64 100 L86 94 L136 142" fill="none" stroke={`url(#${goldId})`} strokeWidth="5" strokeLinejoin="round" />
      <path d="M62 114 L118 149" fill="none" stroke="#F59E0B" strokeWidth="3" />
      <path d="M60 98 Q50 128 58 156 L74 152 Q66 124 72 100 Z" fill={o.shade} opacity=".9" />
      <path d="M58 156 L74 152" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />
      <path d="M84 100 Q100 116 116 100" fill="none" stroke="#F59E0B" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="100" cy="112" r="4.6" fill="#F59E0B" stroke="#B45309" strokeWidth="1.6" />
      {/* arms with blouse sleeves + gold bangles */}
      <g className="mb-part mb-arm-l">
        <rect x="53" y="100" width="27" height="36" rx="13" fill={o.blouse} />
        <path d="M54 128 h25" stroke="#F59E0B" strokeWidth="4" />
        <rect x="60" y="130" width="15" height="40" rx="7.5" fill="#D99A63" />
        <g stroke="#F59E0B" strokeWidth="3.4" strokeLinecap="round">
          <path d="M59 156 h17" /><path d="M59 162 h17" /><path d="M59 168 h17" />
        </g>
        <circle cx="67" cy="178" r="10" fill="#D99A63" />
      </g>
      <g className="mb-part mb-arm-r">
        <rect x="120" y="100" width="27" height="36" rx="13" fill={o.blouse} />
        <path d="M121 128 h25" stroke="#F59E0B" strokeWidth="4" />
        <rect x="125" y="130" width="15" height="40" rx="7.5" fill="#D99A63" />
        <g stroke="#F59E0B" strokeWidth="3.4" strokeLinecap="round">
          <path d="M124 156 h17" /><path d="M124 162 h17" /><path d="M124 168 h17" />
        </g>
        <circle cx="133" cy="178" r="10" fill="#D99A63" />
      </g>
      <g className="mb-namaste-arms">
        <path d="M66 112 Q58 148 92 138" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <path d="M134 112 Q142 148 108 138" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <g stroke="#F59E0B" strokeWidth="3.4" strokeLinecap="round">
          <path d="M76 146 l8-6" /><path d="M124 146 l-8-6" />
        </g>
        <path d="M100 108 q-9 14-7 30 q1 7 7 7 q6 0 7-7 q2-16-7-30z" fill="#E8AC72" stroke="#C9854F" strokeWidth="2" />
        <path d="M100 112 v28" stroke="#C9854F" strokeWidth="2.2" strokeLinecap="round" />
      </g>
      <g className="mb-laugh-arm">
        <path d="M133 112 Q148 142 119 104" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <path d="M136 132 l10 4" stroke="#F59E0B" strokeWidth="3.6" strokeLinecap="round" />
        <circle cx="116" cy="101" r="10" fill="#D99A63" />
      </g>
      <Badges />
      {/* head: bun + jasmine, jhumkas, bindi */}
      <g className="mb-part mb-head">
        <rect x="91" y="88" width="18" height="20" rx="7" fill="#C9854F" />
        <circle cx="136" cy="28" r="17" fill="#241611" />
        <g fill="#FFF7E6">
          <circle cx="123" cy="20" r="3.6" /><circle cx="133" cy="13" r="3.6" /><circle cx="144" cy="16" r="3.6" />
          <circle cx="150" cy="26" r="3.4" /><circle cx="148" cy="37" r="3.2" />
        </g>
        <circle cx="136" cy="28" r="4" fill="#F59E0B" />
        <circle cx="60" cy="70" r="10" fill="#D99A63" />
        <circle cx="140" cy="70" r="10" fill="#D99A63" />
        <g fill="#F59E0B" stroke="#B45309" strokeWidth="1.4">
          <circle cx="58" cy="82" r="4" /><path d="M51 92 q7-8 14 0 q-2 8-7 8 q-5 0-7-8z" />
          <circle cx="142" cy="82" r="4" /><path d="M135 92 q7-8 14 0 q-2 8-7 8 q-5 0-7-8z" />
        </g>
        <ellipse cx="100" cy="64" rx="41" ry="43" fill="#E8AC72" />
        <ellipse cx="100" cy="82" rx="30" ry="24" fill="#F2BE8C" />
        <path d="M59 64 a41 43 0 0 1 82 0 l0-8 q-41-26-82 0z" fill="#241611" />
        <path d="M59 56 q-3 30 4 48 l9-3 q-6-24-4-45z" fill="#241611" />
        <path d="M141 56 q3 30-4 48 l-9-3 q6-24 4-45z" fill="#241611" />
        <path d="M100 22 q2 12 0 22" stroke="#4A3421" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <circle cx="100" cy="56" r="3.8" fill="#C81E3A" />
        <ellipse cx="72" cy="84" rx="9" ry="6" fill="#F49A8A" opacity=".7" />
        <ellipse cx="128" cy="84" rx="9" ry="6" fill="#F49A8A" opacity=".7" />
        <path d="M74 58 q9-6 18-2 M108 56 q9-4 18 2" stroke="#2B2118" strokeWidth="3.4" fill="none" strokeLinecap="round" />
        <Faces />
      </g>
    </>
  );
}

function Akku() {
  return (
    <>
      <Legs pants="#334155" shoe="#fff" />
      <path d="M64 104 Q100 92 136 104 L132 158 L68 158 Z" fill="#7C3AED" />
      <path d="M64 104 Q100 92 136 104 L134 122 Q100 110 66 122 Z" fill="#8B5CF6" />
      <circle cx="100" cy="140" r="16" fill="#fff" opacity=".92" />
      <text x="100" y="149" textAnchor="middle" fontSize="20" fontWeight="800" fill="#7C3AED">അ</text>
      <Arms sleeve="#7C3AED" />
      <Badges />
      <Head
        hair={
          <>
            <path d="M59 64 a41 43 0 0 1 82 0 l0-6 q-41-24-82 0z" fill="#2B2118" />
            <path d="M54 50 a48 48 0 0 1 92 0 z" fill="#0F766E" />
            <path d="M48 50 q52-12 104 0 q6 2 3 9 q-55 10-110 0 q-3-7 3-9z" fill="#0B5A53" />
            <circle cx="100" cy="12" r="6" fill="#F59E0B" />
            <text x="100" y="42" textAnchor="middle" fontSize="15" fontWeight="800" fill="#fff">അക്കു</text>
          </>
        }
      />
    </>
  );
}

function Udai() {
  return (
    <>
      <Legs pants="#1E3A8A" shoe="#F97316" />
      <path d="M64 104 Q100 92 136 104 L132 158 L68 158 Z" fill="#F8FAFC" />
      <path d="M64 104 Q82 97 96 95 L84 158 L68 158 Z" fill="#F97316" />
      <path d="M136 104 Q118 97 104 95 L116 158 L132 158 Z" fill="#15803D" />
      <circle cx="100" cy="128" r="19" fill="#EFF6FF" stroke="#1D4ED8" strokeWidth="3" />
      <g fill="none" stroke="#1D4ED8" strokeWidth="2.6" strokeLinecap="round">
        <path d="M91 128 a9 10 0 0 1 18 0 v7" />
        <path d="M94.5 128 a5.5 6.5 0 0 1 11 0 v9" />
        <path d="M98 128 a2.4 3 0 0 1 4.8 0 v10" />
      </g>
      <path d="M84 152 h32" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />
      <Arms sleeve="#1D4ED8" cuff="#F97316" />
      <Badges />
      <Head
        hair={
          <>
            <path d="M59 62 a41 43 0 0 1 82 0 l0-10 q-41-22-82 0z" fill="#241611" />
            <path d="M84 26 q8-12 20-10 q-5 5-3 9 q8-7 15-3 q-9 4-11 11 q-11-6-21-7z" fill="#241611" />
            <circle cx="138" cy="34" r="11" fill="#FDE68A" />
            <g stroke="#F59E0B" strokeWidth="3" strokeLinecap="round">
              <path d="M138 16 v-6 M124 22 l-5-5 M152 22 l5-5" />
            </g>
          </>
        }
      />
    </>
  );
}

function Police() {
  return (
    <>
      <Legs pants="#8A7A52" shoe="#3F2D16" />
      <path d="M64 104 Q100 92 136 104 L132 158 L68 158 Z" fill="#B8A26E" />
      <path d="M100 96 v62" stroke="#8A7A52" strokeWidth="3.4" />
      <rect x="66" y="146" width="68" height="13" fill="#5B4632" />
      <rect x="91" y="148" width="18" height="9" rx="2" fill="#F59E0B" />
      <g fill="#FDE68A">
        <circle cx="82" cy="118" r="3.4" /><circle cx="82" cy="130" r="3.4" />
        <circle cx="118" cy="118" r="3.4" /><circle cx="118" cy="130" r="3.4" />
      </g>
      <path d="M60 102 l16-6 4 10-16 6z M140 102 l-16-6-4 10 16 6z" fill="#8A7A52" />
      <text x="100" y="140" textAnchor="middle" fontSize="11" fontWeight="800" fill="#5B4632">POLICE</text>
      <Arms sleeve="#B8A26E" cuff="#8A7A52" />
      <Badges />
      <Head
        hair={
          <>
            <path d="M59 62 a41 43 0 0 1 82 0 l0-8 q-41-22-82 0z" fill="#241611" />
            <path d="M56 48 a46 42 0 0 1 88 0 z" fill="#8A7A52" />
            <path d="M50 48 q50-11 100 0 q6 2 3 9 q-53 9-106 0 q-3-7 3-9z" fill="#5B4632" />
            <circle cx="100" cy="34" r="8" fill="#F59E0B" stroke="#92400E" strokeWidth="2" />
            <text x="100" y="39" textAnchor="middle" fontSize="11" fontWeight="900" fill="#5B4632">★</text>
          </>
        }
        extra={<path d="M84 90 q8-5 16 0 q8-5 16 0 q-2 7-16 7 q-14 0-16-7z" fill="#241611" />}
      />
    </>
  );
}

function Doctor() {
  return (
    <>
      <Legs pants="#334155" shoe="#0F766E" />
      <path d="M64 104 Q100 92 136 104 L132 158 L68 158 Z" fill="#0F766E" />
      <path d="M64 104 L88 96 L92 158 L68 158 Z" fill="#FFFFFF" />
      <path d="M136 104 L112 96 L108 158 L132 158 Z" fill="#FFFFFF" />
      <path d="M88 96 L100 122 L112 96" fill="none" stroke="#CBD5E1" strokeWidth="3.4" />
      <rect x="72" y="132" width="16" height="14" rx="3" fill="#EFF6FF" stroke="#CBD5E1" strokeWidth="2" />
      <path d="M112 132 h14 v14 h-14z" fill="#EFF6FF" stroke="#CBD5E1" strokeWidth="2" />
      <path d="M84 100 Q82 128 100 132 Q118 128 116 100" fill="none" stroke="#1F2937" strokeWidth="4.4" strokeLinecap="round" />
      <circle cx="84" cy="100" r="4.6" fill="#64748B" />
      <circle cx="116" cy="100" r="4.6" fill="#64748B" />
      <path d="M100 132 v10" stroke="#1F2937" strokeWidth="4" />
      <circle cx="100" cy="148" r="7.4" fill="#E2E8F0" stroke="#64748B" strokeWidth="2.6" />
      <path d="M100 143 v10 M95 148 h10" stroke="#DC2626" strokeWidth="3" strokeLinecap="round" />
      <Arms sleeve="#FFFFFF" cuff="#CBD5E1" />
      <Badges />
      <Head
        hair={
          <>
            <circle cx="136" cy="28" r="15" fill="#241611" />
            <path d="M59 62 a41 43 0 0 1 82 0 l0-8 q-41-24-82 0z" fill="#241611" />
            <path d="M59 56 q-3 28 4 44 l9-3 q-6-22-4-41z M141 56 q3 28-4 44 l-9-3 q6-22 4-41z" fill="#241611" />
          </>
        }
        extra={
          <g fill="none" stroke="#334155" strokeWidth="3">
            <circle cx="83" cy="69" r="13" />
            <circle cx="117" cy="69" r="13" />
            <path d="M96 69 h8" />
          </g>
        }
      />
    </>
  );
}

export default function MascotCharacter({
  character,
  mode,
}: {
  character: MascotCharacterId;
  mode: MascotMode;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const goldId = `mb-gold-${uid}`;
  return (
    <svg viewBox="0 0 200 240" role="img" aria-label={`${MASCOT_CHARACTERS[character].name} mascot`}>
      <defs>
        <linearGradient id={goldId} x1="0" y1="0" x2="1" y2="0">
          <stop offset="0" stopColor="#B45309" />
          <stop offset=".5" stopColor="#F59E0B" />
          <stop offset="1" stopColor="#B45309" />
        </linearGradient>
      </defs>
      <g className="mb-part mb-whole">
        {character === "chechi" ? <Chechi mode={mode} goldId={goldId} /> : null}
        {character === "akku" ? <Akku /> : null}
        {character === "udai" ? <Udai /> : null}
        {character === "police" ? <Police /> : null}
        {character === "doctor" ? <Doctor /> : null}
      </g>
    </svg>
  );
}

/** Small static portrait for the game holes + Settings character cards. */
export function MascotMini({
  character,
  golden = false,
}: {
  character: MascotCharacterId;
  golden?: boolean;
}) {
  const head = (
    <>
      <ellipse cx="50" cy="34" rx="23" ry="24" fill="#E8AC72" />
      <path d="M36 38 q4.6-5.6 9.2 0 M54.8 38 q4.6-5.6 9.2 0" stroke="#2B2118" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M42 46 q8 7 16 0" stroke="#7C3F21" strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="34" cy="44" r="4.6" fill="#FDA4AF" opacity=".85" />
      <circle cx="66" cy="44" r="4.6" fill="#FDA4AF" opacity=".85" />
    </>
  );
  const bodies: Record<MascotCharacterId, React.ReactNode> = {
    chechi: (
      <>
        <circle cx="72" cy="16" r="10" fill="#241611" />
        <g fill="#FFF7E6">
          <circle cx="64" cy="10" r="2.4" /><circle cx="72" cy="7" r="2.4" /><circle cx="80" cy="11" r="2.4" />
        </g>
        <path d="M34 66 L66 66 L76 112 Q50 118 24 112 Z" fill={golden ? "#D97706" : "#1D4ED8"} />
        <path d="M26 102 Q50 108 74 102 L76 112 Q50 118 24 112 Z" fill={golden ? "#92400E" : "#F59E0B"} />
        <path d="M36 52 Q50 46 64 52 L66 68 L34 68 Z" fill={golden ? "#92400E" : "#9D2463"} />
        <path d="M34 50 L44 46 L68 66 L58 69 L33 57 Z" fill={golden ? "#F59E0B" : "#2563EB"} />
        <path d="M34 50 L44 46 L68 66" fill="none" stroke="#F59E0B" strokeWidth="3" />
        <ellipse cx="50" cy="34" rx="23" ry="24" fill="#E8AC72" />
        <path d="M27 34 a23 24 0 0 1 46 0 l0-5 q-23-15-46 0z" fill="#241611" />
        <circle cx="50" cy="30" r="2.4" fill="#C81E3A" />
        <path d="M36 38 q4.6-5.6 9.2 0" stroke="#2B2118" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M54.8 38 q4.6-5.6 9.2 0" stroke="#2B2118" strokeWidth="3" fill="none" strokeLinecap="round" />
        <path d="M42 46 q8 7 16 0" stroke="#9C3D2E" strokeWidth="3" fill="none" strokeLinecap="round" />
        <circle cx="34" cy="44" r="4.6" fill="#FDA4AF" opacity=".85" />
        <circle cx="66" cy="44" r="4.6" fill="#FDA4AF" opacity=".85" />
        <circle cx="26" cy="42" r="3" fill="#F59E0B" />
        <circle cx="74" cy="42" r="3" fill="#F59E0B" />
      </>
    ),
    akku: (
      <>
        {head}
        <path d="M27 34 a23 24 0 0 1 46 0 l0-4 q-23-14-46 0z" fill="#2B2118" />
        <path d="M24 30 a27 25 0 0 1 52 0 z" fill="#0F766E" />
        <ellipse cx="50" cy="31" rx="29" ry="6" fill="#0B5A53" />
        <rect x="30" y="62" width="40" height="42" rx="12" fill={golden ? "#F59E0B" : "#7C3AED"} />
        <circle cx="50" cy="82" r="10" fill="#fff" />
        <text x="50" y="88" textAnchor="middle" fontSize="13" fontWeight="800" fill="#7C3AED">അ</text>
      </>
    ),
    udai: (
      <>
        {head}
        <path d="M27 32 a23 24 0 0 1 46 0 l0-6 q-23-13-46 0z" fill="#241611" />
        <circle cx="74" cy="16" r="8" fill="#FDE68A" />
        <path d="M28 62 L72 62 L76 108 L24 108 Z" fill="#F8FAFC" />
        <path d="M28 62 L42 62 L38 108 L24 108 Z" fill="#F97316" />
        <path d="M72 62 L58 62 L62 108 L76 108 Z" fill="#15803D" />
        <circle cx="50" cy="82" r="13" fill="#EFF6FF" stroke="#1D4ED8" strokeWidth="2.6" />
        <g fill="none" stroke="#1D4ED8" strokeWidth="2.2" strokeLinecap="round">
          <path d="M44 82 a6 7 0 0 1 12 0 v5" />
          <path d="M47 82 a3 4 0 0 1 6 0 v6" />
        </g>
      </>
    ),
    police: (
      <>
        {head}
        <path d="M25 30 a26 24 0 0 1 50 0 z" fill="#8A7A52" />
        <ellipse cx="50" cy="31" rx="29" ry="6" fill="#5B4632" />
        <circle cx="50" cy="22" r="5.4" fill="#F59E0B" />
        <path d="M28 62 L72 62 L76 108 L24 108 Z" fill={golden ? "#D97706" : "#B8A26E"} />
        <rect x="26" y="94" width="48" height="9" fill="#5B4632" />
        <rect x="44" y="95" width="12" height="7" fill="#F59E0B" />
        <text x="50" y="84" textAnchor="middle" fontSize="10" fontWeight="800" fill="#5B4632">POLICE</text>
      </>
    ),
    doctor: (
      <>
        {head}
        <circle cx="71" cy="15" r="9" fill="#241611" />
        <path d="M27 32 a23 24 0 0 1 46 0 l0-5 q-23-14-46 0z" fill="#241611" />
        <g fill="none" stroke="#334155" strokeWidth="2.4">
          <circle cx="40" cy="37" r="8" />
          <circle cx="60" cy="37" r="8" />
          <path d="M48 37 h4" />
        </g>
        <path d="M28 62 L72 62 L76 108 L24 108 Z" fill="#FFFFFF" />
        <path d="M42 62 L50 78 L58 62 L54 108 L46 108 Z" fill="#0F766E" />
        <path d="M40 64 Q40 84 50 86 Q60 84 60 64" fill="none" stroke="#1F2937" strokeWidth="3.4" />
        <circle cx="50" cy="94" r="6" fill="#E2E8F0" stroke="#64748B" strokeWidth="2.2" />
        <path d="M50 90 v8 M46 94 h8" stroke="#DC2626" strokeWidth="2.6" strokeLinecap="round" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 100 116" aria-hidden="true">
      {bodies[character]}
    </svg>
  );
}
