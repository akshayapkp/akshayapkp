"use client";

/* Mascot character rigs — original SVG drawings (2026-12-30 3D-feel
 * polish: soft gradients, shading, glossy eyes, fabric shine; NOT
 * copied/traced official Akshaya Chechi or UIDAI artwork). One shared
 * rig (legs/arms/head/face states) so every character walks, waves,
 * dances, laughs, cries and sleeps the same way; CSS in
 * mascot.module.css drives the parts from data-state / data-face on
 * the wrapper. Akshaya Chechi (blue saree, gold border, jasmine) is
 * the main character; Udai is an original drawing in the spirit of
 * UIDAI's mascot (fingerprint badge), not copied artwork. */

import React, { useId } from "react";
import dynamic from "next/dynamic";
import {
  is3DCharacter,
  type MascotCharacterId,
  type MascotFace,
  type MascotMode,
  type MascotState,
} from "@/lib/mascot-buddy";
import type { MascotOrbitRef } from "./Mascot3DAvatar";

/* three.js loads ONLY when a 3D character is selected. */
const Mascot3DAvatar = dynamic(() => import("./Mascot3DAvatar"), { ssr: false });


/** 3D-feel gradient palette (ids namespaced per instance). */
type Grad = Record<string, string>;
function grads(uid: string): Grad {
  const u = (n: string) => `url(#${uid}-${n})`;
  return {
    skin: u("skin"), skinDark: u("skinDark"), hair: u("hair"), eye: u("eye"),
    saree: u("saree"), sareeLight: u("sareeLight"), blouse: u("blouse"), gold: u("gold"),
    teal: u("teal"), violet: u("violet"), orange: u("orange"), green: u("green"),
    khaki: u("khaki"), coat: u("coat"), pants: u("pants"), bluePants: u("bluePants"),
    white: u("white"), shoeBrown: u("shoeBrown"),
  };
}
function GradientDefs({ uid }: { uid: string }) {
  const lin = (id: string, stops: Array<[string, string]>, x2 = "1", y2 = "1") => (
    <linearGradient id={`${uid}-${id}`} x1="0" y1="0" x2={x2} y2={y2}>
      {stops.map(([o, c]) => <stop key={o} offset={o} stopColor={c} />)}
    </linearGradient>
  );
  return (
    <defs>
      <radialGradient id={`${uid}-skin`} cx="0.38" cy="0.3" r="0.95">
        <stop offset="0" stopColor="#F8D2A8" /><stop offset="0.55" stopColor="#E8AC72" /><stop offset="1" stopColor="#C9854F" />
      </radialGradient>
      <radialGradient id={`${uid}-eye`} cx="0.4" cy="0.35" r="0.9">
        <stop offset="0" stopColor="#7A4E2A" /><stop offset="0.6" stopColor="#2B2118" /><stop offset="1" stopColor="#120B07" />
      </radialGradient>
      {lin("skinDark", [["0", "#E4A66E"], ["1", "#B97A4E"]])}
      {lin("hair", [["0", "#5A4030"], ["0.45", "#241611"], ["1", "#0F0906"]])}
      {lin("saree", [["0", "#60A5FA"], ["0.4", "#1D4ED8"], ["1", "#132A6E"]])}
      {lin("sareeLight", [["0", "#93C5FD"], ["0.5", "#2563EB"], ["1", "#1E3A8A"]])}
      {lin("blouse", [["0", "#D63384"], ["0.55", "#9D2463"], ["1", "#5E123C"]])}
      {lin("gold", [["0", "#FDE68A"], ["0.35", "#F59E0B"], ["0.65", "#B45309"], ["1", "#F59E0B"]], "1", "0")}
      {lin("teal", [["0", "#2DD4BF"], ["0.55", "#0F766E"], ["1", "#053F3A"]])}
      {lin("violet", [["0", "#C4B5FD"], ["0.5", "#7C3AED"], ["1", "#3B1478"]])}
      {lin("orange", [["0", "#FDBA74"], ["0.55", "#F97316"], ["1", "#9A3412"]])}
      {lin("green", [["0", "#4ADE80"], ["0.55", "#15803D"], ["1", "#0B3D1E"]])}
      {lin("khaki", [["0", "#E7D9AC"], ["0.55", "#B8A26E"], ["1", "#6E5F3E"]])}
      {lin("coat", [["0", "#FFFFFF"], ["0.6", "#F1F5F9"], ["1", "#B6C2D2"]])}
      {lin("pants", [["0", "#64748B"], ["0.55", "#334155"], ["1", "#141E2E"]])}
      {lin("bluePants", [["0", "#3B82F6"], ["0.55", "#1E3A8A"], ["1", "#101F4D"]])}
      {lin("white", [["0", "#FFFFFF"], ["1", "#DCE6F2"]])}
      {lin("shoeBrown", [["0", "#B45309"], ["1", "#5F2A06"]])}
    </defs>
  );
}

