import * as THREE from "three";
import type { ActorState } from "../contracts";

const textureCache = new Map<string, THREE.CanvasTexture>();

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace("#", "");
  const n = parseInt(clean, 16);
  return [(n >> 16) & 255, (n >> 8) & 255, n & 255];
}

function tintHex(hex: string, delta: number): string {
  const [r, g, b] = hexToRgb(hex);
  const clampC = (v: number) => Math.max(0, Math.min(255, Math.round(v)));
  return `rgb(${clampC(r + delta)},${clampC(g + delta)},${clampC(b + delta)})`;
}

/**
 * Generates a realistic painted skin + face texture mapped cleanly to Three.js SphereGeometry UV
 * (front face centered at u = 0.25 or rotated -PI/2 so face is at +Z).
 */
export function createFaceTexture(actor: ActorState): THREE.CanvasTexture {
  const key = `face:${actor.id}:${actor.pose === "sleep" ? "s" : "a"}`;
  const existing = textureCache.get(key);
  if (existing) return existing;

  const w = 256;
  const h = 128;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  const [r, g, b] = hexToRgb(actor.skinTone);
  ctx.fillStyle = actor.skinTone;
  ctx.fillRect(0, 0, w, h);

  // Subtle subsurface warmth across face center (SphereGeometry wraps u=0.5 around +X or -Z; we align rotation.y = -Math.PI/2 so u=0.5 faces +Z)
  const cx = w * 0.5;
  const cy = h * 0.52;

  const warmth = ctx.createRadialGradient(cx, cy + 4, 6, cx, cy + 4, 52);
  warmth.addColorStop(0, `rgba(${Math.min(255, r + 26)},${Math.max(0, g + 8)},${Math.max(0, b - 4)},0.38)`);
  warmth.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = warmth;
  ctx.fillRect(0, 0, w, h);

  // Soft cheek blush
  for (const sx of [-18, 18]) {
    const blush = ctx.createRadialGradient(cx + sx, cy + 8, 2, cx + sx, cy + 8, 13);
    blush.addColorStop(0, `rgba(${Math.min(255, r + 32)},${Math.max(0, g - 16)},${Math.max(0, b - 18)},0.25)`);
    blush.addColorStop(1, "rgba(0,0,0,0)");
    ctx.fillStyle = blush;
    ctx.fillRect(cx + sx - 16, cy - 8, 32, 32);
  }

  // Subtle eye socket shading
  for (const sx of [-12, 12]) {
    const sock = ctx.createRadialGradient(cx + sx, cy - 5, 2, cx + sx, cy - 5, 11);
    sock.addColorStop(0, "rgba(38,18,12,0.28)");
    sock.addColorStop(1, "rgba(38,18,12,0)");
    ctx.fillStyle = sock;
    ctx.fillRect(cx + sx - 12, cy - 16, 24, 22);
  }

  // Subtle forehead & temple shade + natural skin grain
  const hairShade = ctx.createLinearGradient(0, 0, 0, 32);
  hairShade.addColorStop(0, "rgba(18,12,10,0.45)");
  hairShade.addColorStop(1, "rgba(18,12,10,0)");
  ctx.fillStyle = hairShade;
  ctx.fillRect(0, 0, w, 32);

  // Eyebrows (dark textured arches)
  const browColor = actor.ageGroup === "older" ? "#4e4944" : "#1f1814";
  ctx.strokeStyle = browColor;
  ctx.lineWidth = actor.gender === "man" && actor.ageGroup !== "child" ? 3.2 : 2.3;
  ctx.lineCap = "round";
  for (const side of [-1, 1]) {
    ctx.beginPath();
    ctx.moveTo(cx + side * 5, cy - 13);
    ctx.quadraticCurveTo(cx + side * 12, cy - 16.5, cx + side * 19, cy - 12.5);
    ctx.stroke();
  }

  // Eyes (serene closed eyelids for sleepers, natural sclera + brown iris + catchlight for awake)
  if (actor.pose === "sleep") {
    ctx.strokeStyle = tintHex(actor.skinTone, -58);
    ctx.lineWidth = 2.0;
    for (const side of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(cx + side * 6, cy - 5);
      ctx.quadraticCurveTo(cx + side * 12, cy - 1.5, cx + side * 18, cy - 5);
      ctx.stroke();
    }
  } else {
    for (const side of [-1, 1]) {
      const ex = cx + side * 12;
      const ey = cy - 5;
      // Sclera
      ctx.fillStyle = "#ece6dc";
      ctx.beginPath();
      ctx.ellipse(ex, ey, 6.2, 3.6, 0, 0, Math.PI * 2);
      ctx.fill();
      // Warm dark brown iris
      ctx.fillStyle = "#2b1910";
      ctx.beginPath();
      ctx.arc(ex, ey, 2.9, 0, Math.PI * 2);
      ctx.fill();
      // Pupil
      ctx.fillStyle = "#080605";
      ctx.beginPath();
      ctx.arc(ex, ey, 1.5, 0, Math.PI * 2);
      ctx.fill();
      // Natural eye moisture catchlight
      ctx.fillStyle = "rgba(255,255,255,0.88)";
      ctx.beginPath();
      ctx.arc(ex + 1.0, ey - 1.0, 0.9, 0, Math.PI * 2);
      ctx.fill();
      // Upper lash line
      ctx.strokeStyle = "#17110e";
      ctx.lineWidth = 1.6;
      ctx.beginPath();
      ctx.moveTo(ex - 6.2, ey + 0.2);
      ctx.quadraticCurveTo(ex, ey - 4.4, ex + 6.2, ey + 0.2);
      ctx.stroke();
    }
  }

  // Nose bridge highlight & soft nostrils
  const noseH = ctx.createLinearGradient(cx - 2, cy - 6, cx + 2, cy + 10);
  noseH.addColorStop(0, "rgba(255,235,215,0.22)");
  noseH.addColorStop(1, "rgba(0,0,0,0)");
  ctx.fillStyle = noseH;
  ctx.fillRect(cx - 2.5, cy - 5, 5, 14);
  ctx.fillStyle = "rgba(45,20,12,0.42)";
  ctx.beginPath();
  ctx.ellipse(cx - 3.6, cy + 10.5, 2.2, 1.2, 0.2, 0, Math.PI * 2);
  ctx.ellipse(cx + 3.6, cy + 10.5, 2.2, 1.2, -0.2, 0, Math.PI * 2);
  ctx.fill();

  // Natural lips
  const lipColor = actor.gender === "woman" ? tintHex("#9c4f49", 0) : tintHex(actor.skinTone, -28);
  ctx.fillStyle = lipColor;
  ctx.beginPath();
  ctx.ellipse(cx, cy + 20, 8.5, 2.8, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.strokeStyle = tintHex(actor.skinTone, -52);
  ctx.lineWidth = 1.1;
  ctx.beginPath();
  ctx.moveTo(cx - 9, cy + 20);
  ctx.quadraticCurveTo(cx, cy + 21.6, cx + 9, cy + 20);
  ctx.stroke();

  // Realistic stubble / mustache / salt-and-pepper beard for men
  if (actor.gender === "man" && actor.ageGroup !== "child") {
    if (actor.id === "lead.kabir") {
      // Soft light stubble along jaw + clean trimmed mustache
      ctx.fillStyle = "rgba(28,22,19,0.24)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 29, 26, 14, 0, 0, Math.PI);
      ctx.fill();
      ctx.fillStyle = "rgba(26,19,15,0.55)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 14.5, 9.5, 2.3, 0, 0, Math.PI * 2);
      ctx.fill();
    } else if (actor.id === "lead.raghu" || actor.ageGroup === "older") {
      // Salt-and-pepper mustache & gentle stubble
      ctx.fillStyle = "rgba(72,66,62,0.58)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 14.5, 11, 2.6, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillStyle = "rgba(62,56,52,0.22)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 29, 24, 13, 0, 0, Math.PI);
      ctx.fill();
    } else {
      ctx.fillStyle = "rgba(30,22,18,0.45)";
      ctx.beginPath();
      ctx.ellipse(cx, cy + 14.5, 9.5, 2.2, 0, 0, Math.PI * 2);
      ctx.fill();
    }
  }

  // Subtle neck / jaw shadow below chin
  const jawShadow = ctx.createLinearGradient(0, h - 28, 0, h);
  jawShadow.addColorStop(0, "rgba(0,0,0,0)");
  jawShadow.addColorStop(1, "rgba(24,12,8,0.34)");
  ctx.fillStyle = jawShadow;
  ctx.fillRect(0, h - 28, w, 28);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 2;
  textureCache.set(key, tex);
  return tex;
}

