"use client";

/* True-3D mascot avatars — real-time three.js (2026-12-30, Irfan
 * asked for TRUE 3D characters, not flat sprites: drag to rotate
 * 360°, they turn toward their run direction, head follows the
 * cursor a little). Two procedural models matching the approved
 * character sheets, built in code — no copied official artwork:
 *   - "chechi": royal-blue saree, gold border + pallu, jasmine bun,
 *     bindi, gold jewellery, laptop.
 *   - "aadhaar": cute kid, saffron sunrise headband, cream tee with
 *     red fingerprint, tricolour scarf, teal shorts, sneakers
 *     (Irfan approved the exact look: "Ithaan vendath").
 *   - "akku": toddler, brown side-swept hair, yellow polo with cream
 *     collar, teal shorts, brown shoes.
 *   - "police": Kerala khaki uniform, peaked cap, mustache.
 *   - "doctor": white coat, teal scrubs, stethoscope, glasses.
 *   - "kseb": blue helmet, yellow reflective vest, bill paper.
 *   - "farmer": straw hat, green shirt, kasavu mundu, towel, bananas.
 *   - "student": school uniform, braids + red ribbons, backpack, books.
 *
 * Loaded via next/dynamic ONLY when a 3D character is selected, so
 * three.js never ships to visitors who use the SVG characters.
 * Rendering pauses when hidden/off-screen/tab hidden; pixel ratio
 * is capped for centre PCs and phones. */

import React, { useEffect, useRef } from "react";
import * as THREE from "three";
import type { MascotFace, MascotState } from "@/lib/mascot-buddy";
import { MASCOT_FOV_DEG, MASCOT_FRAME } from "@/lib/mascot-buddy";

/** Shared with MascotBuddy: drag-orbit yaw + travel direction. */
export interface MascotOrbitRef {
  yaw: number;
  dragging: boolean;
  dir: number;
}

export type Mascot3DVariant =
  | "chechi" | "aadhaar" | "akku" | "police" | "doctor" | "kseb" | "farmer" | "student"
  | "postman" | "firefighter" | "nurse" | "naadan";

interface Props {
  variant: Mascot3DVariant;
  state: MascotState;
  face: MascotFace;
  active: boolean;
  motionOff: boolean;
  orbitRef: React.RefObject<MascotOrbitRef>;
}

/* ---------------- canvas textures ---------------- */

function sareeTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const x = c.getContext("2d")!;
  const grad = x.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0, "#1d4ed8");
  grad.addColorStop(0.55, "#1e40af");
  grad.addColorStop(1, "#172f7a");
  x.fillStyle = grad;
  x.fillRect(0, 0, 1024, 1024);
  // pleat shading stripes (wrap around the skirt)
  for (let i = 0; i < 32; i++) {
    const px = i * 32;
    const g = x.createLinearGradient(px, 0, px + 32, 0);
    g.addColorStop(0, "rgba(8,16,64,0.34)");
    g.addColorStop(0.45, "rgba(147,197,253,0.13)");
    g.addColorStop(1, "rgba(8,16,64,0.34)");
    x.fillStyle = g;
    x.fillRect(px, 0, 32, 1024);
  }
  // soft sheen sweep
  const sheen = x.createLinearGradient(0, 0, 1024, 1024);
  sheen.addColorStop(0.3, "rgba(255,255,255,0)");
  sheen.addColorStop(0.5, "rgba(255,255,255,0.13)");
  sheen.addColorStop(0.7, "rgba(255,255,255,0)");
  x.fillStyle = sheen;
  x.fillRect(0, 0, 1024, 1024);
  // gold border at the hem (canvas bottom = skirt hem)
  const gold = x.createLinearGradient(0, 884, 0, 1024);
  gold.addColorStop(0, "#f59e0b");
  gold.addColorStop(0.35, "#d97706");
  gold.addColorStop(0.7, "#b45309");
  gold.addColorStop(1, "#92400e");
  x.fillStyle = gold;
  x.fillRect(0, 892, 1024, 132);
  x.fillStyle = "#fde68a";
  x.fillRect(0, 884, 1024, 8);
  x.fillRect(0, 1006, 1024, 6);
  // border motif diamonds
  x.fillStyle = "rgba(255,240,200,0.85)";
  for (let i = 0; i < 32; i++) {
    const cx = i * 32 + 16;
    x.beginPath();
    x.moveTo(cx, 922);
    x.lineTo(cx + 9, 950);
    x.lineTo(cx, 978);
    x.lineTo(cx - 9, 950);
    x.closePath();
    x.fill();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function palluTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const x = c.getContext("2d")!;
  const grad = x.createLinearGradient(0, 0, 512, 512);
  grad.addColorStop(0, "#2f6bf0");
  grad.addColorStop(0.6, "#1d4ed8");
  grad.addColorStop(1, "#1e40af");
  x.fillStyle = grad;
  x.fillRect(0, 0, 512, 512);
  for (let i = 0; i < 16; i++) {
    const px = i * 32;
    const g = x.createLinearGradient(px, 0, px + 32, 0);
    g.addColorStop(0, "rgba(10,20,80,0.35)");
    g.addColorStop(0.5, "rgba(147,197,253,0.16)");
    g.addColorStop(1, "rgba(10,20,80,0.35)");
    x.fillStyle = g;
    x.fillRect(px, 0, 32, 512);
  }
  // gold edges (both long sides) + hem band at canvas bottom
  const gold = x.createLinearGradient(0, 0, 0, 512);
  gold.addColorStop(0, "#f59e0b");
  gold.addColorStop(1, "#b45309");
  x.fillStyle = gold;
  x.fillRect(0, 0, 26, 512);
  x.fillRect(486, 0, 26, 512);
  x.fillRect(0, 446, 512, 66);
  x.fillStyle = "#fde68a";
  x.fillRect(26, 0, 5, 512);
  x.fillRect(481, 0, 5, 512);
  x.fillRect(0, 440, 512, 6);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/* ---------------- model ---------------- */

interface Rig {
  root: THREE.Group;
  body: THREE.Group;
  /** Swaying part: Chechi's saree skirt / kid's scarf tails. */
  sway: THREE.Group;
  head: THREE.Group;
  shL: THREE.Group;
  shR: THREE.Group;
  elL: THREE.Group;
  elR: THREE.Group;
  /** Hip pivots (kid only; Chechi's feet step under the saree). */
  legL: THREE.Group | null;
  legR: THREE.Group | null;
  footL: THREE.Group;
  footR: THREE.Group;
  /** Prop that shrinks away for two-hand poses (Chechi's laptop). */
  prop: THREE.Group;
  tearBaseY: number;
  eyeL: THREE.Group;
  eyeR: THREE.Group;
  browL: THREE.Mesh;
  browR: THREE.Mesh;
  mouthSmile: THREE.Mesh;
  mouthOpen: THREE.Mesh;
  tears: THREE.Mesh[];
}

function buildChechi(): Rig {
  const skin = new THREE.MeshStandardMaterial({ color: 0xe8ac72, roughness: 0.55 });
  const skinDark = new THREE.MeshStandardMaterial({ color: 0xd99a63, roughness: 0.6 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x1c1210, roughness: 0.42 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf5b53f, roughness: 0.28, metalness: 0.85 });
  const blouse = new THREE.MeshPhysicalMaterial({
    color: 0x1d3fae, roughness: 0.5, sheen: 0.7, sheenColor: new THREE.Color(0x93c5fd),
  });
  const sareeMat = new THREE.MeshPhysicalMaterial({
    map: sareeTexture(), roughness: 0.48, sheen: 0.8,
    sheenColor: new THREE.Color(0xbfdbfe), clearcoat: 0.12,
  });
  const palluMat = new THREE.MeshPhysicalMaterial({
    map: palluTexture(), roughness: 0.48, sheen: 0.8,
    sheenColor: new THREE.Color(0xbfdbfe), side: THREE.DoubleSide,
  });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0, y = 0, z = 0
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  };

  /* saree skirt — lathe with pleat texture, elliptical */
  const skirt = new THREE.Group();
  const profile: Array<[number, number]> = [
    [0.365, 0.035], [0.355, 0.12], [0.325, 0.34], [0.285, 0.58],
    [0.24, 0.80], [0.20, 0.96], [0.19, 1.03],
  ];
  const skirtMesh = mesh(
    new THREE.LatheGeometry(profile.map(([r, y]) => new THREE.Vector2(r, y)), 48),
    sareeMat
  );
  skirtMesh.scale.set(1, 1, 0.86);
  skirt.add(skirtMesh);
  // gold waist band
  const belt = mesh(new THREE.TorusGeometry(0.19, 0.017, 10, 40), gold, 0, 1.015, 0);
  belt.rotation.x = Math.PI / 2;
  belt.scale.set(1, 0.86, 1);
  skirt.add(belt);
  body.add(skirt);

  /* torso (blouse) */
  const torsoProfile: Array<[number, number]> = [
    [0.19, 1.0], [0.195, 1.10], [0.215, 1.22], [0.21, 1.30],
    [0.175, 1.38], [0.09, 1.43],
  ];
  const torso = mesh(
    new THREE.LatheGeometry(torsoProfile.map(([r, y]) => new THREE.Vector2(r, y)), 40),
    blouse
  );
  torso.scale.set(1.1, 1, 0.82);
  body.add(torso);
  // neck
  body.add(mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.1, 16), skinDark, 0, 1.45, 0));

  /* pallu sash — ribbon diagonally across the chest */
  const sashCurve = new THREE.CatmullRomCurve3([
    new THREE.Vector3(0.15, 1.40, 0.085),
    new THREE.Vector3(0.06, 1.28, 0.155),
    new THREE.Vector3(-0.05, 1.15, 0.155),
    new THREE.Vector3(-0.15, 1.03, 0.10),
  ]);
  const sashPts = sashCurve.getPoints(24);
  const sashPos: number[] = [];
  const sashUv: number[] = [];
  const sashIdx: number[] = [];
  sashPts.forEach((p, i) => {
    const t = sashCurve.getTangent(i / 24);
    const side = new THREE.Vector3(-t.y, t.x, 0).normalize().multiplyScalar(0.135);
    sashPos.push(p.x - side.x, p.y - side.y, p.z, p.x + side.x, p.y + side.y, p.z);
    sashUv.push(0, i / 24, 1, i / 24);
    if (i < 24) {
      const a = i * 2;
      sashIdx.push(a, a + 1, a + 2, a + 1, a + 3, a + 2);
    }
  });
  const sashGeo = new THREE.BufferGeometry();
  sashGeo.setAttribute("position", new THREE.Float32BufferAttribute(sashPos, 3));
  sashGeo.setAttribute("uv", new THREE.Float32BufferAttribute(sashUv, 2));
  sashGeo.setIndex(sashIdx);
  sashGeo.computeVertexNormals();
  body.add(new THREE.Mesh(sashGeo, palluMat));

  /* hanging pallu behind her left side (visible from back too) */
  const hangGeo = new THREE.PlaneGeometry(0.26, 0.82, 10, 18);
  const hp = hangGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < hp.count; i++) {
    const px = hp.getX(i);
    const py = hp.getY(i);
    hp.setZ(i, Math.sin(px * 22) * 0.012 + Math.sin((py + 0.41) * 5) * 0.014);
  }
  hangGeo.computeVertexNormals();
  const hang = new THREE.Mesh(hangGeo, palluMat);
  hang.position.set(0.235, 0.98, -0.055);
  hang.rotation.set(0.05, -0.35, 0.06);
  body.add(hang);

  /* arms with shoulder + elbow pivots */
  const makeArm = (side: 1 | -1) => {
    const sh = new THREE.Group();
    sh.position.set(0.25 * side, 1.345, 0.01);
    const sleeve = mesh(new THREE.CapsuleGeometry(0.068, 0.09, 6, 14), blouse, 0, -0.055, 0);
    const upper = mesh(new THREE.CapsuleGeometry(0.052, 0.15, 6, 14), skin, 0, -0.14, 0);
    const cuff = mesh(new THREE.TorusGeometry(0.058, 0.009, 8, 20), gold, 0, -0.115, 0);
    cuff.rotation.x = Math.PI / 2;
    sh.add(sleeve, upper, cuff);
    const el = new THREE.Group();
    el.position.set(0, -0.245, 0);
    const fore = mesh(new THREE.CapsuleGeometry(0.045, 0.15, 6, 14), skin, 0, -0.095, 0);
    el.add(fore);
    for (let i = 0; i < 3; i++) {
      const bangle = mesh(new THREE.TorusGeometry(0.044, 0.006, 8, 20), gold, 0, -0.175 - i * 0.016, 0);
      bangle.rotation.x = Math.PI / 2;
      el.add(bangle);
    }
    const hand = mesh(new THREE.SphereGeometry(0.047, 16, 12), skin, 0, -0.235, 0.004);
    hand.scale.set(0.82, 1.15, 0.5);
    el.add(hand);
    sh.add(el);
    body.add(sh);
    return { sh, el };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  /* laptop tucked at her left side */
  const laptop = new THREE.Group();
  const lapBody = mesh(
    new THREE.BoxGeometry(0.25, 0.175, 0.016),
    new THREE.MeshStandardMaterial({ color: 0xc7ccd4, roughness: 0.35, metalness: 0.6 })
  );
  const lapLogo = mesh(
    new THREE.CircleGeometry(0.028, 24),
    new THREE.MeshStandardMaterial({ color: 0x2563eb, roughness: 0.4 }),
    0, 0, 0.009
  );
  laptop.add(lapBody, lapLogo);
  laptop.position.set(-0.32, 0.94, 0.05);
  laptop.rotation.set(0, 0.35, 0.08);
  body.add(laptop);

  /* feet + sandals peeking under the hem */
  const makeFoot = (side: 1 | -1) => {
    const foot = new THREE.Group();
    foot.position.set(0.095 * side, 0.028, 0.17);
    const sole = mesh(
      new THREE.BoxGeometry(0.085, 0.016, 0.19),
      new THREE.MeshStandardMaterial({ color: 0x92400e, roughness: 0.6 }),
      0, -0.012, 0.02
    );
    const toes = mesh(new THREE.SphereGeometry(0.042, 14, 10), skin, 0, 0.004, 0.055);
    toes.scale.set(0.95, 0.55, 1.5);
    const strap = mesh(new THREE.TorusGeometry(0.04, 0.007, 8, 18), gold, 0, 0.012, 0.03);
    strap.rotation.x = Math.PI / 2.4;
    foot.add(sole, toes, strap);
    body.add(foot);
    return foot;
  };
  const footL = makeFoot(-1);
  const footR = makeFoot(1);

  /* head */
  const head = new THREE.Group();
  head.position.set(0, 1.47, 0);
  const face = mesh(new THREE.SphereGeometry(0.168, 36, 28), skin, 0, 0.125, 0);
  face.scale.set(0.94, 1.1, 0.98);
  head.add(face);
  // ears + jhumka earrings
  for (const s of [-1, 1] as const) {
    head.add(mesh(new THREE.SphereGeometry(0.032, 12, 10), skinDark, 0.135 * s, 0.1, 0));
    const drop = mesh(new THREE.ConeGeometry(0.02, 0.045, 12), gold, 0.142 * s, 0.045, 0);
    drop.rotation.x = Math.PI;
    head.add(drop);
    head.add(mesh(new THREE.SphereGeometry(0.011, 10, 8), gold, 0.142 * s, 0.075, 0));
  }
  // hair cap (offset back so the face shows), side locks, bun
  const hairCap = mesh(new THREE.SphereGeometry(0.182, 36, 28), hairMat, 0, 0.145, -0.042);
  hairCap.scale.set(0.98, 1.08, 1.0);
  head.add(hairCap);
  for (const s of [-1, 1] as const) {
    const lock = mesh(new THREE.CapsuleGeometry(0.034, 0.13, 6, 12), hairMat, 0.138 * s, 0.03, -0.015);
    lock.rotation.z = 0.1 * s;
    head.add(lock);
  }
  const bun = mesh(new THREE.SphereGeometry(0.082, 24, 18), hairMat, 0.105, 0.245, -0.085);
  head.add(bun);
  // jasmine flowers around the bun + a strand down the side
  const jasmine = new THREE.MeshStandardMaterial({ color: 0xfff7e6, roughness: 0.5 });
  for (let i = 0; i < 14; i++) {
    const a = (i / 14) * Math.PI * 2;
    head.add(mesh(
      new THREE.SphereGeometry(0.0165, 10, 8), jasmine,
      0.105 + Math.cos(a) * 0.078, 0.245 + Math.sin(a) * 0.078, -0.045
    ));
  }
  for (let i = 0; i < 6; i++) {
    head.add(mesh(
      new THREE.SphereGeometry(0.015, 10, 8), jasmine,
      0.168, 0.19 - i * 0.038, -0.03
    ));
  }
  // eyes
  const makeEye = (side: 1 | -1) => {
    const eye = new THREE.Group();
    eye.position.set(0.06 * side, 0.145, 0.145);
    const white = mesh(
      new THREE.SphereGeometry(0.027, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 })
    );
    white.scale.set(1, 1.22, 0.45);
    const iris = mesh(
      new THREE.SphereGeometry(0.0145, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0x2b1a10, roughness: 0.2 }),
      0, 0.002, 0.011
    );
    iris.scale.set(1, 1.15, 0.5);
    const glint = mesh(
      new THREE.SphereGeometry(0.0045, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      0.005, 0.008, 0.019
    );
    eye.add(white, iris, glint);
    head.add(eye);
    return eye;
  };
  const eyeL = makeEye(-1);
  const eyeR = makeEye(1);
  // brows
  const makeBrow = (side: 1 | -1) => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.03, 0, 0),
      new THREE.Vector3(0, 0.014, 0.006),
      new THREE.Vector3(0.03, 0.002, 0)
    );
    const brow = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 10, 0.0042, 6),
      new THREE.MeshStandardMaterial({ color: 0x241611, roughness: 0.6 })
    );
    brow.position.set(0.061 * side, 0.2, 0.148);
    brow.rotation.y = -0.25 * side;
    head.add(brow);
    return brow;
  };
  const browL = makeBrow(-1);
  const browR = makeBrow(1);
  // nose, lips, blush, bindi
  const nose = mesh(new THREE.SphereGeometry(0.016, 12, 10), skinDark, 0, 0.095, 0.16);
  nose.scale.set(0.8, 1.25, 0.9);
  head.add(nose);
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xb23a48, roughness: 0.45 });
  const mouthSmile = mesh(new THREE.TorusGeometry(0.021, 0.0075, 10, 24, Math.PI), lipMat, 0, 0.055, 0.147);
  mouthSmile.rotation.set(0.15, 0, Math.PI);
  mouthSmile.scale.set(1.35, 0.85, 0.6);
  head.add(mouthSmile);
  const mouthOpen = mesh(
    new THREE.SphereGeometry(0.02, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.5 }),
    0, 0.045, 0.145
  );
  mouthOpen.scale.set(1.25, 0.95, 0.5);
  mouthOpen.visible = false;
  head.add(mouthOpen);
  for (const s of [-1, 1] as const) {
    const blush = mesh(
      new THREE.CircleGeometry(0.026, 18),
      new THREE.MeshBasicMaterial({ color: 0xf49a8a, transparent: true, opacity: 0.5 }),
      0.1 * s, 0.075, 0.128
    );
    blush.rotation.y = 0.55 * s;
    head.add(blush);
  }
  head.add(mesh(
    new THREE.SphereGeometry(0.007, 10, 8),
    new THREE.MeshStandardMaterial({ color: 0xc81e3a, roughness: 0.4 }),
    0, 0.205, 0.157
  ));
  // tears (cry face)
  const tears: THREE.Mesh[] = [];
  for (const s of [-1, 1] as const) {
    const tear = mesh(
      new THREE.SphereGeometry(0.011, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, transparent: true, opacity: 0.9 }),
      0.068 * s, 0.095, 0.152
    );
    tear.scale.set(0.8, 1.4, 0.8);
    tear.visible = false;
    head.add(tear);
    tears.push(tear);
  }
  head.scale.setScalar(1.16);
  body.add(head);

  // necklace + pendant
  const necklace = mesh(new THREE.TorusGeometry(0.082, 0.006, 8, 32), gold, 0, 1.405, 0.012);
  necklace.rotation.x = Math.PI / 2.35;
  body.add(necklace);
  body.add(mesh(new THREE.SphereGeometry(0.014, 12, 10), gold, 0, 1.345, 0.105));

  return {
    root, body, sway: skirt, head,
    shL: armL.sh, shR: armR.sh, elL: armL.el, elR: armR.el,
    legL: null, legR: null,
    footL, footR, prop: laptop, tearBaseY: 0.095,
    eyeL, eyeR, browL, browR, mouthSmile, mouthOpen, tears,
  };
}

