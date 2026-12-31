"use client";

/* Mascot character — true-3D avatars only (Irfan, 2026-12-31).
 * The old SVG characters (Chechi/Akku/Udai/Police/Doctor rigs) were
 * removed from the library; the 8 three.js avatars are the whole
 * library now, 3D Chechi the default. Saved old selections migrate
 * to their 3D twin in lib/mascot-buddy.ts (sanitizer), so nothing
 * stored can point at a removed character. */

import React from "react";
import dynamic from "next/dynamic";
import type {
  MascotCharacterId,
  MascotFace,
  MascotMode,
  MascotState,
} from "@/lib/mascot-buddy";
import type { Mascot3DVariant, MascotOrbitRef } from "./Mascot3DAvatar";

/* three.js loads only with the mascot (lazy, client-only). */
const Mascot3DAvatar = dynamic(() => import("./Mascot3DAvatar"), { ssr: false });

const VARIANT: Record<MascotCharacterId, Mascot3DVariant> = {
  chechi3d: "chechi",
  aadhaar3d: "aadhaar",
  akku3d: "akku",
  police3d: "police",
  doctor3d: "doctor",
  kseb3d: "kseb",
  farmer3d: "farmer",
  student3d: "student",
  postman3d: "postman",
  firefighter3d: "firefighter",
  nurse3d: "nurse",
  naadan3d: "naadan",
};

/** Still thumbnail of each 3D avatar (Settings cards + game holes). */
export const MASCOT_THUMBNAIL: Record<MascotCharacterId, string> = {
  chechi3d: "/mascot/chechi3d-namaskaram.webp",
  aadhaar3d: "/mascot/aadhaar3d-wave.webp",
  akku3d: "/mascot/akku3d-wave.webp",
  police3d: "/mascot/police3d-salute.webp",
  doctor3d: "/mascot/doctor3d-wave.webp",
  kseb3d: "/mascot/kseb3d-wave.webp",
  farmer3d: "/mascot/farmer3d-wave.webp",
  student3d: "/mascot/student3d-wave.webp",
  postman3d: "/mascot/postman3d-wave.webp",
  firefighter3d: "/mascot/firefighter3d-wave.webp",
  nurse3d: "/mascot/nurse3d-wave.webp",
  naadan3d: "/mascot/naadan3d-wave.webp",
};

export default function MascotCharacter({
  character,
  state = "idle",
  face = "normal",
  active = true,
  motionOff = false,
  orbitRef,
}: {
  character: MascotCharacterId;
  /** Kept for caller compatibility; the 3D rig reads state/face only. */
  mode?: MascotMode;
  state?: MascotState;
  face?: MascotFace;
  active?: boolean;
  motionOff?: boolean;
  orbitRef: React.RefObject<MascotOrbitRef>;
}) {
  return (
    <Mascot3DAvatar
      variant={VARIANT[character]}
      state={state}
      face={face}
      active={active}
      motionOff={motionOff}
      orbitRef={orbitRef}
    />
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
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={MASCOT_THUMBNAIL[character]}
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