/**
 * Generates woven cotton/checked/sari/sweater fabric textures so clothing reads richly up close.
 */
export function createFabricTexture(actor: ActorState): THREE.CanvasTexture {
  const key = `fab:${actor.garmentType}:${actor.garmentColor}:${actor.garmentSecondary}:${actor.id}`;
  const existing = textureCache.get(key);
  if (existing) return existing;

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = actor.garmentColor;
  ctx.fillRect(0, 0, size, size);

  // Subtle cotton weave micro-grain
  ctx.fillStyle = "rgba(255,255,255,0.045)";
  for (let y = 0; y < size; y += 3) {
    ctx.fillRect(0, y, size, 1);
  }
  ctx.fillStyle = "rgba(0,0,0,0.05)";
  for (let x = 0; x < size; x += 3) {
    ctx.fillRect(x, 0, 1, size);
  }

  // Story-authentic fabric patterns
  if (actor.id === "sleeper.pharmacy_man_1") {
    // Classic Indian checked cotton shirt
    ctx.strokeStyle = "rgba(232,226,214,0.36)";
    ctx.lineWidth = 2;
    for (let i = 0; i < size; i += 16) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
    }
    ctx.strokeStyle = "rgba(22,30,42,0.28)";
    ctx.lineWidth = 1;
    for (let i = 8; i < size; i += 16) {
      ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i, size); ctx.stroke();
      ctx.beginPath(); ctx.moveTo(0, i); ctx.lineTo(size, i); ctx.stroke();
    }
  } else if (actor.garmentType === "sari" || actor.garmentType === "salwar_kameez") {
    // Woven zari / floral border band
    ctx.fillStyle = actor.garmentSecondary;
    ctx.globalAlpha = 0.72;
    ctx.fillRect(0, size - 18, size, 10);
    ctx.globalAlpha = 0.25;
    for (let i = 10; i < size; i += 24) {
      for (let j = 10; j < size - 24; j += 24) {
        ctx.beginPath();
        ctx.arc(i, j, 2.6, 0, Math.PI * 2);
        ctx.fill();
      }
    }
    ctx.globalAlpha = 1;
  } else if (actor.garmentType === "sweater") {
    // Knitted ribbing rows for children's sweaters
    ctx.strokeStyle = "rgba(255,255,255,0.14)";
    ctx.lineWidth = 2;
    for (let y = 6; y < size; y += 10) {
      ctx.beginPath();
      ctx.moveTo(0, y);
      for (let x = 0; x <= size; x += 8) {
        ctx.lineTo(x, y + (x % 16 === 0 ? -2 : 2));
      }
      ctx.stroke();
    }
  }

  // Subtle button placket shading down front of shirts
  if (actor.garmentType === "shirt_trousers" || actor.garmentType === "uniform") {
    ctx.fillStyle = "rgba(0,0,0,0.16)";
    ctx.fillRect(size / 2 - 2, 0, 4, size);
    ctx.fillStyle = "rgba(235,230,220,0.65)";
    for (let y = 18; y < size - 10; y += 22) {
      ctx.beginPath(); ctx.arc(size / 2, y, 2, 0, Math.PI * 2); ctx.fill();
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  textureCache.set(key, tex);
  return tex;
}

/**
 * Generates patterned Indian woven sleeping mat (chatai) and cotton razai quilt textures.
 */
export function createQuiltTexture(baseHex: string, accentHex: string): THREE.CanvasTexture {
  const key = `quilt:${baseHex}:${accentHex}`;
  const existing = textureCache.get(key);
  if (existing) return existing;

  const size = 128;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = accentHex;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = 2;
  for (let i = -size; i < size * 2; i += 22) {
    ctx.beginPath(); ctx.moveTo(i, 0); ctx.lineTo(i + size, size); ctx.stroke();
    ctx.beginPath(); ctx.moveTo(i + size, 0); ctx.lineTo(i, size); ctx.stroke();
  }
  ctx.globalAlpha = 0.35;
  ctx.fillStyle = accentHex;
  ctx.fillRect(0, 0, size, 8);
  ctx.fillRect(0, size - 8, size, 8);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}

export function createHairTexture(baseHex: string): THREE.CanvasTexture {
  const key = `hair:${baseHex}`;
  const existing = textureCache.get(key);
  if (existing) return existing;

  const size = 64;
  const canvas = document.createElement("canvas");
  canvas.width = size;
  canvas.height = size;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = baseHex;
  ctx.fillRect(0, 0, size, size);

  ctx.strokeStyle = "rgba(255,255,255,0.09)";
  ctx.lineWidth = 1;
  for (let x = 0; x < size; x += 3) {
    ctx.beginPath();
    ctx.moveTo(x, 0);
    ctx.bezierCurveTo(x + 2, size * 0.3, x - 2, size * 0.7, x, size);
    ctx.stroke();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  textureCache.set(key, tex);
  return tex;
}