/* ---------------- Aadhaar kid model ---------------- */

function fingerprintTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 320;
  const x = c.getContext("2d")!;
  x.clearRect(0, 0, 256, 320);
  x.strokeStyle = "#d92b20";
  x.lineCap = "round";
  // concentric fingerprint whorl, open at the bottom like the sheet
  for (let i = 0; i < 6; i++) {
    const r = 20 + i * 17;
    x.lineWidth = 10;
    x.beginPath();
    x.ellipse(128, 150, r * 0.82, r * 1.12, 0, 0, Math.PI * 2);
    x.stroke();
    // ridge tails running down
    x.beginPath();
    x.moveTo(128 - r * 0.82, 150);
    x.quadraticCurveTo(128 - r * 0.86, 230, 128 - r * 0.55, 292);
    x.stroke();
    x.beginPath();
    x.moveTo(128 + r * 0.82, 150);
    x.quadraticCurveTo(128 + r * 0.86, 230, 128 + r * 0.55, 292);
    x.stroke();
  }
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function scarfTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 128;
  const x = c.getContext("2d")!;
  x.fillStyle = "#f97316";
  x.fillRect(0, 0, 512, 44);
  x.fillStyle = "#fff7e6";
  x.fillRect(0, 44, 512, 40);
  x.fillStyle = "#15803d";
  x.fillRect(0, 84, 512, 44);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildKid(variant: "aadhaar" | "akku"): Rig {
  const isAadhaar = variant === "aadhaar";
  const skin = new THREE.MeshStandardMaterial({ color: 0xf0b47e, roughness: 0.55 });
  const skinDark = new THREE.MeshStandardMaterial({ color: 0xe09a5c, roughness: 0.6 });
  const hairMat = new THREE.MeshStandardMaterial({ color: isAadhaar ? 0x2a1a12 : 0x6b4423, roughness: 0.42 });
  const cream = new THREE.MeshPhysicalMaterial({
    color: 0xfdf3d8, roughness: 0.62, sheen: 0.5,
    sheenColor: new THREE.Color(0xffffff),
  });
  const teal = new THREE.MeshStandardMaterial({ color: 0x0e8a7d, roughness: 0.6 });
  const orange = new THREE.MeshStandardMaterial({ color: 0xf97316, roughness: 0.5 });
  const saffron = new THREE.MeshStandardMaterial({ color: 0xffb020, roughness: 0.48 });
  const red = new THREE.MeshStandardMaterial({ color: 0xd92b20, roughness: 0.5 });
  const green = new THREE.MeshStandardMaterial({ color: 0x15803d, roughness: 0.55 });
  const white = new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.55 });
  const polo = new THREE.MeshPhysicalMaterial({
    color: 0xf7c948, roughness: 0.58, sheen: 0.5,
    sheenColor: new THREE.Color(0xfff3c4),
  });
  const shoeBrown = new THREE.MeshStandardMaterial({ color: 0x9a5a2e, roughness: 0.42 });
  const topMat = isAadhaar ? cream : polo;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0, y = 0, z = 0
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  };

  /* legs with hip pivots: teal shorts, skin, socks, sneakers */
  const makeLeg = (side: 1 | -1) => {
    const leg = new THREE.Group();
    leg.position.set(0.105 * side, 0.64, 0);
    const shortsLeg = mesh(new THREE.CylinderGeometry(0.096, 0.09, 0.26, 20), teal, 0, -0.11, 0);
    shortsLeg.scale.set(1, 1, 0.88);
    const shin = mesh(new THREE.CapsuleGeometry(0.056, 0.2, 6, 14), skin, 0, -0.36, 0);
    const sock = mesh(new THREE.CylinderGeometry(0.052, 0.05, 0.07, 14), white, 0, -0.5, 0);
    const sockStripe = mesh(new THREE.TorusGeometry(0.052, 0.008, 8, 18), teal, 0, -0.475, 0);
    sockStripe.rotation.x = Math.PI / 2;
    leg.add(shortsLeg, shin, sock, sockStripe);
    const foot = new THREE.Group();
    foot.position.set(0, -0.575, 0.025);
    if (isAadhaar) {
      const sole = mesh(new THREE.BoxGeometry(0.125, 0.04, 0.24), white, 0, -0.035, 0.02);
      const upper = mesh(new THREE.SphereGeometry(0.068, 18, 14), cream, 0, -0.005, 0.01);
      upper.scale.set(0.92, 0.62, 1.65);
      const toeCap = mesh(new THREE.SphereGeometry(0.055, 16, 12), white, 0, -0.015, 0.095);
      toeCap.scale.set(1, 0.6, 1);
      const swoosh = mesh(new THREE.BoxGeometry(0.012, 0.035, 0.13), green, 0.062 * side, -0.01, 0.01);
      swoosh.rotation.x = -0.35;
      const heel = mesh(new THREE.BoxGeometry(0.11, 0.05, 0.035), orange, 0, -0.01, -0.095);
      foot.add(sole, upper, toeCap, swoosh, heel);
    } else {
      // toddler brown shoes, chunky and rounded
      const sole = mesh(new THREE.BoxGeometry(0.13, 0.035, 0.24), shoeBrown, 0, -0.04, 0.02);
      const upper = mesh(new THREE.SphereGeometry(0.072, 18, 14), shoeBrown, 0, -0.008, 0.015);
      upper.scale.set(0.95, 0.66, 1.6);
      const strap = mesh(new THREE.TorusGeometry(0.055, 0.012, 8, 18), shoeBrown, 0, 0.012, 0.045);
      strap.rotation.x = Math.PI / 2.3;
      strap.scale.set(1, 1, 0.7);
      foot.add(sole, upper, strap);
    }
    leg.add(foot);
    body.add(leg);
    return { leg, foot };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  /* shorts waist + drawstring */
  const waist = mesh(new THREE.CylinderGeometry(0.205, 0.215, 0.22, 28), teal, 0, 0.7, 0);
  waist.scale.set(1.05, 1, 0.82);
  body.add(waist);
  for (const s of [-1, 1] as const) {
    const string = mesh(new THREE.CapsuleGeometry(0.007, 0.045, 4, 8), cream, 0.025 * s, 0.66, 0.165);
    string.rotation.z = 0.25 * s;
    body.add(string);
  }

  /* cream tee (lathe) + red fingerprint decal */
  const teeProfile: Array<[number, number]> = [
    [0.215, 0.76], [0.225, 0.86], [0.22, 0.98], [0.205, 1.08],
    [0.165, 1.15], [0.09, 1.19],
  ];
  const tee = mesh(
    new THREE.LatheGeometry(teeProfile.map(([r, y]) => new THREE.Vector2(r, y)), 40),
    topMat
  );
  tee.scale.set(1.08, 1, 0.84);
  body.add(tee);
  const print = new THREE.Mesh(
    new THREE.PlaneGeometry(0.21, 0.26),
    new THREE.MeshStandardMaterial({
      map: fingerprintTexture(), transparent: true, roughness: 0.6,
      polygonOffset: true, polygonOffsetFactor: -2,
    })
  );
  print.position.set(0, 0.945, 0.2);
  print.rotation.x = -0.06;
  if (isAadhaar) body.add(print);
  if (!isAadhaar) {
    // polo: cream collar, placket, two buttons
    for (const s of [-1, 1] as const) {
      const collar = mesh(new THREE.BoxGeometry(0.11, 0.018, 0.075), cream, 0.062 * s, 1.165, 0.1);
      collar.rotation.set(-0.5, 0.35 * s, -0.42 * s);
      body.add(collar);
    }
    const placket = mesh(new THREE.BoxGeometry(0.045, 0.14, 0.012), polo, 0, 1.075, 0.172);
    placket.rotation.x = -0.1;
    body.add(placket);
    for (const by of [1.115, 1.055]) {
      body.add(mesh(new THREE.SphereGeometry(0.011, 10, 8), cream, 0, by, 0.182));
    }
  }
  body.add(mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.09, 16), skinDark, 0, 1.2, 0));

  /* tricolour scarf: neck ring + flowing tails (the sway part) */
  const scarfMat = new THREE.MeshPhysicalMaterial({
    map: scarfTexture(), roughness: 0.55, sheen: 0.6,
    sheenColor: new THREE.Color(0xffffff), side: THREE.DoubleSide,
  });
  const ring = mesh(new THREE.TorusGeometry(0.112, 0.037, 14, 36), scarfMat, 0, 1.145, 0.01);
  ring.rotation.x = Math.PI / 2.15;
  ring.scale.set(1, 0.9, 1);
  if (isAadhaar) body.add(ring);
  const sway = new THREE.Group();
  sway.position.set(0.1, 1.17, -0.03);
  const tailMats = [orange, white, green];
  tailMats.forEach((mat, i) => {
    const geo = new THREE.PlaneGeometry(0.34, 0.085, 16, 4);
    const pos = geo.attributes.position as THREE.BufferAttribute;
    for (let v = 0; v < pos.count; v++) {
      const px = pos.getX(v);
      pos.setZ(v, Math.sin(px * 14 + i) * 0.02);
      pos.setY(v, pos.getY(v) + Math.sin((px + 0.17) * 6) * 0.018);
    }
    geo.computeVertexNormals();
    const tail = new THREE.Mesh(
      geo,
      new THREE.MeshPhysicalMaterial({
        color: (mat as THREE.MeshStandardMaterial).color,
        roughness: 0.55, sheen: 0.6, side: THREE.DoubleSide,
      })
    );
    tail.position.set(0.19, -0.015 - i * 0.055, -0.02 - i * 0.012);
    tail.rotation.set(0.1, -0.5, -0.16 - i * 0.1);
    sway.add(tail);
  });
  if (isAadhaar) body.add(sway);

  /* arms with shoulder + elbow pivots */
  const makeArm = (side: 1 | -1) => {
    const sh = new THREE.Group();
    sh.position.set(0.25 * side, 1.09, 0.02);
    const sleeve = mesh(new THREE.CapsuleGeometry(0.072, 0.08, 6, 14), topMat, 0, -0.05, 0);
    const upper = mesh(new THREE.CapsuleGeometry(0.05, 0.13, 6, 14), skin, 0, -0.135, 0);
    sh.add(sleeve, upper);
    const el = new THREE.Group();
    el.position.set(0, -0.225, 0);
    const fore = mesh(new THREE.CapsuleGeometry(0.044, 0.13, 6, 14), skin, 0, -0.09, 0);
    const hand = mesh(new THREE.SphereGeometry(0.05, 16, 12), skin, 0, -0.215, 0.004);
    hand.scale.set(0.85, 1.12, 0.55);
    el.add(fore, hand);
    if (side === 1 && isAadhaar) {
      // thumb for the thumbs-up pose
      const thumb = mesh(new THREE.CapsuleGeometry(0.016, 0.045, 4, 10), skin, -0.035, -0.19, 0.02);
      thumb.rotation.z = 0.5;
      el.add(thumb);
    }
    sh.add(el);
    body.add(sh);
    return { sh, el };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  /* head — big and cute like the sheet */
  const head = new THREE.Group();
  head.position.set(0, 1.2, 0);
  head.scale.setScalar(1.13);
  const face = mesh(new THREE.SphereGeometry(0.205, 40, 32), skin, 0, 0.2, 0);
  face.scale.set(0.95, 1.03, 0.97);
  head.add(face);
  for (const s of [-1, 1] as const) {
    head.add(mesh(new THREE.SphereGeometry(0.04, 14, 12), skinDark, 0.175 * s, 0.17, 0));
  }
  // hair cap + fringe bumps under the headband
  const hairCap = mesh(new THREE.SphereGeometry(0.218, 40, 32), hairMat, 0, 0.225, -0.05);
  hairCap.scale.set(0.97, 1.02, 1.0);
  head.add(hairCap);
  for (let i = -2; i <= 2; i++) {
    const fringe = mesh(
      new THREE.SphereGeometry(0.052, 14, 12), hairMat,
      i * 0.062, 0.335 - Math.abs(i) * 0.012, 0.155 - Math.abs(i) * 0.018
    );
    fringe.scale.set(1.1, 0.72, 0.7);
    head.add(fringe);
  }
  if (!isAadhaar) {
    // toddler side-swept fringe, fuller than the Aadhaar kid's
    const sweep = mesh(new THREE.SphereGeometry(0.16, 24, 18), hairMat, -0.045, 0.345, 0.085);
    sweep.scale.set(1.25, 0.62, 0.95);
    sweep.rotation.z = 0.14;
    head.add(sweep);
    for (const s of [-1, 1] as const) {
      const sideHair = mesh(new THREE.CapsuleGeometry(0.05, 0.13, 6, 12), hairMat, 0.185 * s, 0.2, -0.02);
      head.add(sideHair);
    }
    head.scale.setScalar(1.05);
  }
  /* sunrise headband: orange band, red stripe, yellow sun spikes */
  const band = mesh(new THREE.TorusGeometry(0.212, 0.05, 16, 44), orange, 0, 0.285, -0.01);
  band.rotation.x = Math.PI / 2.35;
  band.scale.set(1, 0.94, 1);
  band.visible = isAadhaar;
  head.add(band);
  const stripe = mesh(new THREE.TorusGeometry(0.214, 0.016, 10, 44), red, 0, 0.242, 0.002);
  stripe.rotation.x = Math.PI / 2.35;
  stripe.scale.set(1, 0.94, 1);
  stripe.visible = isAadhaar;
  head.add(stripe);
  for (let i = 0; i < 11; i++) {
    const a = THREE.MathUtils.degToRad(8 + i * 16.4); // arc over the top
    const spike = mesh(
      new THREE.ConeGeometry(0.046, 0.145, 12),
      i % 2 === 0 ? saffron : orange,
      Math.cos(a) * 0.245, 0.225 + Math.sin(a) * 0.245, -0.03
    );
    spike.rotation.z = a - Math.PI / 2;
    spike.scale.set(1, 1, 0.55);
    spike.visible = isAadhaar;
    head.add(spike);
  }
  // eyes — big, glossy
  const makeEye = (side: 1 | -1) => {
    const eye = new THREE.Group();
    eye.position.set(0.072 * side, 0.215, 0.172);
    const whiteE = mesh(
      new THREE.SphereGeometry(0.035, 20, 16),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.22 })
    );
    whiteE.scale.set(1, 1.18, 0.45);
    const iris = mesh(
      new THREE.SphereGeometry(0.019, 16, 14),
      new THREE.MeshStandardMaterial({ color: 0x3a2110, roughness: 0.18 }),
      0, 0.002, 0.014
    );
    iris.scale.set(1, 1.12, 0.5);
    const glint = mesh(
      new THREE.SphereGeometry(0.006, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      0.007, 0.01, 0.024
    );
    const glint2 = mesh(
      new THREE.SphereGeometry(0.0035, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff }),
      -0.006, -0.008, 0.024
    );
    eye.add(whiteE, iris, glint, glint2);
    head.add(eye);
    return eye;
  };
  const eyeL = makeEye(-1);
  const eyeR = makeEye(1);
  const makeBrow = (side: 1 | -1) => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.036, 0, 0),
      new THREE.Vector3(0, 0.018, 0.008),
      new THREE.Vector3(0.036, 0.004, 0)
    );
    const brow = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 10, 0.005, 6),
      new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.6 })
    );
    brow.position.set(0.074 * side, 0.285, 0.172);
    brow.rotation.y = -0.25 * side;
    head.add(brow);
    return brow;
  };
  const browL = makeBrow(-1);
  const browR = makeBrow(1);
  const nose = mesh(new THREE.SphereGeometry(0.018, 12, 10), skinDark, 0, 0.155, 0.19);
  nose.scale.set(0.85, 1.15, 0.9);
  head.add(nose);
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xb23a48, roughness: 0.45 });
  const mouthSmile = mesh(new THREE.TorusGeometry(0.026, 0.009, 10, 24, Math.PI), lipMat, 0, 0.105, 0.178);
  mouthSmile.rotation.set(0.15, 0, Math.PI);
  mouthSmile.scale.set(1.4, 0.9, 0.6);
  head.add(mouthSmile);
  const mouthOpen = mesh(
    new THREE.SphereGeometry(0.026, 18, 14),
    new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.5 }),
    0, 0.09, 0.175
  );
  mouthOpen.scale.set(1.3, 1.05, 0.5);
  mouthOpen.visible = false;
  head.add(mouthOpen);
  const tongue = mesh(
    new THREE.SphereGeometry(0.014, 12, 10),
    new THREE.MeshStandardMaterial({ color: 0xf2789f, roughness: 0.5 }),
    0, 0.072, 0.185
  );
  tongue.scale.set(1.3, 0.6, 0.5);
  head.add(tongue);
  for (const s of [-1, 1] as const) {
    const blush = mesh(
      new THREE.CircleGeometry(0.034, 18),
      new THREE.MeshBasicMaterial({ color: 0xfb8a6a, transparent: true, opacity: 0.55 }),
      0.125 * s, 0.125, 0.152
    );
    blush.rotation.y = 0.55 * s;
    head.add(blush);
  }
  const tears: THREE.Mesh[] = [];
  for (const s of [-1, 1] as const) {
    const tear = mesh(
      new THREE.SphereGeometry(0.013, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, transparent: true, opacity: 0.9 }),
      0.082 * s, 0.16, 0.182
    );
    tear.scale.set(0.8, 1.4, 0.8);
    tear.visible = false;
    head.add(tear);
    tears.push(tear);
  }
  body.add(head);

  return {
    root, body, sway, head,
    shL: armL.sh, shR: armR.sh, elL: armL.el, elR: armR.el,
    legL: legL.leg, legR: legR.leg,
    footL: legL.foot, footR: legR.foot,
    prop: new THREE.Group(), tearBaseY: 0.16,
    eyeL, eyeR, browL, browR, mouthSmile, mouthOpen, tears,
  };
}