/** Face states shared by every character (CSS shows one at a time). */
function Faces({ g }: { g: Grad }) {
  return (
    <>
      <g className="mb-eyes mb-eyes-normal">
        <ellipse cx="83" cy="69" rx="7.4" ry="10" fill={g.eye} />
        <ellipse cx="117" cy="69" rx="7.4" ry="10" fill={g.eye} />
        <circle cx="86" cy="64.5" r="3.1" fill="#fff" /><circle cx="80.5" cy="73" r="1.5" fill="#fff" opacity=".85" />
        <circle cx="120" cy="64.5" r="3.1" fill="#fff" /><circle cx="114.5" cy="73" r="1.5" fill="#fff" opacity=".85" />
        <path d="M75 63 l-5-3 M125 63 l5-3" stroke="#2B2118" strokeWidth="3" strokeLinecap="round" />
      </g>
      <g className="mb-eyes mb-eyes-happy" stroke="#2B2118" strokeWidth="4.2" fill="none" strokeLinecap="round">
        <path d="M74 71 q9-12 18 0" />
        <path d="M108 71 q9-12 18 0" />
      </g>
      <g className="mb-eyes mb-eyes-cry">
        <ellipse cx="83" cy="71" rx="6.6" ry="7.6" fill="#2B2118" />
        <ellipse cx="117" cy="71" rx="6.6" ry="7.6" fill={g.eye} />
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

function Head({ g, hair, extra }: { g: Grad; hair: React.ReactNode; extra?: React.ReactNode }) {
  return (
    <g className="mb-part mb-head">
      <rect x="91" y="88" width="18" height="20" rx="7" fill={g.skinDark} />
      <circle cx="60" cy="70" r="10" fill={g.skinDark} />
      <circle cx="140" cy="70" r="10" fill={g.skinDark} />
      <ellipse cx="100" cy="64" rx="41" ry="43" fill={g.skin} />
      <ellipse cx="100" cy="82" rx="30" ry="24" fill="#F6C79B" opacity=".55" />
      <ellipse cx="82" cy="42" rx="19" ry="11" fill="#fff" opacity=".26" transform="rotate(-18 82 42)" />
      <path d="M132 34 q10 30 2 62 q10-32-2-62z" fill="#B97A4E" opacity=".35" />
      {hair}
      <ellipse cx="72" cy="84" rx="9" ry="6" fill="#F49A8A" opacity=".7" />
      <ellipse cx="128" cy="84" rx="9" ry="6" fill="#F49A8A" opacity=".7" />
      <path d="M74 58 q9-6 18-2 M108 56 q9-4 18 2" stroke="#2B2118" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      {extra}
      <Faces g={g} />
    </g>
  );
}

function Arms({ g, sleeve, cuff }: { g: Grad; sleeve: string; cuff?: string }) {
  return (
    <>
      <g className="mb-part mb-arm-l">
        <rect x="53" y="100" width="27" height="36" rx="13" fill={sleeve} />
        {cuff ? <path d="M54 128 h25" stroke={cuff} strokeWidth="5" /> : null}
        <rect x="60" y="130" width="15" height="40" rx="7.5" fill={g.skinDark} />
        <circle cx="67" cy="178" r="10" fill={g.skinDark} />
      </g>
      <g className="mb-part mb-arm-r">
        <rect x="120" y="100" width="27" height="36" rx="13" fill={sleeve} />
        {cuff ? <path d="M121 128 h25" stroke={cuff} strokeWidth="5" /> : null}
        <rect x="125" y="130" width="15" height="40" rx="7.5" fill={g.skinDark} />
        <circle cx="133" cy="178" r="10" fill={g.skinDark} />
      </g>
      <g className="mb-namaste-arms">
        <path d="M66 112 Q58 148 92 138" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <path d="M134 112 Q142 148 108 138" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <path d="M100 108 q-9 14-7 30 q1 7 7 7 q6 0 7-7 q2-16-7-30z" fill={g.skin} stroke="#C9854F" strokeWidth="2" />
        <path d="M100 112 v28" stroke="#C9854F" strokeWidth="2.2" strokeLinecap="round" />
      </g>
      <g className="mb-laugh-arm">
        <path d="M133 112 Q148 142 119 104" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <circle cx="116" cy="101" r="10" fill={g.skinDark} />
      </g>
    </>
  );
}

function Legs({ g, pants, shoe }: { g: Grad; pants: string; shoe: string }) {
  return (
    <>
      <g className="mb-part mb-leg-l">
        <rect x="76" y="152" width="21" height="52" rx="9" fill={pants} />
        <rect x="81" y="198" width="12" height="16" rx="5" fill={g.skinDark} />
        <path d="M74 212 q-3 12 8 12 h21 q7 0 5-8 q-2-8-13-8 h-13 q-7 0-8 4z" fill={shoe} />
      </g>
      <g className="mb-part mb-leg-r">
        <rect x="103" y="152" width="21" height="52" rx="9" fill={pants} />
        <rect x="107" y="198" width="12" height="16" rx="5" fill={g.skinDark} />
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

const CHECHI_SHADE: Record<MascotMode, string> = {
  customer: "#1E40AF",
  login: "#172F7A",
  staff: "#1D439E",
};

function Chechi({ mode, g }: { mode: MascotMode; g: Grad }) {
  const shade = CHECHI_SHADE[mode];
  return (
    <>
      {/* braid behind shoulder with jasmine */}
      <g fill={g.hair}>
        <circle cx="146" cy="76" r="10" /><circle cx="150" cy="94" r="9" />
        <circle cx="151" cy="111" r="8" /><circle cx="150" cy="127" r="7" />
      </g>
      <g fill="#FFF7E6">
        <circle cx="142" cy="70" r="3.4" /><circle cx="150" cy="82" r="3.4" /><circle cx="146" cy="100" r="3" />
        <circle cx="153" cy="116" r="2.4" /><circle cx="147" cy="131" r="2.2" />
      </g>
      {/* sandals peeking under the saree */}
      <g className="mb-part mb-leg-l">
        <rect x="82" y="200" width="13" height="20" rx="6" fill={g.skinDark} />
        <path d="M76 218 q-3 10 7 10 h20 q7 0 5-7 q-2-7-12-7 h-13 q-6 0-7 4z" fill={g.shoeBrown} />
        <path d="M82 216 q7-6 14 0" stroke="#F59E0B" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      </g>
      <g className="mb-part mb-leg-r">
        <rect x="105" y="200" width="13" height="20" rx="6" fill={g.skinDark} />
        <path d="M99 218 q-3 10 7 10 h20 q7 0 5-7 q-2-7-12-7 h-13 q-6 0-7 4z" fill={g.shoeBrown} />
        <path d="M105 216 q7-6 14 0" stroke="#F59E0B" strokeWidth="3.4" fill="none" strokeLinecap="round" />
      </g>
      {/* saree skirt, pleats, gold border */}
      <g className="mb-part mb-skirt">
        <path d="M71 144 L129 144 L144 214 Q100 226 56 214 Z" fill={g.saree} />
        <path d="M71 144 L84 144 L78 218 Q66 216 56 214 Z" fill={shade} opacity=".55" />
        <g stroke="#172F7A" strokeWidth="2.6" opacity=".5" strokeLinecap="round">
          <path d="M86 150 L80 210" /><path d="M100 150 L100 213" /><path d="M114 150 L120 210" />
        </g>
        <g stroke="#BFDBFE" strokeWidth="3" opacity=".5" strokeLinecap="round">
          <path d="M93 152 L90 208" /><path d="M108 152 L112 208" /><path d="M122 154 L132 204" />
        </g>
        <path d="M72 146 L92 146 L84 216 Q70 214 60 210 Z" fill="#fff" opacity=".14" />
        <path d="M58 200 Q100 211 142 200 L144 214 Q100 226 56 214 Z" fill={g.gold} />
        <path d="M59 197 Q100 208 141 197" stroke="#FDE68A" strokeWidth="2.6" fill="none" />
        <rect x="69" y="140" width="62" height="9" rx="4.5" fill={g.gold} />
      </g>
      {/* blouse + pallu sash */}
      <path d="M67 106 Q100 94 133 106 L129 146 L71 146 Z" fill={g.blouse} />
      <path d="M64 100 L86 94 L136 142 L118 149 L62 114 Z" fill={g.sareeLight} />
      <path d="M64 100 L86 94 L136 142" fill="none" stroke={g.gold} strokeWidth="5" strokeLinejoin="round" />
      <path d="M62 114 L118 149" fill="none" stroke="#F59E0B" strokeWidth="3" />
      <path d="M72 102 L84 98 L126 138 L116 142 Z" fill="#fff" opacity=".2" />
      <path d="M60 98 Q50 128 58 156 L74 152 Q66 124 72 100 Z" fill={shade} opacity=".9" />
      <path d="M58 156 L74 152" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />
      <path d="M84 100 Q100 116 116 100" fill="none" stroke="#F59E0B" strokeWidth="3.6" strokeLinecap="round" />
      <circle cx="100" cy="112" r="4.6" fill="#F59E0B" stroke="#B45309" strokeWidth="1.6" />
      {mode === "customer" ? (
        <g transform="rotate(-9 44 146)">
          <rect x="24" y="122" width="42" height="32" rx="5" fill="#1E293B" />
          <rect x="28" y="126" width="34" height="24" rx="3" fill="#DBEAFE" />
          <path d="M28 126 L44 126 L34 150 L28 150 Z" fill="#fff" opacity=".55" />
          <circle cx="45" cy="138" r="6" fill="#2563EB" />
          <text x="45" y="142" textAnchor="middle" fontSize="9" fontWeight="800" fill="#fff">അ</text>
          <rect x="20" y="154" width="50" height="7" rx="3.5" fill="#475569" />
          <rect x="24" y="156" width="42" height="2.6" rx="1.3" fill="#94A3B8" />
        </g>
      ) : null}
      {/* arms with blouse sleeves + gold bangles */}
      <g className="mb-part mb-arm-l">
        <rect x="53" y="100" width="27" height="36" rx="13" fill={g.blouse} />
        <path d="M54 128 h25" stroke="#F59E0B" strokeWidth="4" />
        <rect x="60" y="130" width="15" height="40" rx="7.5" fill={g.skinDark} />
        <g stroke="#F59E0B" strokeWidth="3.4" strokeLinecap="round">
          <path d="M59 156 h17" /><path d="M59 162 h17" /><path d="M59 168 h17" />
        </g>
        <circle cx="67" cy="178" r="10" fill={g.skinDark} />
      </g>
      <g className="mb-part mb-arm-r">
        <rect x="120" y="100" width="27" height="36" rx="13" fill={g.blouse} />
        <path d="M121 128 h25" stroke="#F59E0B" strokeWidth="4" />
        <rect x="125" y="130" width="15" height="40" rx="7.5" fill={g.skinDark} />
        <g stroke="#F59E0B" strokeWidth="3.4" strokeLinecap="round">
          <path d="M124 156 h17" /><path d="M124 162 h17" /><path d="M124 168 h17" />
        </g>
        <circle cx="133" cy="178" r="10" fill={g.skinDark} />
      </g>
      <g className="mb-namaste-arms">
        <path d="M66 112 Q58 148 92 138" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <path d="M134 112 Q142 148 108 138" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <g stroke="#F59E0B" strokeWidth="3.4" strokeLinecap="round">
          <path d="M76 146 l8-6" /><path d="M124 146 l-8-6" />
        </g>
        <path d="M100 108 q-9 14-7 30 q1 7 7 7 q6 0 7-7 q2-16-7-30z" fill={g.skin} stroke="#C9854F" strokeWidth="2" />
        <path d="M100 112 v28" stroke="#C9854F" strokeWidth="2.2" strokeLinecap="round" />
      </g>
      <g className="mb-laugh-arm">
        <path d="M133 112 Q148 142 119 104" fill="none" stroke="#D99A63" strokeWidth="14" strokeLinecap="round" />
        <path d="M136 132 l10 4" stroke="#F59E0B" strokeWidth="3.6" strokeLinecap="round" />
        <circle cx="116" cy="101" r="10" fill={g.skinDark} />
      </g>
      <Badges />
      {/* head: bun + jasmine, jhumkas, bindi */}
      <g className="mb-part mb-head">
        <rect x="91" y="88" width="18" height="20" rx="7" fill={g.skinDark} />
        <circle cx="136" cy="28" r="17" fill={g.hair} />
        <g fill="#FFF7E6">
          <circle cx="123" cy="20" r="3.6" /><circle cx="133" cy="13" r="3.6" /><circle cx="144" cy="16" r="3.6" />
          <circle cx="150" cy="26" r="3.4" /><circle cx="148" cy="37" r="3.2" />
        </g>
        <circle cx="136" cy="28" r="4" fill="#F59E0B" />
        <circle cx="60" cy="70" r="10" fill={g.skinDark} />
        <circle cx="140" cy="70" r="10" fill={g.skinDark} />
        <g fill="#F59E0B" stroke="#B45309" strokeWidth="1.4">
          <circle cx="58" cy="82" r="4" /><path d="M51 92 q7-8 14 0 q-2 8-7 8 q-5 0-7-8z" />
          <circle cx="142" cy="82" r="4" /><path d="M135 92 q7-8 14 0 q-2 8-7 8 q-5 0-7-8z" />
        </g>
        <ellipse cx="100" cy="64" rx="41" ry="43" fill={g.skin} />
        <ellipse cx="100" cy="82" rx="30" ry="24" fill="#F6C79B" opacity=".55" />
      <ellipse cx="82" cy="42" rx="19" ry="11" fill="#fff" opacity=".26" transform="rotate(-18 82 42)" />
      <path d="M132 34 q10 30 2 62 q10-32-2-62z" fill="#B97A4E" opacity=".35" />
        <path d="M59 64 a41 43 0 0 1 82 0 l0-8 q-41-26-82 0z" fill={g.hair} />
        <path d="M59 56 q-3 30 4 48 l9-3 q-6-24-4-45z" fill={g.hair} />
        <path d="M141 56 q3 30-4 48 l-9-3 q6-24 4-45z" fill={g.hair} />
        <path d="M70 34 q14-12 34-13" stroke="#8A6A4F" strokeWidth="4" fill="none" strokeLinecap="round" opacity=".7" />
        <path d="M100 22 q2 12 0 22" stroke="#4A3421" strokeWidth="2.6" fill="none" strokeLinecap="round" />
        <circle cx="100" cy="56" r="3.8" fill="#C81E3A" />
        <ellipse cx="72" cy="84" rx="9" ry="6" fill="#F49A8A" opacity=".7" />
        <ellipse cx="128" cy="84" rx="9" ry="6" fill="#F49A8A" opacity=".7" />
        <path d="M74 58 q9-6 18-2 M108 56 q9-4 18 2" stroke="#2B2118" strokeWidth="3.4" fill="none" strokeLinecap="round" />
        <Faces g={g} />
      </g>
    </>
  );
}

function Akku({ g }: { g: Grad }) {
  return (
    <>
      <Legs g={g} pants={g.pants} shoe={g.white} />
      <path d="M64 104 Q100 92 136 104 L132 158 L68 158 Z" fill={g.violet} />
      <path d="M64 104 Q100 92 136 104 L134 122 Q100 110 66 122 Z" fill="#A78BFA" opacity=".65" />
      <circle cx="100" cy="140" r="16" fill="#fff" opacity=".92" />
      <text x="100" y="149" textAnchor="middle" fontSize="20" fontWeight="800" fill="#7C3AED">അ</text>
      <Arms g={g} sleeve={g.violet} />
      <Badges />
      <Head
        g={g}
        hair={
          <>
            <path d="M59 64 a41 43 0 0 1 82 0 l0-6 q-41-24-82 0z" fill="#2B2118" />
            <path d="M54 50 a48 48 0 0 1 92 0 z" fill={g.teal} />
            <path d="M48 50 q52-12 104 0 q6 2 3 9 q-55 10-110 0 q-3-7 3-9z" fill="#0B5A53" />
            <circle cx="100" cy="12" r="6" fill="#F59E0B" />
            <text x="100" y="42" textAnchor="middle" fontSize="15" fontWeight="800" fill="#fff">അക്കു</text>
          </>
        }
      />
    </>
  );
}

function Udai({ g }: { g: Grad }) {
  return (
    <>
      <Legs g={g} pants={g.bluePants} shoe={g.orange} />
      <path d="M64 104 Q100 92 136 104 L132 158 L68 158 Z" fill={g.white} />
      <path d="M64 104 Q82 97 96 95 L84 158 L68 158 Z" fill={g.orange} />
      <path d="M136 104 Q118 97 104 95 L116 158 L132 158 Z" fill={g.green} />
      <circle cx="100" cy="128" r="19" fill="#EFF6FF" stroke="#1D4ED8" strokeWidth="3" />
      <g fill="none" stroke="#1D4ED8" strokeWidth="2.6" strokeLinecap="round">
        <path d="M91 128 a9 10 0 0 1 18 0 v7" />
        <path d="M94.5 128 a5.5 6.5 0 0 1 11 0 v9" />
        <path d="M98 128 a2.4 3 0 0 1 4.8 0 v10" />
      </g>
      <path d="M84 152 h32" stroke="#F59E0B" strokeWidth="4" strokeLinecap="round" />
      <Arms g={g} sleeve={g.saree} cuff="#F97316" />
      <Badges />
      <Head
        g={g}
        hair={
          <>
            <path d="M59 62 a41 43 0 0 1 82 0 l0-10 q-41-22-82 0z" fill={g.hair} />
            <path d="M84 26 q8-12 20-10 q-5 5-3 9 q8-7 15-3 q-9 4-11 11 q-11-6-21-7z" fill={g.hair} />
            <circle cx="138" cy="34" r="12" fill="#FDE68A" stroke="#F59E0B" strokeWidth="2.4" />
            <circle cx="134" cy="30" r="3.6" fill="#fff" opacity=".8" />
            <g stroke="#F59E0B" strokeWidth="3" strokeLinecap="round">
              <path d="M138 16 v-6 M124 22 l-5-5 M152 22 l5-5" />
            </g>
          </>
        }
        extra={
          <>
            <ellipse cx="68" cy="86" rx="11" ry="7.5" fill="#FB923C" opacity=".55" />
            <ellipse cx="132" cy="86" rx="11" ry="7.5" fill="#FB923C" opacity=".55" />
          </>
        }
      />
    </>
  );
}

function Police({ g }: { g: Grad }) {
  return (
    <>
      <Legs g={g} pants={g.khaki} shoe={g.shoeBrown} />
      <path d="M64 104 Q100 92 136 104 L132 158 L68 158 Z" fill={g.khaki} />
      <path d="M100 96 v62" stroke="#8A7A52" strokeWidth="3.4" />
      <rect x="66" y="146" width="68" height="13" fill="#5B4632" />
      <rect x="91" y="148" width="18" height="9" rx="2" fill="#F59E0B" />
      <g fill="#FDE68A">
        <circle cx="82" cy="118" r="3.4" /><circle cx="82" cy="130" r="3.4" />
        <circle cx="118" cy="118" r="3.4" /><circle cx="118" cy="130" r="3.4" />
      </g>
      <path d="M60 102 l16-6 4 10-16 6z M140 102 l-16-6-4 10 16 6z" fill="#8A7A52" />
      <text x="100" y="140" textAnchor="middle" fontSize="11" fontWeight="800" fill="#5B4632">POLICE</text>
      <Arms g={g} sleeve={g.khaki} cuff="#8A7A52" />
      <Badges />
      <Head
        g={g}
        hair={
          <>
            <path d="M59 62 a41 43 0 0 1 82 0 l0-8 q-41-22-82 0z" fill={g.hair} />
            <path d="M56 48 a46 42 0 0 1 88 0 z" fill="#8A7A52" />
            <path d="M50 48 q50-11 100 0 q6 2 3 9 q-53 9-106 0 q-3-7 3-9z" fill="#5B4632" />
            <circle cx="100" cy="34" r="8" fill="#F59E0B" stroke="#92400E" strokeWidth="2" />
            <text x="100" y="39" textAnchor="middle" fontSize="11" fontWeight="900" fill="#5B4632">★</text>
          </>
        }
        extra={<path d="M84 90 q8-5 16 0 q8-5 16 0 q-2 7-16 7 q-14 0-16-7z" fill={g.hair} />}
      />
    </>
  );
}

function Doctor({ g }: { g: Grad }) {
  return (
    <>
      <Legs g={g} pants={g.pants} shoe={g.teal} />
      <path d="M64 104 Q100 92 136 104 L132 158 L68 158 Z" fill={g.teal} />
      <path d="M64 104 L88 96 L92 158 L68 158 Z" fill={g.coat} />
      <path d="M136 104 L112 96 L108 158 L132 158 Z" fill={g.coat} />
      <path d="M70 108 L84 102 L86 154 L72 154 Z" fill="#94A3B8" opacity=".28" />
      <path d="M88 96 L100 122 L112 96" fill="none" stroke="#CBD5E1" strokeWidth="3.4" />
      <rect x="72" y="132" width="16" height="14" rx="3" fill="#EFF6FF" stroke="#CBD5E1" strokeWidth="2" />
      <path d="M112 132 h14 v14 h-14z" fill="#EFF6FF" stroke="#CBD5E1" strokeWidth="2" />
      <path d="M84 100 Q82 128 100 132 Q118 128 116 100" fill="none" stroke="#1F2937" strokeWidth="4.4" strokeLinecap="round" />
      <circle cx="84" cy="100" r="4.6" fill="#64748B" />
      <circle cx="116" cy="100" r="4.6" fill="#64748B" />
      <path d="M100 132 v10" stroke="#1F2937" strokeWidth="4" />
      <circle cx="100" cy="148" r="7.4" fill="#E2E8F0" stroke="#64748B" strokeWidth="2.6" />
      <path d="M100 143 v10 M95 148 h10" stroke="#DC2626" strokeWidth="3" strokeLinecap="round" />
      <Arms g={g} sleeve={g.coat} cuff="#CBD5E1" />
      <Badges />
      <Head
        g={g}
        hair={
          <>
            <circle cx="136" cy="28" r="15" fill={g.hair} />
            <path d="M59 62 a41 43 0 0 1 82 0 l0-8 q-41-24-82 0z" fill={g.hair} />
            <path d="M59 56 q-3 28 4 44 l9-3 q-6-22-4-41z M141 56 q3 28-4 44 l-9-3 q6-22 4-41z" fill={g.hair} />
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
  state = "idle",
  face = "normal",
  active = true,
  motionOff = false,
  orbitRef,
}: {
  character: MascotCharacterId;
  mode: MascotMode;
  state?: MascotState;
  face?: MascotFace;
  active?: boolean;
  motionOff?: boolean;
  orbitRef?: React.RefObject<MascotOrbitRef>;
}) {
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  if (is3DCharacter(character) && orbitRef) {
    return (
      <Mascot3DAvatar
        variant={
          character === "aadhaar3d" ? "aadhaar"
          : character === "akku3d" ? "akku"
          : character === "police3d" ? "police"
          : character === "doctor3d" ? "doctor"
          : character === "kseb3d" ? "kseb"
          : character === "farmer3d" ? "farmer"
          : character === "student3d" ? "student"
          : "chechi"
        }
        state={state}
        face={face}
        active={active}
        motionOff={motionOff}
        orbitRef={orbitRef}
      />
    );
  }
  const g = grads(`mb${uid}`);
  return (
    <svg viewBox="0 0 200 240" role="img" aria-label="Mascot">
      <GradientDefs uid={`mb${uid}`} />
      <ellipse cx="100" cy="231" rx="52" ry="7" fill="#3B1478" opacity="0.18" />
      <g className="mb-part mb-whole">
        {character === "chechi" ? <Chechi mode={mode} g={g} /> : null}
        {character === "akku" ? <Akku g={g} /> : null}
        {character === "udai" ? <Udai g={g} /> : null}
        {character === "police" ? <Police g={g} /> : null}
        {character === "doctor" ? <Doctor g={g} /> : null}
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
  const uid = useId().replace(/[^a-zA-Z0-9]/g, "");
  const g = grads(`mm${uid}`);
  if (is3DCharacter(character)) {
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={
          character === "aadhaar3d" ? "/mascot/aadhaar3d-wave.webp"
            : character === "akku3d" ? "/mascot/akku3d-wave.webp"
            : character === "police3d" ? "/mascot/police3d-salute.webp"
            : character === "doctor3d" ? "/mascot/doctor3d-wave.webp"
            : character === "kseb3d" ? "/mascot/kseb3d-wave.webp"
            : character === "farmer3d" ? "/mascot/farmer3d-wave.webp"
            : character === "student3d" ? "/mascot/student3d-wave.webp"
            : "/mascot/chechi3d-namaskaram.webp"
        }
        alt=""
        draggable={false}
        style={{
          width: "100%",
          height: "100%",
          objectFit: "contain",
          filter: golden
            ? "sepia(0.55) saturate(1.7) hue-rotate(-12deg) drop-shadow(0 0 10px #f59e0b)"
            : "drop-shadow(0 5px 6px rgba(30,60,20,0.30))",
        }}
      />
    );
  }
  const head = (
    <>
      <ellipse cx="50" cy="34" rx="23" ry="24" fill={g.skin} />
      <path d="M36 38 q4.6-5.6 9.2 0 M54.8 38 q4.6-5.6 9.2 0" stroke="#2B2118" strokeWidth="3" fill="none" strokeLinecap="round" />
      <path d="M42 46 q8 7 16 0" stroke="#7C3F21" strokeWidth="3" fill="none" strokeLinecap="round" />
      <circle cx="34" cy="44" r="4.6" fill="#FDA4AF" opacity=".85" />
      <circle cx="66" cy="44" r="4.6" fill="#FDA4AF" opacity=".85" />
    </>
  );
  const bodies: Record<
    Exclude<
      MascotCharacterId,
      "chechi3d" | "aadhaar3d" | "akku3d" | "police3d" | "doctor3d" | "kseb3d" | "farmer3d" | "student3d"
    >,
    React.ReactNode
  > = {
    chechi: (
      <>
        <circle cx="72" cy="16" r="10" fill={g.hair} />
        <g fill="#FFF7E6">
          <circle cx="64" cy="10" r="2.4" /><circle cx="72" cy="7" r="2.4" /><circle cx="80" cy="11" r="2.4" />
        </g>
        <path d="M34 66 L66 66 L76 112 Q50 118 24 112 Z" fill={golden ? g.gold : g.saree} />
        <path d="M26 102 Q50 108 74 102 L76 112 Q50 118 24 112 Z" fill={golden ? "#92400E" : g.gold} />
        <path d="M36 52 Q50 46 64 52 L66 68 L34 68 Z" fill={golden ? "#92400E" : g.blouse} />
        <path d="M34 50 L44 46 L68 66 L58 69 L33 57 Z" fill={golden ? g.gold : g.sareeLight} />
        <path d="M34 50 L44 46 L68 66" fill="none" stroke="#F59E0B" strokeWidth="3" />
        <ellipse cx="50" cy="34" rx="23" ry="24" fill={g.skin} />
        <path d="M27 34 a23 24 0 0 1 46 0 l0-5 q-23-15-46 0z" fill={g.hair} />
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
        <path d="M24 30 a27 25 0 0 1 52 0 z" fill={g.teal} />
        <ellipse cx="50" cy="31" rx="29" ry="6" fill="#0B5A53" />
        <rect x="30" y="62" width="40" height="42" rx="12" fill={golden ? g.gold : g.violet} />
        <circle cx="50" cy="82" r="10" fill="#fff" />
        <text x="50" y="88" textAnchor="middle" fontSize="13" fontWeight="800" fill="#7C3AED">അ</text>
      </>
    ),
    udai: (
      <>
        {head}
        <path d="M27 32 a23 24 0 0 1 46 0 l0-6 q-23-13-46 0z" fill={g.hair} />
        <circle cx="74" cy="16" r="8" fill="#FDE68A" />
        <path d="M28 62 L72 62 L76 108 L24 108 Z" fill={g.white} />
        <path d="M28 62 L42 62 L38 108 L24 108 Z" fill={g.orange} />
        <path d="M72 62 L58 62 L62 108 L76 108 Z" fill={g.green} />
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
        <path d="M25 30 a26 24 0 0 1 50 0 z" fill={g.khaki} />
        <ellipse cx="50" cy="31" rx="29" ry="6" fill="#5B4632" />
        <circle cx="50" cy="22" r="5.4" fill="#F59E0B" />
        <path d="M28 62 L72 62 L76 108 L24 108 Z" fill={golden ? g.gold : g.khaki} />
        <rect x="26" y="94" width="48" height="9" fill="#5B4632" />
        <rect x="44" y="95" width="12" height="7" fill="#F59E0B" />
        <text x="50" y="84" textAnchor="middle" fontSize="10" fontWeight="800" fill="#5B4632">POLICE</text>
      </>
    ),
    doctor: (
      <>
        {head}
        <circle cx="71" cy="15" r="9" fill={g.hair} />
        <path d="M27 32 a23 24 0 0 1 46 0 l0-5 q-23-14-46 0z" fill={g.hair} />
        <g fill="none" stroke="#334155" strokeWidth="2.4">
          <circle cx="40" cy="37" r="8" />
          <circle cx="60" cy="37" r="8" />
          <path d="M48 37 h4" />
        </g>
        <path d="M28 62 L72 62 L76 108 L24 108 Z" fill={g.coat} />
        <path d="M42 62 L50 78 L58 62 L54 108 L46 108 Z" fill={g.teal} />
        <path d="M40 64 Q40 84 50 86 Q60 84 60 64" fill="none" stroke="#1F2937" strokeWidth="3.4" />
        <circle cx="50" cy="94" r="6" fill="#E2E8F0" stroke="#64748B" strokeWidth="2.2" />
        <path d="M50 90 v8 M46 94 h8" stroke="#DC2626" strokeWidth="2.6" strokeLinecap="round" />
      </>
    ),
  };
  return (
    <svg viewBox="0 0 100 116" aria-hidden="true">
      <GradientDefs uid={`mm${uid}`} />
      <ellipse cx="50" cy="112" rx="27" ry="4.4" fill="#3B1478" opacity="0.16" />
      {bodies[character]}
      <ellipse cx="42" cy="24" rx="10" ry="6" fill="#fff" opacity=".24" transform="rotate(-18 42 24)" />
    </svg>
  );
}