/* ---------------- adult models: Police / Doctor / KSEB ---------------- */

function vestTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 512;
  c.height = 512;
  const x = c.getContext("2d")!;
  x.fillStyle = "#f7d117";
  x.fillRect(0, 0, 512, 512);
  // reflective silver bands
  x.fillStyle = "#c8ccd2";
  x.fillRect(0, 310, 512, 38);
  x.fillRect(0, 428, 512, 38);
  x.fillStyle = "rgba(255,255,255,0.55)";
  x.fillRect(0, 312, 512, 10);
  x.fillRect(0, 432, 512, 10);
  // vertical reflective strips near the front edges
  x.fillStyle = "#c8ccd2";
  x.fillRect(66, 0, 22, 512);
  x.fillRect(424, 0, 22, 512);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function billTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 256;
  c.height = 340;
  const x = c.getContext("2d")!;
  x.fillStyle = "#ffffff";
  x.fillRect(0, 0, 256, 340);
  x.fillStyle = "#1d4ed8";
  x.fillRect(0, 0, 256, 44);
  x.fillStyle = "#ffffff";
  x.font = "bold 26px sans-serif";
  x.fillText("KSEB BILL", 62, 32);
  x.fillStyle = "#94a3b8";
  for (let i = 0; i < 9; i++) x.fillRect(24, 78 + i * 26, 208 - (i % 3) * 42, 9);
  x.fillStyle = "#f59e0b";
  x.fillRect(24, 292, 120, 26);
  const tex = new THREE.CanvasTexture(c);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

function buildAdult(variant: "police" | "doctor" | "kseb" | "postman" | "firefighter" | "nurse" | "naadan"): Rig {
  const isPolice = variant === "police";
  const isPostman = variant === "postman";
  const isFire = variant === "firefighter";
  const isNurse = variant === "nurse";
  const isNaadan = variant === "naadan";
  const isDoctor = variant === "doctor";
  const skin = new THREE.MeshStandardMaterial({ color: 0xe8ac72, roughness: 0.55 });
  const skinDark = new THREE.MeshStandardMaterial({ color: 0xd99a63, roughness: 0.6 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x241611, roughness: 0.45 });
  const khaki = new THREE.MeshStandardMaterial({ color: 0xc9a86a, roughness: 0.62 });
  const khakiDark = new THREE.MeshStandardMaterial({ color: 0xa8894f, roughness: 0.65 });
  const navy = new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.6 });
  const teal = new THREE.MeshStandardMaterial({ color: 0x0e7c86, roughness: 0.6 });
  const coatMat = new THREE.MeshPhysicalMaterial({
    color: 0xf8fafc, roughness: 0.55, sheen: 0.4,
    sheenColor: new THREE.Color(0xffffff),
  });
  const brown = new THREE.MeshStandardMaterial({ color: 0x6b3a1e, roughness: 0.5 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45 });
  const gold = new THREE.MeshStandardMaterial({ color: 0xf5b53f, roughness: 0.3, metalness: 0.8 });
  const silver = new THREE.MeshStandardMaterial({ color: 0xc8ccd2, roughness: 0.3, metalness: 0.7 });
  const orangeMat = new THREE.MeshStandardMaterial({ color: 0xf06414, roughness: 0.58 });
  const whiteMat = new THREE.MeshStandardMaterial({ color: 0xf8fafc, roughness: 0.55 });
  const creamMat = new THREE.MeshStandardMaterial({ color: 0xf5ead2, roughness: 0.7 });
  const shirtMat = isPolice || isPostman ? khaki
    : isFire ? orangeMat
    : isNurse || isNaadan ? whiteMat
    : isDoctor ? teal : navy;
  const pantsMat = isPolice || isPostman ? khaki
    : isFire ? orangeMat
    : isNurse ? whiteMat
    : isNaadan ? skinDark
    : navy;
  const sleeveMat = isDoctor ? coatMat : isNaadan ? skin : shirtMat;

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0, y = 0, z = 0
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  };

  /* legs with hip pivots: trousers + black shoes */
  const makeLeg = (side: 1 | -1) => {
    const leg = new THREE.Group();
    leg.position.set(0.105 * side, 0.92, 0);
    const thigh = mesh(new THREE.CylinderGeometry(0.088, 0.072, 0.48, 18), pantsMat, 0, -0.24, 0);
    thigh.scale.set(1, 1, 0.88);
    const shin = mesh(new THREE.CylinderGeometry(0.068, 0.058, 0.42, 18), pantsMat, 0, -0.66, 0);
    shin.scale.set(1, 1, 0.88);
    leg.add(thigh, shin);
    if (isFire) {
      const band = mesh(new THREE.CylinderGeometry(0.064, 0.062, 0.055, 18),
        new THREE.MeshStandardMaterial({ color: 0xd7dde3, roughness: 0.35, metalness: 0.4 }), 0, -0.78, 0);
      band.scale.set(1, 1, 0.88);
      const bandEdge = mesh(new THREE.CylinderGeometry(0.065, 0.063, 0.014, 18),
        new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 }), 0, -0.745, 0);
      bandEdge.scale.set(1, 1, 0.88);
      leg.add(band, bandEdge);
    }
    const foot = new THREE.Group();
    foot.position.set(0, -0.885, 0.03);
    const shoeMat = isNurse ? whiteMat : isNaadan ? brown : black;
    const sole = mesh(new THREE.BoxGeometry(0.115, 0.032, 0.24), shoeMat, 0, -0.028, 0.02);
    const upper = mesh(new THREE.SphereGeometry(0.064, 18, 14), isNaadan ? skin : shoeMat, 0, 0, 0.015);
    upper.scale.set(0.92, 0.62, 1.7);
    foot.add(sole, upper);
    if (isNaadan) {
      const strap = mesh(new THREE.BoxGeometry(0.1, 0.016, 0.05), brown, 0, 0.028, 0.055);
      foot.add(strap);
    }
    leg.add(foot);
    body.add(leg);
    return { leg, foot };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  /* torso (shirt / scrubs) */
  const torsoProfile: Array<[number, number]> = [
    [0.2, 0.9], [0.21, 1.02], [0.215, 1.16], [0.2, 1.28],
    [0.165, 1.36], [0.09, 1.4],
  ];
  const torso = mesh(
    new THREE.LatheGeometry(torsoProfile.map(([r, y]) => new THREE.Vector2(r, y)), 40),
    shirtMat
  );
  torso.scale.set(1.12, 1, 0.84);
  body.add(torso);
  body.add(mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.1, 16), skinDark, 0, 1.42, 0));

  /* belt (nurse/naadan wear none) */
  if (!isNurse && !isNaadan) {
    const belt = mesh(new THREE.TorusGeometry(0.205, 0.028, 10, 40), isPolice || isPostman ? brown : black, 0, 0.93, 0);
    belt.rotation.x = Math.PI / 2;
    belt.scale.set(1.12, 0.84, 1);
    body.add(belt);
    const buckle = mesh(new THREE.BoxGeometry(0.07, 0.05, 0.016), isPolice ? gold : silver, 0, 0.93, 0.178);
    body.add(buckle);
  }

  const sway = new THREE.Group();
  const prop = new THREE.Group();

  if (isPolice) {
    // shirt pockets, name plate, buttons, epaulettes, sleeve badge
    for (const s of [-1, 1] as const) {
      const pocket = mesh(new THREE.BoxGeometry(0.095, 0.11, 0.018), khakiDark, 0.105 * s, 1.13, 0.165);
      pocket.rotation.y = -0.18 * s;
      body.add(pocket);
      const flap = mesh(new THREE.BoxGeometry(0.1, 0.035, 0.02), khaki, 0.105 * s, 1.195, 0.168);
      flap.rotation.y = -0.18 * s;
      body.add(flap);
      const epaulette = mesh(new THREE.BoxGeometry(0.13, 0.018, 0.07), navy, 0.215 * s, 1.365, 0);
      epaulette.rotation.z = -0.16 * s;
      body.add(epaulette);
      body.add(mesh(new THREE.SphereGeometry(0.013, 10, 8), gold, 0.25 * s, 1.385, 0));
    }
    const namePlate = mesh(new THREE.BoxGeometry(0.11, 0.028, 0.012), silver, 0.105, 1.255, 0.172);
    namePlate.rotation.y = -0.18;
    body.add(namePlate);
    for (let i = 0; i < 4; i++) {
      body.add(mesh(new THREE.SphereGeometry(0.009, 8, 6), khakiDark, 0, 1.3 - i * 0.09, 0.182 - i * 0.004));
    }
    const badge = mesh(new THREE.CircleGeometry(0.032, 6), navy, -0.295, 1.24, 0.045);
    badge.rotation.y = -1.15;
    body.add(badge);
    const badgeDot = mesh(new THREE.CircleGeometry(0.016, 12), gold, -0.3, 1.24, 0.048);
    badgeDot.rotation.y = -1.15;
    body.add(badgeDot);
  }

  if (isPostman) {
    // khaki shirt pockets + buttons + khaki epaulettes (sheet look)
    for (const s of [-1, 1] as const) {
      const pocket = mesh(new THREE.BoxGeometry(0.095, 0.11, 0.018), khakiDark, 0.105 * s, 1.13, 0.165);
      pocket.rotation.y = -0.18 * s;
      body.add(pocket);
      const flap = mesh(new THREE.BoxGeometry(0.1, 0.035, 0.02), khaki, 0.105 * s, 1.195, 0.168);
      flap.rotation.y = -0.18 * s;
      body.add(flap);
      const epaulette = mesh(new THREE.BoxGeometry(0.13, 0.018, 0.07), khakiDark, 0.215 * s, 1.365, 0);
      epaulette.rotation.z = -0.16 * s;
      body.add(epaulette);
    }
    for (let i = 0; i < 4; i++) {
      body.add(mesh(new THREE.SphereGeometry(0.009, 8, 6), khakiDark, 0, 1.3 - i * 0.09, 0.182 - i * 0.004));
    }
    /* Red-brown satchel: cross-body strap (right shoulder → left hip)
       + bag with flap and brass buckle. Bag rides the sway group so
       it bounces gently while walking. */
    const leather = new THREE.MeshStandardMaterial({ color: 0x9a3b26, roughness: 0.48 });
    const leatherDark = new THREE.MeshStandardMaterial({ color: 0x6e2a1a, roughness: 0.52 });
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.17, 1.38, 0.1),
      new THREE.Vector3(0.1, 1.22, 0.185),
      new THREE.Vector3(-0.02, 1.08, 0.2),
      new THREE.Vector3(-0.16, 0.95, 0.16),
      new THREE.Vector3(-0.27, 0.86, 0.08),
    ]);
    const strap = new THREE.Mesh(new THREE.TubeGeometry(strapCurve, 32, 0.026, 8), leatherDark);
    strap.scale.set(1, 1, 0.45);
    body.add(strap);
    const strapBack = new THREE.Mesh(
      new THREE.TubeGeometry(
        new THREE.CatmullRomCurve3([
          new THREE.Vector3(0.17, 1.38, -0.08),
          new THREE.Vector3(0.05, 1.15, -0.19),
          new THREE.Vector3(-0.14, 0.97, -0.16),
          new THREE.Vector3(-0.27, 0.86, -0.06),
        ]),
        32, 0.026, 8
      ),
      leatherDark
    );
    strapBack.scale.set(1, 1, 0.45);
    body.add(strapBack);
    sway.position.set(-0.27, 0.86, 0.02);
    const bag = mesh(new THREE.BoxGeometry(0.21, 0.24, 0.1), leather, 0, -0.15, 0);
    bag.rotation.z = 0.05;
    const bagFlap = mesh(new THREE.BoxGeometry(0.215, 0.13, 0.105), leatherDark, 0, -0.075, 0.004);
    bagFlap.rotation.z = 0.05;
    const bagBuckle = mesh(new THREE.BoxGeometry(0.045, 0.06, 0.02), gold, 0, -0.16, 0.058);
    const bagStrapTab = mesh(new THREE.BoxGeometry(0.04, 0.09, 0.016), leatherDark, 0, -0.13, 0.052);
    sway.add(bag, bagFlap, bagBuckle, bagStrapTab);
    body.add(sway);
    /* Cream envelope in hand (prop: hides for two-hand poses) */
    const envelope = new THREE.Group();
    const envMat = new THREE.MeshStandardMaterial({ color: 0xf3e3c2, roughness: 0.75 });
    const envBody = mesh(new THREE.BoxGeometry(0.24, 0.16, 0.012), envMat, 0, 0, 0);
    const envFlap = mesh(new THREE.ConeGeometry(0.085, 0.09, 4), envMat, 0, 0.035, 0.009);
    envFlap.rotation.set(0, Math.PI / 4, Math.PI);
    envFlap.scale.set(1.42, 1, 0.12);
    const stamp = mesh(new THREE.BoxGeometry(0.035, 0.042, 0.004),
      new THREE.MeshStandardMaterial({ color: 0xc2410c, roughness: 0.6 }), 0.088, 0.05, 0.009);
    envelope.add(envBody, envFlap, stamp);
    envelope.position.set(0.3, 1.02, 0.17);
    envelope.rotation.set(-0.1, -0.3, -0.08);
    prop.add(envelope);
    body.add(prop);
  }

  if (isFire) {
    // orange turnout suit: silver/yellow reflective bands + pockets
    const refl = new THREE.MeshStandardMaterial({ color: 0xd7dde3, roughness: 0.35, metalness: 0.4 });
    const reflEdge = new THREE.MeshStandardMaterial({ color: 0xfacc15, roughness: 0.4 });
    for (const y of [1.12, 0.97]) {
      const band = mesh(new THREE.TorusGeometry(0.215, 0.026, 10, 40), refl, 0, y, 0);
      band.rotation.x = Math.PI / 2;
      band.scale.set(1.12, 0.84, 1);
      const edge = mesh(new THREE.TorusGeometry(0.216, 0.008, 8, 40), reflEdge, 0, y + 0.03, 0);
      edge.rotation.x = Math.PI / 2;
      edge.scale.set(1.12, 0.84, 1);
      body.add(band, edge);
    }
    for (const s of [-1, 1] as const) {
      const pocket = mesh(new THREE.BoxGeometry(0.095, 0.11, 0.018),
        new THREE.MeshStandardMaterial({ color: 0xd9540d, roughness: 0.6 }), 0.105 * s, 1.26, 0.16);
      pocket.rotation.y = -0.18 * s;
      body.add(pocket);
    }
    /* Red fire extinguisher prop at the side */
    const ext = new THREE.Group();
    const tank = mesh(new THREE.CylinderGeometry(0.055, 0.055, 0.24, 20),
      new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.3, clearcoat: 0.5 }), 0, 0, 0);
    const tankTop = mesh(new THREE.SphereGeometry(0.055, 20, 12),
      new THREE.MeshPhysicalMaterial({ color: 0xdc2626, roughness: 0.3, clearcoat: 0.5 }), 0, 0.12, 0);
    tankTop.scale.set(1, 0.55, 1);
    const nozzle = mesh(new THREE.CylinderGeometry(0.012, 0.02, 0.07, 10), black, 0.03, 0.17, 0);
    nozzle.rotation.z = -0.5;
    const handle = mesh(new THREE.BoxGeometry(0.09, 0.014, 0.02), silver, 0, 0.185, 0);
    const hose = new THREE.Mesh(
      new THREE.TubeGeometry(new THREE.CatmullRomCurve3([
        new THREE.Vector3(0, 0.16, 0.02),
        new THREE.Vector3(0.07, 0.1, 0.05),
        new THREE.Vector3(0.075, -0.02, 0.045),
      ]), 16, 0.011, 8), black);
    const label = mesh(new THREE.BoxGeometry(0.07, 0.09, 0.006), whiteMat, 0, 0.01, 0.053);
    ext.add(tank, tankTop, nozzle, handle, hose, label);
    ext.position.set(-0.34, 0.78, 0.1);
    ext.rotation.z = 0.06;
    prop.add(ext);
    body.add(prop);
  }

  if (isNurse) {
    // white uniform, teal trim, stethoscope, clipboard prop
    const tealTrim = new THREE.MeshStandardMaterial({ color: 0x0e7c86, roughness: 0.55 });
    for (const s of [-1, 1] as const) {
      const pocketLine = mesh(new THREE.BoxGeometry(0.09, 0.014, 0.012), tealTrim, 0.1 * s, 1.02, 0.172);
      pocketLine.rotation.y = -0.18 * s;
      body.add(pocketLine);
    }
    const tubeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.09, 1.4, 0.06),
      new THREE.Vector3(-0.13, 1.22, 0.15),
      new THREE.Vector3(-0.1, 1.06, 0.185),
      new THREE.Vector3(0.02, 1.0, 0.2),
      new THREE.Vector3(0.11, 1.08, 0.185),
      new THREE.Vector3(0.13, 1.24, 0.15),
      new THREE.Vector3(0.09, 1.4, 0.06),
    ]);
    body.add(new THREE.Mesh(
      new THREE.TubeGeometry(tubeCurve, 40, 0.011, 8),
      new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.45 })
    ));
    const chestPiece = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.018, 20),
      new THREE.MeshStandardMaterial({ color: 0x0e7c86, roughness: 0.35 }), 0.115, 1.13, 0.195);
    chestPiece.rotation.x = Math.PI / 2.3;
    body.add(chestPiece);
    const board = mesh(new THREE.BoxGeometry(0.19, 0.26, 0.014),
      new THREE.MeshStandardMaterial({ color: 0xb8c4cc, roughness: 0.45 }), 0, 0, 0);
    const paper = mesh(new THREE.BoxGeometry(0.165, 0.23, 0.006), whiteMat, 0, -0.005, 0.01);
    const clip = mesh(new THREE.BoxGeometry(0.07, 0.03, 0.02), silver, 0, 0.125, 0.012);
    const crossV = mesh(new THREE.BoxGeometry(0.018, 0.055, 0.004),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }), 0, 0.07, 0.015);
    const crossH = mesh(new THREE.BoxGeometry(0.055, 0.018, 0.004),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }), 0, 0.07, 0.015);
    prop.add(board, paper, clip, crossV, crossH);
    prop.position.set(0.32, 0.95, 0.13);
    prop.rotation.set(-0.1, -0.35, -0.08);
    body.add(prop);
  }

  if (isNaadan) {
    /* Cream mundu folded to the knee (sway part) + front fold + knot */
    const munduProfile: Array<[number, number]> = [
      [0.235, 0.52], [0.23, 0.68], [0.222, 0.84], [0.215, 0.95],
    ];
    const mundu = mesh(
      new THREE.LatheGeometry(munduProfile.map(([r, y]) => new THREE.Vector2(r, y)), 40),
      new THREE.MeshStandardMaterial({ map: munduTexture(), roughness: 0.7 })
    );
    mundu.scale.set(1.12, 1, 0.86);
    sway.add(mundu);
    const fold = mesh(new THREE.BoxGeometry(0.09, 0.42, 0.02), creamMat, 0.02, 0.73, 0.185);
    fold.rotation.x = 0.05;
    sway.add(fold);
    const foldStripe = mesh(new THREE.BoxGeometry(0.012, 0.42, 0.022),
      new THREE.MeshStandardMaterial({ color: 0x6b5a3e, roughness: 0.6 }), 0.055, 0.73, 0.186);
    sway.add(foldStripe);
    body.add(sway);
    /* Towel over the left shoulder with gold border */
    const towel = mesh(new THREE.BoxGeometry(0.13, 0.34, 0.024), creamMat, -0.17, 1.22, 0.1);
    towel.rotation.set(0.06, 0.25, 0.08);
    const towelBack = mesh(new THREE.BoxGeometry(0.13, 0.3, 0.024), creamMat, -0.18, 1.24, -0.1);
    towelBack.rotation.set(-0.06, -0.25, 0.08);
    const towelStripe = mesh(new THREE.BoxGeometry(0.132, 0.03, 0.026), gold, -0.17, 1.08, 0.102);
    towelStripe.rotation.copy(towel.rotation);
    body.add(towel, towelBack, towelStripe);
    /* Gold chain + pendant */
    const chain = mesh(new THREE.TorusGeometry(0.085, 0.008, 8, 32), gold, 0, 1.3, 0.09);
    chain.rotation.x = 0.5;
    const pendant = mesh(new THREE.SphereGeometry(0.026, 16, 12), gold, 0, 1.19, 0.175);
    pendant.scale.set(0.85, 1.2, 0.55);
    body.add(chain, pendant);
  }

  if (variant === "kseb") {
    // yellow reflective vest over the navy shirt
    const vestProfile: Array<[number, number]> = [
      [0.218, 0.94], [0.228, 1.05], [0.232, 1.18], [0.215, 1.3], [0.175, 1.37],
    ];
    const vest = mesh(
      new THREE.LatheGeometry(vestProfile.map(([r, y]) => new THREE.Vector2(r, y)), 40),
      new THREE.MeshStandardMaterial({ map: vestTexture(), roughness: 0.55 })
    );
    vest.scale.set(1.12, 1, 0.85);
    body.add(vest);
    // ID card on the vest
    const idCard = mesh(new THREE.BoxGeometry(0.07, 0.095, 0.01),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }), 0.09, 1.14, 0.2);
    idCard.rotation.y = -0.15;
    body.add(idCard);
    const idStripe = mesh(new THREE.BoxGeometry(0.07, 0.024, 0.012),
      new THREE.MeshStandardMaterial({ color: 0x1d4ed8, roughness: 0.4 }), 0.09, 1.175, 0.201);
    idStripe.rotation.y = -0.15;
    body.add(idStripe);
    // tool pouches on the belt + tool handles
    for (const s of [-1, 1] as const) {
      const pouch = mesh(new THREE.BoxGeometry(0.09, 0.14, 0.07), black, 0.24 * s, 0.83, 0.02);
      pouch.rotation.z = 0.06 * s;
      body.add(pouch);
      const tool1 = mesh(new THREE.CapsuleGeometry(0.013, 0.07, 4, 8),
        new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }), 0.225 * s, 0.95, 0.03);
      const tool2 = mesh(new THREE.CapsuleGeometry(0.013, 0.06, 4, 8),
        new THREE.MeshStandardMaterial({ color: 0xf59e0b, roughness: 0.5 }), 0.26 * s, 0.94, 0.015);
      body.add(tool1, tool2);
    }
    // bill paper in the left hand area (prop: hides for two-hand poses)
    const bill = new THREE.Mesh(
      new THREE.PlaneGeometry(0.17, 0.23),
      new THREE.MeshStandardMaterial({ map: billTexture(), side: THREE.DoubleSide, roughness: 0.7 })
    );
    bill.position.set(-0.36, 1.08, 0.14);
    bill.rotation.set(-0.12, 0.35, 0.14);
    prop.add(bill);
    body.add(prop);
  }

  if (isDoctor) {
    // white coat: open front panels + long skirt of the coat
    const coatProfile: Array<[number, number]> = [
      [0.245, 0.52], [0.24, 0.75], [0.232, 1.0], [0.228, 1.2],
      [0.2, 1.34], [0.13, 1.4],
    ];
    const coat = mesh(
      new THREE.LatheGeometry(
        coatProfile.map(([r, y]) => new THREE.Vector2(r, y)), 40, Math.PI * 0.32, Math.PI * 1.36
      ),
      new THREE.MeshPhysicalMaterial({
        color: 0xf8fafc, roughness: 0.55, sheen: 0.4, side: THREE.DoubleSide,
      })
    );
    coat.scale.set(1.12, 1, 0.86);
    body.add(coat);
    for (const s of [-1, 1] as const) {
      const lapel = mesh(new THREE.BoxGeometry(0.075, 0.3, 0.016), coatMat, 0.115 * s, 1.24, 0.165);
      lapel.rotation.set(-0.08, -0.3 * s, 0.22 * s);
      body.add(lapel);
      const pocket = mesh(new THREE.BoxGeometry(0.1, 0.12, 0.016), coatMat, 0.17 * s, 0.78, 0.145);
      pocket.rotation.y = -0.35 * s;
      body.add(pocket);
    }
    // stethoscope: tube around neck + chest piece
    const tubeCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(-0.09, 1.4, 0.06),
      new THREE.Vector3(-0.13, 1.22, 0.15),
      new THREE.Vector3(-0.1, 1.06, 0.185),
      new THREE.Vector3(0.02, 1.0, 0.2),
      new THREE.Vector3(0.11, 1.08, 0.185),
      new THREE.Vector3(0.13, 1.24, 0.15),
      new THREE.Vector3(0.09, 1.4, 0.06),
    ]);
    const tube = new THREE.Mesh(
      new THREE.TubeGeometry(tubeCurve, 40, 0.011, 8),
      new THREE.MeshStandardMaterial({ color: 0x1e3a5f, roughness: 0.45 })
    );
    body.add(tube);
    const chestPiece = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.018, 20), silver, 0.115, 1.13, 0.195);
    chestPiece.rotation.x = Math.PI / 2.3;
    body.add(chestPiece);
    const idCard = mesh(new THREE.BoxGeometry(0.065, 0.09, 0.01),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.4 }), 0.14, 1.02, 0.185);
    idCard.rotation.y = -0.2;
    body.add(idCard);
    // clipboard prop at the left side
    const board = mesh(new THREE.BoxGeometry(0.19, 0.26, 0.014), brown, 0, 0, 0);
    const paper = mesh(new THREE.BoxGeometry(0.165, 0.23, 0.006),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), 0, -0.005, 0.01);
    const clip = mesh(new THREE.BoxGeometry(0.07, 0.03, 0.02), silver, 0, 0.125, 0.012);
    prop.add(board, paper, clip);
    prop.position.set(-0.34, 0.92, 0.1);
    prop.rotation.set(-0.1, 0.4, 0.12);
    body.add(prop);
  }

  /* arms */
  const makeArm = (side: 1 | -1) => {
    const sh = new THREE.Group();
    sh.position.set(0.245 * side, 1.31, 0.01);
    const sleeve = mesh(new THREE.CapsuleGeometry(0.068, 0.1, 6, 14), sleeveMat, 0, -0.06, 0);
    const upper = mesh(new THREE.CapsuleGeometry(0.05, 0.14, 6, 14),
      isDoctor ? coatMat : isFire ? orangeMat : skin, 0, -0.15, 0);
    sh.add(sleeve, upper);
    if (isFire || isNurse) {
      const cuff = mesh(new THREE.CylinderGeometry(0.056, 0.058, 0.04, 16),
        isFire
          ? new THREE.MeshStandardMaterial({ color: 0xd7dde3, roughness: 0.35, metalness: 0.4 })
          : new THREE.MeshStandardMaterial({ color: 0x0e7c86, roughness: 0.55 }),
        0, -0.13, 0);
      sh.add(cuff);
    }
    const el = new THREE.Group();
    el.position.set(0, -0.26, 0);
    const fore = mesh(new THREE.CapsuleGeometry(0.044, 0.14, 6, 14),
      isFire ? orangeMat : skin, 0, -0.095, 0);
    const hand = mesh(new THREE.SphereGeometry(0.048, 16, 12), isFire ? black : skin, 0, -0.23, 0.004);
    hand.scale.set(0.85, 1.15, 0.55);
    el.add(fore, hand);
    if (isNaadan) {
      const bangle = mesh(new THREE.TorusGeometry(0.05, 0.011, 8, 24), gold, 0, -0.19, 0);
      bangle.rotation.x = Math.PI / 2;
      el.add(bangle);
    }
    if (side === 1) {
      const thumb = mesh(new THREE.CapsuleGeometry(0.015, 0.045, 4, 10), isFire ? black : skin, -0.034, -0.2, 0.02);
      thumb.rotation.z = 0.5;
      el.add(thumb);
    }
    sh.add(el);
    body.add(sh);
    return { sh, el };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  /* head */
  const head = new THREE.Group();
  head.position.set(0, 1.43, 0);
  head.scale.setScalar(1.12);
  const face = mesh(new THREE.SphereGeometry(0.168, 36, 28), skin, 0, 0.125, 0);
  face.scale.set(0.94, 1.08, 0.98);
  head.add(face);
  for (const s of [-1, 1] as const) {
    head.add(mesh(new THREE.SphereGeometry(0.033, 12, 10), skinDark, 0.14 * s, 0.1, 0));
  }
  const hairCap = mesh(new THREE.SphereGeometry(0.18, 36, 28), hairMat, 0, 0.15, -0.045);
  hairCap.scale.set(0.97, 1.05, 1.0);
  head.add(hairCap);
  if (isDoctor) {
    const sweep = mesh(new THREE.SphereGeometry(0.13, 24, 18), hairMat, -0.04, 0.26, 0.06);
    sweep.scale.set(1.25, 0.62, 0.95);
    sweep.rotation.z = 0.13;
    head.add(sweep);
    // short beard along the jaw
    const beard = mesh(new THREE.SphereGeometry(0.14, 28, 20), hairMat, 0, -0.005, 0.035);
    beard.scale.set(0.9, 0.68, 0.88);
    head.add(beard);
    const chinSkin = mesh(new THREE.SphereGeometry(0.105, 24, 18), skin, 0, 0.055, 0.09);
    chinSkin.scale.set(0.95, 0.82, 0.85);
    head.add(chinSkin);
  }
  // mustache (police + KSEB + postman + firefighter + naadan)
  if (!isDoctor && !isNurse) {
    for (const s of [-1, 1] as const) {
      const mo = mesh(new THREE.CapsuleGeometry(0.013, 0.045, 4, 10), hairMat, 0.032 * s, 0.068, 0.152);
      mo.rotation.z = Math.PI / 2.25 * s;
      mo.rotation.y = -0.3 * s;
      head.add(mo);
    }
  }
  if (isNaadan) {
    // beard along the jaw + red tilak
    const beard = mesh(new THREE.SphereGeometry(0.145, 28, 20), hairMat, 0, -0.01, 0.03);
    beard.scale.set(0.92, 0.72, 0.9);
    head.add(beard);
    const chinSkin = mesh(new THREE.SphereGeometry(0.105, 24, 18), skin, 0, 0.055, 0.09);
    chinSkin.scale.set(0.95, 0.82, 0.85);
    head.add(chinSkin);
    const sweep = mesh(new THREE.SphereGeometry(0.14, 24, 18), hairMat, 0, 0.27, 0.03);
    sweep.scale.set(1.05, 0.6, 0.95);
    head.add(sweep);
    const tilak = mesh(new THREE.ConeGeometry(0.011, 0.045, 10),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 }), 0, 0.225, 0.152);
    tilak.rotation.x = 0.25;
    head.add(tilak);
  }
  if (isNurse) {
    // hair bun at the back
    const bun = mesh(new THREE.SphereGeometry(0.085, 20, 16), hairMat, 0, 0.14, -0.14);
    head.add(bun);
    for (const s of [-1, 1] as const) {
      head.add(mesh(new THREE.SphereGeometry(0.009, 8, 6), gold, 0.145 * s, 0.055, 0.01));
    }
  }
  if (isFire) {
    // yellow fire helmet: dome + wide brim + red badge
    const helmetMat = new THREE.MeshPhysicalMaterial({
      color: 0xfacc15, roughness: 0.28, clearcoat: 0.6,
    });
    const dome = mesh(new THREE.SphereGeometry(0.19, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.58), helmetMat, 0, 0.175, -0.01);
    dome.scale.set(0.98, 1.08, 1.04);
    head.add(dome);
    const brim = mesh(new THREE.CylinderGeometry(0.225, 0.235, 0.018, 36), helmetMat, 0, 0.19, -0.015);
    brim.scale.set(1, 1, 1.08);
    head.add(brim);
    const ridge = mesh(new THREE.BoxGeometry(0.05, 0.04, 0.26), helmetMat, 0, 0.36, -0.01);
    head.add(ridge);
    const badge = mesh(new THREE.CylinderGeometry(0.04, 0.04, 0.014, 6),
      new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.4 }), 0, 0.27, 0.165);
    badge.rotation.x = Math.PI / 2 - 0.15;
    head.add(badge);
    const badgeDot = mesh(new THREE.SphereGeometry(0.016, 12, 10), whiteMat, 0, 0.27, 0.175);
    head.add(badgeDot);
  }
  if (isNurse) {
    // white nurse cap with red cross, tilted
    const cap = new THREE.Group();
    const capBody = mesh(new THREE.CylinderGeometry(0.145, 0.16, 0.09, 28, 1, false, -0.4, Math.PI + 0.8), whiteMat, 0, 0, 0);
    capBody.scale.set(1, 1, 0.92);
    cap.add(capBody);
    const capTop = mesh(new THREE.SphereGeometry(0.15, 28, 14), whiteMat, 0, 0.04, 0);
    capTop.scale.set(1, 0.45, 0.92);
    cap.add(capTop);
    const crossMat = new THREE.MeshStandardMaterial({ color: 0xdc2626, roughness: 0.5 });
    const crossV = mesh(new THREE.BoxGeometry(0.02, 0.06, 0.01), crossMat, 0, 0.01, 0.145);
    const crossH = mesh(new THREE.BoxGeometry(0.06, 0.02, 0.01), crossMat, 0, 0.01, 0.145);
    cap.add(crossV, crossH);
    cap.position.set(0, 0.3, 0.01);
    cap.rotation.x = -0.14;
    head.add(cap);
  }
  if (isPolice) {
    // peaked cap: khaki crown, navy band, black peak, gold emblem
    const crown = mesh(new THREE.CylinderGeometry(0.185, 0.165, 0.11, 32), khaki, 0, 0.3, -0.01);
    crown.scale.set(1, 1, 0.96);
    crown.rotation.x = -0.06;
    head.add(crown);
    const capTop = mesh(new THREE.SphereGeometry(0.185, 32, 16), khaki, 0, 0.335, -0.012);
    capTop.scale.set(1, 0.42, 0.96);
    head.add(capTop);
    const band = mesh(new THREE.CylinderGeometry(0.168, 0.166, 0.05, 32), navy, 0, 0.245, -0.008);
    band.scale.set(1, 1, 0.96);
    head.add(band);
    const peak = mesh(new THREE.CylinderGeometry(0.17, 0.17, 0.014, 32, 1, false, -0.7, 1.4), black, 0, 0.222, 0.01);
    peak.scale.set(1, 1, 1.25);
    head.add(peak);
    const emblem = mesh(new THREE.ConeGeometry(0.026, 0.055, 6), gold, 0, 0.27, 0.16);
    emblem.rotation.x = 0.15;
    head.add(emblem);
    head.add(mesh(new THREE.SphereGeometry(0.013, 10, 8), gold, 0, 0.305, 0.158));
  }
  if (isPostman) {
    // peaked cap: khaki crown, black band + peak, round gold badge
    const crown = mesh(new THREE.CylinderGeometry(0.19, 0.168, 0.115, 32), khaki, 0, 0.305, -0.01);
    crown.scale.set(1, 1, 0.96);
    crown.rotation.x = -0.06;
    head.add(crown);
    const capTop = mesh(new THREE.SphereGeometry(0.19, 32, 16), khaki, 0, 0.342, -0.012);
    capTop.scale.set(1, 0.42, 0.96);
    head.add(capTop);
    const band = mesh(new THREE.CylinderGeometry(0.17, 0.168, 0.045, 32), black, 0, 0.248, -0.008);
    band.scale.set(1, 1, 0.96);
    head.add(band);
    const peak = mesh(new THREE.CylinderGeometry(0.172, 0.172, 0.014, 32, 1, false, -0.7, 1.4), black, 0, 0.224, 0.012);
    peak.scale.set(1, 1, 1.28);
    head.add(peak);
    const badge = mesh(new THREE.CylinderGeometry(0.032, 0.032, 0.012, 24), gold, 0, 0.292, 0.162);
    badge.rotation.x = Math.PI / 2 - 0.1;
    head.add(badge);
  }
  if (variant === "kseb") {
    // blue safety helmet: dome + brim + ridge
    const helmetMat = new THREE.MeshPhysicalMaterial({
      color: 0x1d6fd1, roughness: 0.28, clearcoat: 0.6,
    });
    const dome = mesh(new THREE.SphereGeometry(0.185, 36, 24, 0, Math.PI * 2, 0, Math.PI * 0.55), helmetMat, 0, 0.17, -0.01);
    dome.scale.set(0.98, 1.05, 1.02);
    head.add(dome);
    const brim = mesh(new THREE.CylinderGeometry(0.205, 0.21, 0.016, 36), helmetMat, 0, 0.185, -0.005);
    brim.scale.set(1, 1, 1.04);
    head.add(brim);
    const ridge = mesh(new THREE.BoxGeometry(0.045, 0.035, 0.24), helmetMat, 0, 0.345, -0.01);
    head.add(ridge);
  }
  // eyes
  const makeEye = (side: 1 | -1) => {
    const eye = new THREE.Group();
    eye.position.set(0.06 * side, 0.145, 0.145);
    const whiteE = mesh(new THREE.SphereGeometry(0.027, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }));
    whiteE.scale.set(1, 1.2, 0.45);
    const iris = mesh(new THREE.SphereGeometry(0.0145, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0x2b1a10, roughness: 0.2 }), 0, 0.002, 0.011);
    iris.scale.set(1, 1.15, 0.5);
    const glint = mesh(new THREE.SphereGeometry(0.0045, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff }), 0.005, 0.008, 0.019);
    eye.add(whiteE, iris, glint);
    head.add(eye);
    return eye;
  };
  const eyeL = makeEye(-1);
  const eyeR = makeEye(1);
  if (isDoctor) {
    // round glasses
    for (const s of [-1, 1] as const) {
      const lens = mesh(new THREE.TorusGeometry(0.042, 0.0045, 8, 28), black, 0.06 * s, 0.145, 0.158);
      head.add(lens);
      const temple = mesh(new THREE.CapsuleGeometry(0.0035, 0.11, 4, 6), black, 0.125 * s, 0.16, 0.08);
      temple.rotation.x = Math.PI / 2.1;
      head.add(temple);
    }
    const bridge = mesh(new THREE.CapsuleGeometry(0.0035, 0.03, 4, 6), black, 0, 0.155, 0.16);
    bridge.rotation.z = Math.PI / 2;
    head.add(bridge);
  }
  const makeBrow = (side: 1 | -1) => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.03, 0, 0),
      new THREE.Vector3(0, 0.013, 0.006),
      new THREE.Vector3(0.03, 0.002, 0)
    );
    const brow = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 10, 0.005, 6),
      new THREE.MeshStandardMaterial({ color: 0x241611, roughness: 0.6 })
    );
    brow.position.set(0.061 * side, 0.2, 0.148);
    brow.rotation.y = -0.25 * side;
    head.add(brow);
    return brow;
  };
  const browL = makeBrow(-1);
  const browR = makeBrow(1);
  const nose = mesh(new THREE.SphereGeometry(0.016, 12, 10), skinDark, 0, 0.095, 0.16);
  nose.scale.set(0.8, 1.25, 0.9);
  head.add(nose);
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xa84a3a, roughness: 0.5 });
  const mouthSmile = mesh(new THREE.TorusGeometry(0.021, 0.0075, 10, 24, Math.PI), lipMat, 0, 0.048, 0.15);
  mouthSmile.rotation.set(0.15, 0, Math.PI);
  mouthSmile.scale.set(1.35, 0.85, 0.6);
  head.add(mouthSmile);
  const mouthOpen = mesh(new THREE.SphereGeometry(0.02, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.5 }), 0, 0.04, 0.148);
  mouthOpen.scale.set(1.25, 0.95, 0.5);
  mouthOpen.visible = false;
  head.add(mouthOpen);
  for (const s of [-1, 1] as const) {
    const blush = mesh(new THREE.CircleGeometry(0.024, 18),
      new THREE.MeshBasicMaterial({ color: 0xf49a8a, transparent: true, opacity: 0.4 }),
      0.1 * s, 0.075, 0.128);
    blush.rotation.y = 0.55 * s;
    head.add(blush);
  }
  const tears: THREE.Mesh[] = [];
  for (const s of [-1, 1] as const) {
    const tear = mesh(new THREE.SphereGeometry(0.011, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, transparent: true, opacity: 0.9 }),
      0.068 * s, 0.095, 0.152);
    tear.scale.set(0.8, 1.4, 0.8);
    tear.visible = false;
    head.add(tear);
    tears.push(tear);
  }
  body.add(head);

  return {
    root, body, sway, head,
    shL: armL.sh, shR: armR.sh, elL: armL.el, elR: armR.el,
    legL: legL.leg, legR: legR.leg,
    footL: legL.foot, footR: legR.foot,
    prop, tearBaseY: 0.095,
    eyeL, eyeR, browL, browR, mouthSmile, mouthOpen, tears,
  };
}

/* ---------------- Farmer + Student models ---------------- */

function munduTexture(): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 1024;
  const x = c.getContext("2d")!;
  const grad = x.createLinearGradient(0, 0, 0, 1024);
  grad.addColorStop(0, "#fdf6e0");
  grad.addColorStop(1, "#f3e5c0");
  x.fillStyle = grad;
  x.fillRect(0, 0, 1024, 1024);
  for (let i = 0; i < 24; i++) {
    const px = i * 43;
    const g = x.createLinearGradient(px, 0, px + 43, 0);
    g.addColorStop(0, "rgba(160,130,70,0.20)");
    g.addColorStop(0.5, "rgba(255,255,255,0.10)");
    g.addColorStop(1, "rgba(160,130,70,0.20)");
    x.fillStyle = g;
    x.fillRect(px, 0, 43, 1024);
  }
  // gold kasavu border at hem + one vertical stripe (front fold)
  x.fillStyle = "#d9a521";
  x.fillRect(0, 946, 1024, 44);
  x.fillStyle = "#f2c94c";
  x.fillRect(0, 936, 1024, 10);
  x.fillRect(0, 996, 1024, 8);
  x.fillStyle = "#d9a521";
  x.fillRect(700, 0, 26, 1024);
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

function pleatTexture(base: string, dark: string, light: string): THREE.CanvasTexture {
  const c = document.createElement("canvas");
  c.width = 1024;
  c.height = 512;
  const x = c.getContext("2d")!;
  x.fillStyle = base;
  x.fillRect(0, 0, 1024, 512);
  for (let i = 0; i < 28; i++) {
    const px = i * 37;
    const g = x.createLinearGradient(px, 0, px + 37, 0);
    g.addColorStop(0, dark);
    g.addColorStop(0.45, light);
    g.addColorStop(1, dark);
    x.fillStyle = g;
    x.fillRect(px, 0, 37, 512);
  }
  const tex = new THREE.CanvasTexture(c);
  tex.wrapS = THREE.RepeatWrapping;
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

/** Shared face builder for Farmer/Student (eyes, brows, nose, mouth). */
function addFace(
  head: THREE.Group,
  skinDark: THREE.Material,
  opts: { blush?: number; lashes?: boolean } = {}
) {
  const mesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0, y = 0, z = 0
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  };
  const makeEye = (side: 1 | -1) => {
    const eye = new THREE.Group();
    eye.position.set(0.06 * side, 0.145, 0.145);
    const whiteE = mesh(new THREE.SphereGeometry(0.027, 18, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.25 }));
    whiteE.scale.set(1, 1.2, 0.45);
    const iris = mesh(new THREE.SphereGeometry(0.0145, 14, 12),
      new THREE.MeshStandardMaterial({ color: 0x2b1a10, roughness: 0.2 }), 0, 0.002, 0.011);
    iris.scale.set(1, 1.15, 0.5);
    const glint = mesh(new THREE.SphereGeometry(0.0045, 8, 6),
      new THREE.MeshBasicMaterial({ color: 0xffffff }), 0.005, 0.008, 0.019);
    eye.add(whiteE, iris, glint);
    if (opts.lashes) {
      const lash = mesh(new THREE.CapsuleGeometry(0.0035, 0.02, 4, 6),
        new THREE.MeshStandardMaterial({ color: 0x241611, roughness: 0.6 }),
        0.026 * side, 0.024, 0.012);
      lash.rotation.z = -0.7 * side;
      eye.add(lash);
    }
    head.add(eye);
    return eye;
  };
  const eyeL = makeEye(-1);
  const eyeR = makeEye(1);
  const makeBrow = (side: 1 | -1) => {
    const curve = new THREE.QuadraticBezierCurve3(
      new THREE.Vector3(-0.03, 0, 0),
      new THREE.Vector3(0, 0.013, 0.006),
      new THREE.Vector3(0.03, 0.002, 0)
    );
    const brow = new THREE.Mesh(
      new THREE.TubeGeometry(curve, 10, 0.0045, 6),
      new THREE.MeshStandardMaterial({ color: 0x241611, roughness: 0.6 })
    );
    brow.position.set(0.061 * side, 0.2, 0.148);
    brow.rotation.y = -0.25 * side;
    head.add(brow);
    return brow;
  };
  const browL = makeBrow(-1);
  const browR = makeBrow(1);
  const nose = mesh(new THREE.SphereGeometry(0.016, 12, 10), skinDark, 0, 0.095, 0.16);
  nose.scale.set(0.8, 1.25, 0.9);
  head.add(nose);
  const lipMat = new THREE.MeshStandardMaterial({ color: 0xa84a3a, roughness: 0.5 });
  const mouthSmile = mesh(new THREE.TorusGeometry(0.021, 0.0075, 10, 24, Math.PI), lipMat, 0, 0.05, 0.149);
  mouthSmile.rotation.set(0.15, 0, Math.PI);
  mouthSmile.scale.set(1.35, 0.85, 0.6);
  head.add(mouthSmile);
  const mouthOpen = mesh(new THREE.SphereGeometry(0.02, 16, 12),
    new THREE.MeshStandardMaterial({ color: 0x7c2d12, roughness: 0.5 }), 0, 0.042, 0.147);
  mouthOpen.scale.set(1.25, 0.95, 0.5);
  mouthOpen.visible = false;
  head.add(mouthOpen);
  for (const s of [-1, 1] as const) {
    const blush = mesh(new THREE.CircleGeometry(0.026, 18),
      new THREE.MeshBasicMaterial({
        color: 0xf49a8a, transparent: true, opacity: opts.blush ?? 0.45,
      }),
      0.1 * s, 0.075, 0.128);
    blush.rotation.y = 0.55 * s;
    head.add(blush);
  }
  const tears: THREE.Mesh[] = [];
  for (const s of [-1, 1] as const) {
    const tear = mesh(new THREE.SphereGeometry(0.011, 10, 8),
      new THREE.MeshStandardMaterial({ color: 0x38bdf8, roughness: 0.15, transparent: true, opacity: 0.9 }),
      0.068 * s, 0.095, 0.152);
    tear.scale.set(0.8, 1.4, 0.8);
    tear.visible = false;
    head.add(tear);
    tears.push(tear);
  }
  return { eyeL, eyeR, browL, browR, mouthSmile, mouthOpen, tears };
}

function buildFarmer(): Rig {
  const skin = new THREE.MeshStandardMaterial({ color: 0xe0a068, roughness: 0.55 });
  const skinDark = new THREE.MeshStandardMaterial({ color: 0xc9854f, roughness: 0.6 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x241611, roughness: 0.5 });
  const green = new THREE.MeshStandardMaterial({ color: 0x3d9b35, roughness: 0.6 });
  const greenDark = new THREE.MeshStandardMaterial({ color: 0x2c7a28, roughness: 0.62 });
  const cream = new THREE.MeshStandardMaterial({ color: 0xfdf3d8, roughness: 0.65 });
  const straw = new THREE.MeshStandardMaterial({ color: 0xd9a94f, roughness: 0.8 });
  const brown = new THREE.MeshStandardMaterial({ color: 0x7a4a26, roughness: 0.6 });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0, y = 0, z = 0
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  };

  /* legs: skin + sandals under the mundu */
  const makeLeg = (side: 1 | -1) => {
    const leg = new THREE.Group();
    leg.position.set(0.105 * side, 0.62, 0);
    const shin = mesh(new THREE.CapsuleGeometry(0.055, 0.34, 6, 14), skin, 0, -0.26, 0);
    leg.add(shin);
    const foot = new THREE.Group();
    foot.position.set(0, -0.565, 0.03);
    const sole = mesh(new THREE.BoxGeometry(0.11, 0.022, 0.24), brown, 0, -0.04, 0.02);
    const toes = mesh(new THREE.SphereGeometry(0.045, 14, 10), skin, 0, -0.018, 0.06);
    toes.scale.set(0.95, 0.55, 1.5);
    const strap = mesh(new THREE.TorusGeometry(0.042, 0.009, 8, 18), brown, 0, -0.005, 0.035);
    strap.rotation.x = Math.PI / 2.4;
    foot.add(sole, toes, strap);
    leg.add(foot);
    body.add(leg);
    return { leg, foot };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  /* mundu — cream lathe with gold kasavu border (the sway part) */
  const sway = new THREE.Group();
  const munduProfile: Array<[number, number]> = [
    [0.27, 0.14], [0.265, 0.3], [0.25, 0.55], [0.23, 0.8], [0.215, 0.95],
  ];
  const mundu = mesh(
    new THREE.LatheGeometry(munduProfile.map(([r, y]) => new THREE.Vector2(r, y)), 44),
    new THREE.MeshPhysicalMaterial({
      map: munduTexture(), roughness: 0.62, sheen: 0.4,
      sheenColor: new THREE.Color(0xfff3c4),
    })
  );
  mundu.scale.set(1.05, 1, 0.86);
  sway.add(mundu);
  body.add(sway);

  /* green shirt torso */
  const torsoProfile: Array<[number, number]> = [
    [0.215, 0.9], [0.225, 1.04], [0.22, 1.18], [0.2, 1.3],
    [0.165, 1.37], [0.09, 1.41],
  ];
  const torso = mesh(
    new THREE.LatheGeometry(torsoProfile.map(([r, y]) => new THREE.Vector2(r, y)), 40),
    green
  );
  torso.scale.set(1.12, 1, 0.84);
  body.add(torso);
  body.add(mesh(new THREE.CylinderGeometry(0.045, 0.055, 0.1, 16), skinDark, 0, 1.43, 0));
  const pocket = mesh(new THREE.BoxGeometry(0.09, 0.1, 0.016), greenDark, 0.11, 1.16, 0.168);
  pocket.rotation.y = -0.18;
  body.add(pocket);
  for (let i = 0; i < 4; i++) {
    body.add(mesh(new THREE.SphereGeometry(0.009, 8, 6), greenDark, 0, 1.32 - i * 0.1, 0.185 - i * 0.005));
  }
  /* towel over the right shoulder */
  const towelGeo = new THREE.PlaneGeometry(0.13, 0.52, 6, 14);
  const tp = towelGeo.attributes.position as THREE.BufferAttribute;
  for (let i = 0; i < tp.count; i++) {
    tp.setZ(i, Math.sin(tp.getX(i) * 30) * 0.008);
  }
  towelGeo.computeVertexNormals();
  const towelMat = new THREE.MeshStandardMaterial({
    map: munduTexture(), side: THREE.DoubleSide, roughness: 0.7,
  });
  const towelFront = new THREE.Mesh(towelGeo, towelMat);
  towelFront.position.set(0.185, 1.12, 0.135);
  towelFront.rotation.set(0.06, -0.25, 0.05);
  body.add(towelFront);
  const towelBack = new THREE.Mesh(towelGeo, towelMat);
  towelBack.position.set(0.185, 1.1, -0.135);
  towelBack.rotation.set(-0.06, Math.PI + 0.25, -0.05);
  body.add(towelBack);
  const towelTop = mesh(new THREE.BoxGeometry(0.14, 0.03, 0.3), cream, 0.19, 1.385, 0);
  towelTop.rotation.z = -0.18;
  body.add(towelTop);

  /* arms */
  const makeArm = (side: 1 | -1) => {
    const sh = new THREE.Group();
    sh.position.set(0.25 * side, 1.32, 0.01);
    const sleeve = mesh(new THREE.CapsuleGeometry(0.07, 0.11, 6, 14), green, 0, -0.065, 0);
    const cuff = mesh(new THREE.TorusGeometry(0.062, 0.012, 8, 20), greenDark, 0, -0.145, 0);
    cuff.rotation.x = Math.PI / 2;
    const upper = mesh(new THREE.CapsuleGeometry(0.052, 0.13, 6, 14), skin, 0, -0.17, 0);
    sh.add(sleeve, cuff, upper);
    const el = new THREE.Group();
    el.position.set(0, -0.27, 0);
    const fore = mesh(new THREE.CapsuleGeometry(0.046, 0.14, 6, 14), skin, 0, -0.095, 0);
    const hand = mesh(new THREE.SphereGeometry(0.049, 16, 12), skin, 0, -0.23, 0.004);
    hand.scale.set(0.85, 1.15, 0.55);
    el.add(fore, hand);
    if (side === 1) {
      const thumb = mesh(new THREE.CapsuleGeometry(0.015, 0.045, 4, 10), skin, -0.034, -0.2, 0.02);
      thumb.rotation.z = 0.5;
      el.add(thumb);
    }
    sh.add(el);
    body.add(sh);
    return { sh, el };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  /* banana bunch prop at the left side */
  const prop = new THREE.Group();
  const bananaMat = new THREE.MeshStandardMaterial({ color: 0xf7d117, roughness: 0.45 });
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2;
    const banana = mesh(new THREE.CapsuleGeometry(0.026, 0.15, 6, 10), bananaMat,
      Math.cos(a) * 0.05, -0.1, Math.sin(a) * 0.05);
    banana.rotation.set(Math.sin(a) * 0.35, 0, Math.cos(a) * 0.35);
    prop.add(banana);
  }
  prop.add(mesh(new THREE.CylinderGeometry(0.018, 0.024, 0.06, 10),
    new THREE.MeshStandardMaterial({ color: 0x5a7a2a, roughness: 0.7 }), 0, 0.02, 0));
  prop.position.set(-0.35, 0.8, 0.08);
  prop.scale.setScalar(1.45);
  body.add(prop);

  /* head + straw hat + mustache */
  const head = new THREE.Group();
  head.position.set(0, 1.44, 0);
  head.scale.setScalar(1.12);
  const face = mesh(new THREE.SphereGeometry(0.168, 36, 28), skin, 0, 0.125, 0);
  face.scale.set(0.96, 1.06, 0.98);
  head.add(face);
  for (const s of [-1, 1] as const) {
    head.add(mesh(new THREE.SphereGeometry(0.033, 12, 10), skinDark, 0.14 * s, 0.1, 0));
    const mo = mesh(new THREE.CapsuleGeometry(0.013, 0.045, 4, 10), hairMat, 0.032 * s, 0.068, 0.152);
    mo.rotation.z = (Math.PI / 2.25) * s;
    mo.rotation.y = -0.3 * s;
    head.add(mo);
  }
  const hairCap = mesh(new THREE.SphereGeometry(0.178, 36, 28), hairMat, 0, 0.15, -0.05);
  hairCap.scale.set(0.97, 1.02, 1.0);
  head.add(hairCap);
  const brim = mesh(new THREE.CylinderGeometry(0.27, 0.285, 0.018, 40), straw, 0, 0.235, -0.01);
  brim.rotation.x = 0.05;
  head.add(brim);
  const crown = mesh(new THREE.CylinderGeometry(0.145, 0.17, 0.13, 32), straw, 0, 0.3, -0.012);
  head.add(crown);
  const crownTop = mesh(new THREE.SphereGeometry(0.145, 32, 16), straw, 0, 0.355, -0.012);
  crownTop.scale.set(1, 0.45, 1);
  head.add(crownTop);
  const hatBand = mesh(new THREE.TorusGeometry(0.168, 0.014, 8, 36), brown, 0, 0.245, -0.01);
  hatBand.rotation.x = Math.PI / 2;
  head.add(hatBand);
  const faceParts = addFace(head, skinDark);
  body.add(head);

  return {
    root, body, sway, head,
    shL: armL.sh, shR: armR.sh, elL: armL.el, elR: armR.el,
    legL: legL.leg, legR: legR.leg,
    footL: legL.foot, footR: legR.foot,
    prop, tearBaseY: 0.095,
    ...faceParts,
  };
}

function buildStudent(): Rig {
  const skin = new THREE.MeshStandardMaterial({ color: 0xf2c294, roughness: 0.55 });
  const skinDark = new THREE.MeshStandardMaterial({ color: 0xe0a068, roughness: 0.6 });
  const hairMat = new THREE.MeshStandardMaterial({ color: 0x2a1a12, roughness: 0.45 });
  const white = new THREE.MeshPhysicalMaterial({
    color: 0xffffff, roughness: 0.58, sheen: 0.4,
    sheenColor: new THREE.Color(0xffffff),
  });
  const red = new THREE.MeshStandardMaterial({ color: 0xc81e2b, roughness: 0.5 });
  const navy = new THREE.MeshStandardMaterial({ color: 0x1e3a6e, roughness: 0.6 });
  const black = new THREE.MeshStandardMaterial({ color: 0x1f2937, roughness: 0.4 });

  const root = new THREE.Group();
  const body = new THREE.Group();
  root.add(body);
  const mesh = (
    geo: THREE.BufferGeometry,
    mat: THREE.Material,
    x = 0, y = 0, z = 0
  ) => {
    const m = new THREE.Mesh(geo, mat);
    m.position.set(x, y, z);
    return m;
  };

  /* legs: skin, white socks, black school shoes */
  const makeLeg = (side: 1 | -1) => {
    const leg = new THREE.Group();
    leg.position.set(0.1 * side, 0.66, 0);
    const thigh = mesh(new THREE.CapsuleGeometry(0.06, 0.2, 6, 14), skin, 0, -0.16, 0);
    const shin = mesh(new THREE.CapsuleGeometry(0.05, 0.18, 6, 14), skin, 0, -0.42, 0);
    const sock = mesh(new THREE.CylinderGeometry(0.054, 0.052, 0.1, 14),
      new THREE.MeshStandardMaterial({ color: 0xffffff, roughness: 0.7 }), 0, -0.545, 0);
    leg.add(thigh, shin, sock);
    const foot = new THREE.Group();
    foot.position.set(0, -0.615, 0.025);
    const sole = mesh(new THREE.BoxGeometry(0.11, 0.03, 0.23), black, 0, -0.03, 0.02);
    const upper = mesh(new THREE.SphereGeometry(0.062, 18, 14), black, 0, -0.002, 0.015);
    upper.scale.set(0.92, 0.62, 1.65);
    const strap = mesh(new THREE.TorusGeometry(0.05, 0.01, 8, 18), black, 0, 0.018, 0.03);
    strap.rotation.x = Math.PI / 2.3;
    foot.add(sole, upper, strap);
    leg.add(foot);
    body.add(leg);
    return { leg, foot };
  };
  const legL = makeLeg(-1);
  const legR = makeLeg(1);

  /* navy pleated skirt (sway part) */
  const sway = new THREE.Group();
  const skirtProfile: Array<[number, number]> = [
    [0.3, 0.42], [0.285, 0.55], [0.25, 0.72], [0.215, 0.86], [0.2, 0.92],
  ];
  const skirt = mesh(
    new THREE.LatheGeometry(skirtProfile.map(([r, y]) => new THREE.Vector2(r, y)), 44),
    new THREE.MeshPhysicalMaterial({
      map: pleatTexture("#24477e", "rgba(8,20,50,0.45)", "rgba(147,197,253,0.16)"),
      roughness: 0.6, sheen: 0.4,
    })
  );
  skirt.scale.set(1.05, 1, 0.88);
  sway.add(skirt);
  body.add(sway);

  /* white shirt torso + red tie */
  const torsoProfile: Array<[number, number]> = [
    [0.2, 0.88], [0.205, 1.0], [0.2, 1.14], [0.18, 1.26],
    [0.14, 1.33], [0.08, 1.37],
  ];
  const torso = mesh(
    new THREE.LatheGeometry(torsoProfile.map(([r, y]) => new THREE.Vector2(r, y)), 40),
    white
  );
  torso.scale.set(1.1, 1, 0.84);
  body.add(torso);
  body.add(mesh(new THREE.CylinderGeometry(0.042, 0.052, 0.09, 16), skinDark, 0, 1.39, 0));
  const tieKnot = mesh(new THREE.BoxGeometry(0.045, 0.05, 0.02), red, 0, 1.32, 0.155);
  body.add(tieKnot);
  const tie = mesh(new THREE.BoxGeometry(0.055, 0.3, 0.014), red, 0, 1.14, 0.172);
  tie.rotation.x = -0.05;
  body.add(tie);
  const tieTip = mesh(new THREE.ConeGeometry(0.04, 0.07, 4), red, 0, 0.965, 0.175);
  tieTip.rotation.set(Math.PI, Math.PI / 4, 0);
  tieTip.scale.set(1, 1, 0.35);
  body.add(tieTip);
  for (const s of [-1, 1] as const) {
    const collar = mesh(new THREE.BoxGeometry(0.09, 0.016, 0.06), white, 0.055 * s, 1.345, 0.1);
    collar.rotation.set(-0.45, 0.3 * s, -0.4 * s);
    body.add(collar);
  }

  /* red backpack + straps */
  const pack = mesh(new THREE.SphereGeometry(0.21, 28, 22), red, 0, 1.08, -0.2);
  pack.scale.set(1.05, 1.25, 0.72);
  body.add(pack);
  const packPocket = mesh(new THREE.SphereGeometry(0.13, 22, 18),
    new THREE.MeshStandardMaterial({ color: 0xa81524, roughness: 0.55 }), 0, 0.98, -0.32);
  packPocket.scale.set(1.1, 1.1, 0.6);
  body.add(packPocket);
  for (const s of [-1, 1] as const) {
    const strapCurve = new THREE.CatmullRomCurve3([
      new THREE.Vector3(0.13 * s, 1.34, -0.08),
      new THREE.Vector3(0.17 * s, 1.28, 0.08),
      new THREE.Vector3(0.17 * s, 1.05, 0.14),
      new THREE.Vector3(0.15 * s, 0.92, 0.05),
    ]);
    body.add(new THREE.Mesh(new THREE.TubeGeometry(strapCurve, 20, 0.026, 8), red));
  }

  /* arms */
  const makeArm = (side: 1 | -1) => {
    const sh = new THREE.Group();
    sh.position.set(0.225 * side, 1.27, 0.01);
    const sleeve = mesh(new THREE.CapsuleGeometry(0.064, 0.09, 6, 14), white, 0, -0.055, 0);
    const upper = mesh(new THREE.CapsuleGeometry(0.047, 0.12, 6, 14), skin, 0, -0.14, 0);
    sh.add(sleeve, upper);
    const el = new THREE.Group();
    el.position.set(0, -0.24, 0);
    const fore = mesh(new THREE.CapsuleGeometry(0.042, 0.13, 6, 14), skin, 0, -0.09, 0);
    const hand = mesh(new THREE.SphereGeometry(0.046, 16, 12), skin, 0, -0.215, 0.004);
    hand.scale.set(0.85, 1.15, 0.55);
    el.add(fore, hand);
    if (side === 1) {
      const thumb = mesh(new THREE.CapsuleGeometry(0.014, 0.042, 4, 10), skin, -0.032, -0.19, 0.02);
      thumb.rotation.z = 0.5;
      el.add(thumb);
    }
    sh.add(el);
    body.add(sh);
    return { sh, el };
  };
  const armL = makeArm(-1);
  const armR = makeArm(1);

  /* books prop held at the front-left */
  const prop = new THREE.Group();
  const bookCols = [0x0e7c86, 0xf7c948, 0x1e3a6e];
  bookCols.forEach((col, i) => {
    const book = mesh(new THREE.BoxGeometry(0.2 - i * 0.015, 0.045, 0.15),
      new THREE.MeshStandardMaterial({ color: col, roughness: 0.55 }), 0, i * 0.047, 0);
    book.rotation.y = (i - 1) * 0.09;
    prop.add(book);
    const pages = mesh(new THREE.BoxGeometry(0.185 - i * 0.015, 0.036, 0.14),
      new THREE.MeshStandardMaterial({ color: 0xfffaf0, roughness: 0.8 }), 0.006, i * 0.047, 0);
    pages.rotation.y = (i - 1) * 0.09;
    prop.add(pages);
  });
  prop.position.set(-0.24, 0.92, 0.17);
  prop.rotation.set(-0.15, 0.3, 0.06);
  body.add(prop);

  /* head: centre-part hair, two braids with red ribbons */
  const head = new THREE.Group();
  head.position.set(0, 1.4, 0);
  head.scale.setScalar(1.14);
  const face = mesh(new THREE.SphereGeometry(0.165, 36, 28), skin, 0, 0.125, 0);
  face.scale.set(0.94, 1.07, 0.98);
  head.add(face);
  for (const s of [-1, 1] as const) {
    head.add(mesh(new THREE.SphereGeometry(0.032, 12, 10), skinDark, 0.138 * s, 0.1, 0));
  }
  const hairCap = mesh(new THREE.SphereGeometry(0.18, 36, 28), hairMat, 0, 0.155, -0.048);
  hairCap.scale.set(0.97, 1.05, 1.0);
  head.add(hairCap);
  for (const s of [-1, 1] as const) {
    const sweep = mesh(new THREE.SphereGeometry(0.105, 22, 16), hairMat, 0.07 * s, 0.245, 0.055);
    sweep.scale.set(1.15, 0.6, 0.95);
    sweep.rotation.z = -0.18 * s;
    head.add(sweep);
    // braid: chain of beads down the front side + red ribbons
    for (let i = 0; i < 7; i++) {
      const bead = mesh(new THREE.SphereGeometry(0.037 - i * 0.0022, 14, 12), hairMat,
        (0.155 + Math.sin(i * 1.4) * 0.012) * s, 0.1 - i * 0.052, 0.045 + i * 0.006);
      bead.scale.set(0.9, 1.15, 0.9);
      head.add(bead);
    }
    for (const ry of [0.16, -0.19]) {
      const ribbon = mesh(new THREE.ConeGeometry(0.028, 0.055, 4), red, 0.175 * s, ry, 0.05);
      ribbon.rotation.set(0, Math.PI / 4, 1.2 * s);
      ribbon.scale.set(1, 1, 0.45);
      head.add(ribbon);
      const ribbon2 = mesh(new THREE.ConeGeometry(0.028, 0.055, 4), red, 0.14 * s, ry - 0.02, 0.055);
      ribbon2.rotation.set(0, Math.PI / 4, -0.5 * s);
      ribbon2.scale.set(1, 1, 0.45);
      head.add(ribbon2);
    }
  }
  const faceParts = addFace(head, skinDark, { blush: 0.6, lashes: true });
  body.add(head);

  return {
    root, body, sway, head,
    shL: armL.sh, shR: armR.sh, elL: armL.el, elR: armR.el,
    legL: legL.leg, legR: legR.leg,
    footL: legL.foot, footR: legR.foot,
    prop, tearBaseY: 0.095,
    ...faceParts,
  };
}

/* ---------------- poses ---------------- */

interface Pose {
  shLx: number; shLz: number; shRx: number; shRz: number;
  elLx: number; elRx: number;
  headX: number; headZ: number; bodyY: number; lean: number;
  laptop: number; // 1 = shown
}

const POSES: Record<MascotState, Pose> = {
  idle:    { shLx: 0, shLz: 0.14, shRx: 0, shRz: -0.14, elLx: -0.18, elRx: -0.18, headX: 0, headZ: 0, bodyY: 0, lean: 0, laptop: 1 },
  walk:    { shLx: 0, shLz: 0.16, shRx: 0, shRz: -0.16, elLx: -0.35, elRx: -0.35, headX: 0.03, headZ: 0, bodyY: 0, lean: 0.06, laptop: 1 },
  run:     { shLx: 0, shLz: 0.2, shRx: 0, shRz: -0.2, elLx: -0.7, elRx: -0.7, headX: 0.06, headZ: 0, bodyY: 0, lean: 0.14, laptop: 1 },
  wave:    { shLx: 0, shLz: 0.14, shRx: -0.25, shRz: -2.75, elLx: -0.18, elRx: -0.25, headX: -0.04, headZ: 0.08, bodyY: 0, lean: 0, laptop: 1 },
  namaste: { shLx: -0.62, shLz: -0.42, shRx: -0.62, shRz: 0.42, elLx: -1.85, elRx: -1.85, headX: 0.16, headZ: 0, bodyY: 0, lean: 0.05, laptop: 0 },
  jump:    { shLx: 0, shLz: 0.85, shRx: 0, shRz: -0.85, elLx: -0.2, elRx: -0.2, headX: -0.08, headZ: 0, bodyY: 0, lean: 0, laptop: 1 },
  laugh:   { shLx: -0.2, shLz: 0.35, shRx: -0.55, shRz: -0.25, elLx: -0.5, elRx: -2.25, headX: -0.12, headZ: 0.1, bodyY: 0, lean: 0.04, laptop: 0 },
  cry:     { shLx: -0.5, shLz: -0.15, shRx: -0.5, shRz: 0.15, elLx: -2.0, elRx: -2.0, headX: 0.3, headZ: 0, bodyY: -0.02, lean: 0.08, laptop: 0 },
  dizzy:   { shLx: 0, shLz: 0.9, shRx: 0, shRz: -0.9, elLx: -0.4, elRx: -0.4, headX: 0.1, headZ: 0.25, bodyY: 0, lean: 0, laptop: 0 },
  dance:   { shLx: 0, shLz: 2.5, shRx: 0, shRz: -2.5, elLx: -0.3, elRx: -0.3, headX: -0.06, headZ: 0.12, bodyY: 0, lean: 0, laptop: 0 },
  sit:     { shLx: -0.25, shLz: 0.2, shRx: -0.25, shRz: -0.2, elLx: -0.5, elRx: -0.5, headX: 0.05, headZ: 0, bodyY: -0.17, lean: 0.04, laptop: 1 },
  sleep:   { shLx: -0.15, shLz: 0.18, shRx: -0.15, shRz: -0.18, elLx: -0.4, elRx: -0.4, headX: 0.22, headZ: 0.22, bodyY: -0.17, lean: 0.06, laptop: 0 },
  drag:    { shLx: 0, shLz: 2.4, shRx: 0, shRz: -2.4, elLx: -0.5, elRx: -0.5, headX: -0.1, headZ: 0, bodyY: 0, lean: 0, laptop: 0 },
  scold:   { shLx: -0.15, shLz: 0.95, shRx: -0.15, shRz: -0.95, elLx: -1.55, elRx: -1.55, headX: 0.08, headZ: -0.1, bodyY: 0, lean: 0.07, laptop: 0 },
};

/** Kid pose tweaks: namaste state = thumbs-up, jump = arms high. */
const KID_POSES: Partial<Record<MascotState, Partial<Pose>>> = {
  namaste: { shLx: -0.1, shLz: 0.62, shRx: -0.85, shRz: -0.45, elLx: -1.35, elRx: -1.95, headX: -0.03, headZ: 0.06, lean: 0 },
  jump: { shLz: 2.65, shRz: -2.65, elLx: -0.15, elRx: -0.15, headX: -0.1 },
  wave: { shRz: -2.85 },
  sit: { bodyY: -0.13 },
  sleep: { bodyY: -0.13 },
  idle: { shLz: 0.2, shRz: -0.2 },
};

const FALLBACK_SRC: Record<Mascot3DVariant, string> = {
  chechi: "/mascot/chechi3d-namaskaram.webp",
  aadhaar: "/mascot/aadhaar3d-wave.webp",
  akku: "/mascot/akku3d-wave.webp",
  police: "/mascot/police3d-salute.webp",
  doctor: "/mascot/doctor3d-wave.webp",
  kseb: "/mascot/kseb3d-wave.webp",
  farmer: "/mascot/farmer3d-wave.webp",
  student: "/mascot/student3d-wave.webp",
  postman: "/mascot/postman3d-wave.webp",
  firefighter: "/mascot/firefighter3d-wave.webp",
  nurse: "/mascot/nurse3d-wave.webp",
  naadan: "/mascot/naadan3d-wave.webp",
};
const VARIANT_LABEL: Record<Mascot3DVariant, string> = {
  chechi: "3D ചേച്ചി",
  aadhaar: "3D ആധാർ കുട്ടി",
  akku: "3D അക്കു",
  police: "3D പോലീസ് സാർ",
  doctor: "3D ഡോക്ടർ",
  kseb: "3D KSEB സാർ",
  farmer: "3D കർഷകൻ",
  student: "3D വിദ്യാർത്ഥിനി",
  postman: "3D പോസ്റ്റ്മാൻ",
  firefighter: "3D ഫയർഫോഴ്സ് സാർ",
  nurse: "3D നഴ്സ് ചേച്ചി",
  naadan: "3D നാടൻ ചേട്ടൻ",
};

/* ---------------- component ---------------- */

export default function Mascot3DAvatar({ variant, state, face, active, motionOff, orbitRef }: Props) {
  const mountRef = useRef<HTMLDivElement | null>(null);
  const liveRef = useRef({ state, face, active, motionOff });
  liveRef.current = { state, face, active, motionOff };
  const [failed, setFailed] = React.useState(false);

  useEffect(() => {
    const mount = mountRef.current;
    if (!mount) return;
    // Pre-check WebGL support: constructing THREE.WebGLRenderer on a
    // WebGL-less browser logs console errors before throwing (the
    // "3 Issues" dev-overlay badge in demo captures). Fall back to the
    // still image silently instead.
    try {
      const probe = document.createElement("canvas");
      if (!probe.getContext("webgl2") && !probe.getContext("webgl")) {
        setFailed(true);
        return;
      }
    } catch {
      setFailed(true);
      return;
    }
    let renderer: THREE.WebGLRenderer;
    try {
      renderer = new THREE.WebGLRenderer({ alpha: true, antialias: true });
    } catch {
      setFailed(true);
      return;
    }
    renderer.setClearColor(0x000000, 0);
    renderer.outputColorSpace = THREE.SRGBColorSpace;
    renderer.toneMapping = THREE.ACESFilmicToneMapping;
    renderer.toneMappingExposure = 1.02;
    const dpr = Math.min(window.devicePixelRatio || 1, window.innerWidth < 640 ? 1.6 : 2);
    renderer.setPixelRatio(dpr);
    renderer.domElement.style.width = "100%";
    renderer.domElement.style.height = "100%";
    renderer.domElement.style.display = "block";
    renderer.domElement.style.filter = "drop-shadow(0 10px 10px rgba(60,30,110,0.30))";
    mount.appendChild(renderer.domElement);

    const scene = new THREE.Scene();
    // Framing from lib/mascot-buddy (MASCOT_FRAME): headroom above
    // the tallest headgear even at jump-bob peak — the old closer
    // camera cut hair/caps/hats at the canvas top while walking.
    const frame =
      variant === "aadhaar" || variant === "akku" ? MASCOT_FRAME.kid : MASCOT_FRAME.adult;
    const camera = new THREE.PerspectiveCamera(MASCOT_FOV_DEG, 141 / 180, 0.1, 20);
    camera.position.set(0, frame.camY, frame.z);
    camera.lookAt(0, frame.lookY, 0);

    scene.add(new THREE.HemisphereLight(0xfff6e8, 0x4a3a7a, 0.8));
    const key = new THREE.DirectionalLight(0xffffff, 1.45);
    key.position.set(1.6, 2.6, 2.4);
    scene.add(key);
    const rim = new THREE.DirectionalLight(0xbfdbfe, 0.65);
    rim.position.set(-2, 1.8, -2);
    scene.add(rim);
    const fill = new THREE.DirectionalLight(0xffe4c4, 0.45);
    fill.position.set(-1.6, 0.8, 2);
    scene.add(fill);

    const rig =
      variant === "chechi" ? buildChechi()
      : variant === "aadhaar" || variant === "akku" ? buildKid(variant)
      : variant === "farmer" ? buildFarmer()
      : variant === "student" ? buildStudent()
      : buildAdult(variant);
    scene.add(rig.root);

    const resize = () => {
      const w = mount.clientWidth || 141;
      const h = mount.clientHeight || 180;
      renderer.setSize(w, h, false);
      camera.aspect = w / h;
      camera.updateProjectionMatrix();
    };
    resize();
    const ro = new ResizeObserver(resize);
    ro.observe(mount);

    // cursor look-around
    const cursor = { x: 0, y: 0 };
    const onMouse = (e: MouseEvent) => {
      cursor.x = (e.clientX / window.innerWidth) * 2 - 1;
      cursor.y = (e.clientY / window.innerHeight) * 2 - 1;
    };
    window.addEventListener("mousemove", onMouse, { passive: true });

    let onScreen = true;
    const io = new IntersectionObserver((entries) => {
      onScreen = entries[0]?.isIntersecting ?? true;
    });
    io.observe(mount);

    const pose: Pose = { ...POSES.idle };
    let yaw = 0;
    let spin = 0;
    let raf = 0;
    let lastT = performance.now();
    let elapsed = 0;

    const damp = (cur: number, target: number, lambda: number, dt: number) =>
      THREE.MathUtils.damp(cur, target, lambda, dt);
    const dampAngle = (cur: number, target: number, lambda: number, dt: number) => {
      let diff = (target - cur) % (Math.PI * 2);
      if (diff > Math.PI) diff -= Math.PI * 2;
      if (diff < -Math.PI) diff += Math.PI * 2;
      return cur + diff * (1 - Math.exp(-lambda * dt));
    };

    const tick = () => {
      raf = requestAnimationFrame(tick);
      const live = liveRef.current;
      if (!live.active || !onScreen || document.hidden) return;
      const nowMs = performance.now();
      const dt = Math.min((nowMs - lastT) / 1000, 0.05);
      lastT = nowMs;
      elapsed += dt;
      const t = elapsed;
      const st = live.state;
      const isKid = variant === "aadhaar" || variant === "akku";
      let target: Pose =
        isKid && KID_POSES[st] ? { ...POSES[st], ...KID_POSES[st] } : POSES[st];
      if (variant === "police" && st === "namaste") {
        // salute instead of namaskaram
        target = { ...target, shLx: 0, shLz: 0.14, shRx: -0.35, shRz: -2.35, elLx: -0.15, elRx: -2.5, headX: 0, headZ: 0, lean: 0 };
      }
      if ((variant === "doctor" || variant === "kseb" || variant === "farmer" || variant === "student") && st === "namaste") {
        // thumbs-up greeting
        target = { ...target, shLx: 0, shLz: 0.14, shRx: -0.85, shRz: -0.45, elLx: -0.15, elRx: -1.95, headX: -0.03, headZ: 0.06, lean: 0 };
      }
      if (variant === "akku" && st === "namaste") {
        // toddler greeting: both hands on cheeks, big grin
        target = { ...target, shLx: -0.55, shLz: -0.1, shRx: -0.55, shRz: 0.1, elLx: -2.35, elRx: -2.35, headZ: 0.1 };
      }
      const k = live.motionOff ? 14 : 9;
      (Object.keys(pose) as Array<keyof Pose>).forEach((key) => {
        pose[key] = damp(pose[key], target[key], k, dt);
      });

      const moving = st === "walk" || st === "run";
      const speed = st === "run" ? 11 : 7.5;
      const swing = live.motionOff ? 0 : Math.sin(t * speed);
      const bob = live.motionOff
        ? 0
        : st === "jump"
          ? Math.abs(Math.sin(t * 7)) * 0.09
          : moving
            ? Math.abs(Math.sin(t * speed)) * (st === "run" ? 0.045 : 0.028)
            : st === "dance"
              ? Math.abs(Math.sin(t * 8)) * 0.05
              : st === "laugh"
                ? Math.abs(Math.sin(t * 13)) * 0.018
                : Math.sin(t * 2.1) * 0.006;

      // arms
      let waveOsc = 0;
      if (st === "wave" && !live.motionOff) waveOsc = Math.sin(t * 9) * 0.38;
      let danceOsc = 0;
      if (st === "dance" && !live.motionOff) danceOsc = Math.sin(t * 8) * 0.45;
      rig.shL.rotation.set(
        pose.shLx + (moving ? swing * 0.55 : 0),
        0,
        pose.shLz + danceOsc
      );
      rig.shR.rotation.set(
        pose.shRx + (moving ? -swing * 0.55 : 0),
        0,
        pose.shRz + waveOsc - danceOsc
      );
      rig.elL.rotation.x = pose.elLx + (moving ? Math.max(0, swing) * -0.3 : 0);
      rig.elR.rotation.x = pose.elRx + (moving ? Math.max(0, -swing) * -0.3 : 0) +
        (st === "wave" && !live.motionOff ? Math.sin(t * 9) * 0.3 : 0);

      // body, skirt sway, feet stepping
      rig.body.position.y = pose.bodyY + bob;
      rig.body.rotation.x = pose.lean;
      rig.body.rotation.z = live.motionOff
        ? 0
        : st === "dance"
          ? Math.sin(t * 8) * 0.09
          : moving
            ? Math.sin(t * speed) * 0.035
            : st === "laugh"
              ? Math.sin(t * 13) * 0.045
              : Math.sin(t * 2.1) * 0.012;
      rig.sway.rotation.z = live.motionOff
        ? 0
        : moving
          ? Math.sin(t * speed) * 0.045
          : st === "dance"
            ? Math.sin(t * 8) * 0.07
            : Math.sin(t * 2.1) * 0.015;
      rig.sway.rotation.x = moving && !live.motionOff ? Math.cos(t * speed) * 0.02 : 0;
      if (rig.legL && rig.legR) {
        // kid: real leg swing from the hip pivots
        const legAmp = live.motionOff ? 0 : st === "run" ? 0.85 : moving ? 0.62 : 0;
        const legTargetL =
          st === "jump" ? -0.4 : st === "sit" || st === "sleep" ? -1.15 : Math.sin(t * speed) * legAmp;
        const legTargetR =
          st === "jump" ? 0.3 : st === "sit" || st === "sleep" ? -1.15 : -Math.sin(t * speed) * legAmp;
        rig.legL.rotation.x = damp(rig.legL.rotation.x, legTargetL, 16, dt);
        rig.legR.rotation.x = damp(rig.legR.rotation.x, legTargetR, 16, dt);
      } else {
        const stepAmp = moving && !live.motionOff ? (st === "run" ? 0.11 : 0.085) : 0;
        rig.footL.position.z = 0.17 + Math.sin(t * speed) * stepAmp;
        rig.footR.position.z = 0.17 - Math.sin(t * speed) * stepAmp;
        rig.footL.position.y = 0.028 + Math.max(0, Math.cos(t * speed)) * stepAmp * 0.45;
        rig.footR.position.y = 0.028 + Math.max(0, -Math.cos(t * speed)) * stepAmp * 0.45;
      }

      // prop (laptop) fades out for two-hand poses
      const lapScale = Math.max(0.001, pose.laptop);
      rig.prop.scale.setScalar(lapScale);
      rig.prop.visible = pose.laptop > 0.03;

      // head: pose + cursor look (calm states only)
      const calm = st === "idle" || st === "wave" || st === "namaste" || st === "sit";
      const lookYaw = calm && !live.motionOff ? cursor.x * 0.34 : 0;
      const lookPitch = calm && !live.motionOff ? cursor.y * 0.14 : 0;
      rig.head.rotation.y = damp(rig.head.rotation.y, lookYaw, 5, dt);
      rig.head.rotation.x = damp(
        rig.head.rotation.x,
        pose.headX + lookPitch + (st === "dizzy" && !live.motionOff ? Math.sin(t * 9) * 0.12 : 0),
        8, dt
      );
      rig.head.rotation.z = damp(
        rig.head.rotation.z,
        pose.headZ + (st === "dizzy" && !live.motionOff ? Math.sin(t * 7) * 0.22 : 0),
        8, dt
      );

      // face expressions
      const f = live.face;
      const eyeClosed = f === "laugh" || f === "happy" || f === "sleep" || f === "love";
      const eyeScaleY = eyeClosed ? 0.12 : f === "wow" ? 1.25 : 1;
      rig.eyeL.scale.y = damp(rig.eyeL.scale.y, eyeScaleY, 14, dt);
      rig.eyeR.scale.y = rig.eyeL.scale.y;
      const mouthOpen = f === "laugh" || f === "wow" || f === "happy" || f === "love";
      rig.mouthOpen.visible = mouthOpen;
      rig.mouthSmile.visible = !mouthOpen;
      const browTilt = f === "scold" || f === "cry" ? 0.5 : 0;
      rig.browL.rotation.z = damp(rig.browL.rotation.z, -browTilt, 12, dt);
      rig.browR.rotation.z = damp(rig.browR.rotation.z, browTilt, 12, dt);
      rig.tears.forEach((tear, i) => {
        tear.visible = f === "cry";
        if (tear.visible) {
          const fall = ((t * 1.6 + i * 0.5) % 1) * 0.09;
          tear.position.y = rig.tearBaseY - fall;
          (tear.material as THREE.MeshStandardMaterial).opacity = 0.9 * (1 - fall / 0.09);
        }
      });

      // yaw: drag-orbit wins; else turn toward travel; dance spins 360°
      const orbit = orbitRef.current;
      if (st === "dance" && !live.motionOff) spin += dt * 5.2;
      else spin = dampAngle(spin, Math.round(spin / (Math.PI * 2)) * Math.PI * 2, 6, dt);
      if (orbit.dragging) {
        yaw = orbit.yaw;
      } else {
        // released: ease the orbit back to a full turn (front again)
        orbit.yaw = dampAngle(
          orbit.yaw,
          Math.round(orbit.yaw / (Math.PI * 2)) * Math.PI * 2,
          3.2, dt
        );
        const facing = moving || st === "drag" ? orbit.dir * 1.12 : 0;
        yaw = dampAngle(yaw, orbit.yaw + facing + spin, live.motionOff ? 16 : 7, dt);
      }
      rig.root.rotation.y = yaw;

      renderer.render(scene, camera);
    };
    tick();

    return () => {
      cancelAnimationFrame(raf);
      ro.disconnect();
      io.disconnect();
      window.removeEventListener("mousemove", onMouse);
      scene.traverse((obj) => {
        const m = obj as THREE.Mesh;
        if (m.geometry) m.geometry.dispose();
        const mat = m.material as THREE.Material | THREE.Material[] | undefined;
        if (Array.isArray(mat)) mat.forEach((x) => x.dispose());
        else if (mat) {
          const withMap = mat as THREE.MeshStandardMaterial;
          if (withMap.map) withMap.map.dispose();
          mat.dispose();
        }
      });
      renderer.dispose();
      renderer.domElement.remove();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [variant]);

  if (failed) {
    // WebGL unavailable (very old centre PC): still show her picture.
    return (
      // eslint-disable-next-line @next/next/no-img-element
      <img
        src={FALLBACK_SRC[variant]}
        alt={VARIANT_LABEL[variant]}
        style={{ width: "100%", height: "100%", objectFit: "contain" }}
        draggable={false}
      />
    );
  }
  return <div ref={mountRef} style={{ width: "100%", height: "100%" }} aria-label={VARIANT_LABEL[variant]} role="img" />;
}
