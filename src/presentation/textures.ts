import * as THREE from "three";

export interface SignTextureOptions {
  bg: string;
  border?: string;
  textHi: string;
  textEn: string;
  hiColor: string;
  enColor?: string;
  width?: number;
  height?: number;
  glow?: boolean;
  subText?: string;
}

export function createSignTexture(opts: SignTextureOptions): THREE.CanvasTexture {
  const width = opts.width ?? 512;
  const height = opts.height ?? 192;
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = opts.bg;
  ctx.fillRect(0, 0, width, height);

  if (opts.border) {
    ctx.strokeStyle = opts.border;
    ctx.lineWidth = 8;
    ctx.strokeRect(8, 8, width - 16, height - 16);
  }

  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  if (opts.glow) {
    ctx.shadowColor = opts.hiColor;
    ctx.shadowBlur = 18;
  }

  ctx.fillStyle = opts.hiColor;
  ctx.font = `700 ${Math.round(height * 0.34)}px "Noto Sans Devanagari", "Segoe UI", sans-serif`;
  ctx.fillText(opts.textHi, width / 2, height * (opts.subText ? 0.33 : 0.39));

  ctx.shadowBlur = 0;
  ctx.fillStyle = opts.enColor ?? opts.hiColor;
  ctx.font = `600 ${Math.round(height * 0.2)}px "Segoe UI", system-ui, sans-serif`;
  ctx.fillText(opts.textEn, width / 2, height * (opts.subText ? 0.64 : 0.72));

  if (opts.subText) {
    ctx.fillStyle = "#d8d0c0";
    ctx.font = `500 ${Math.round(height * 0.12)}px "Segoe UI", system-ui, sans-serif`;
    ctx.fillText(opts.subText, width / 2, height * 0.85);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.anisotropy = 4;
  return tex;
}

export function createPlateTexture(plateText = "NB 04 2711", chippedCorner = true): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 80;
  const ctx = canvas.getContext("2d")!;

  ctx.fillStyle = "#e8e4da";
  ctx.fillRect(0, 0, 256, 80);

  ctx.strokeStyle = "#1f2429";
  ctx.lineWidth = 4;
  ctx.strokeRect(4, 4, 248, 72);

  // Authentic chipped nick on the left corner (story signature clue!)
  if (chippedCorner) {
    ctx.fillStyle = "#3a1b18";
    ctx.beginPath();
    ctx.moveTo(0, 0);
    ctx.lineTo(24, 0);
    ctx.lineTo(12, 18);
    ctx.lineTo(0, 22);
    ctx.closePath();
    ctx.fill();
  }

  ctx.fillStyle = "#111518";
  ctx.font = "800 38px monospace";
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";
  ctx.fillText(plateText, 132, 43);

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createWetAsphaltTexture(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture } {
  const size = 512;
  const mapCanvas = document.createElement("canvas");
  mapCanvas.width = size;
  mapCanvas.height = size;
  const mctx = mapCanvas.getContext("2d")!;
  mctx.fillStyle = "#262b33";
  mctx.fillRect(0, 0, size, size);

  const roughCanvas = document.createElement("canvas");
  roughCanvas.width = size;
  roughCanvas.height = size;
  const rctx = roughCanvas.getContext("2d")!;
  rctx.fillStyle = "#7a7a7a";
  rctx.fillRect(0, 0, size, size);

  let seed = 42;
  const rand = () => {
    seed = (seed * 1664525 + 1013904223) >>> 0;
    return seed / 4294967296;
  };

  // Subtle dark longitudinal tire tracks
  for (const tx of [size * 0.25, size * 0.36, size * 0.64, size * 0.75]) {
    const grad = mctx.createLinearGradient(tx - 24, 0, tx + 24, 0);
    grad.addColorStop(0, "rgba(12,15,20,0)");
    grad.addColorStop(0.5, "rgba(12,15,20,0.34)");
    grad.addColorStop(1, "rgba(12,15,20,0)");
    mctx.fillStyle = grad;
    mctx.fillRect(tx - 24, 0, 48, size);

    const rgrad = rctx.createLinearGradient(tx - 22, 0, tx + 22, 0);
    rgrad.addColorStop(0, "rgba(45,45,45,0)");
    rgrad.addColorStop(0.5, "rgba(38,38,38,0.65)");
    rgrad.addColorStop(1, "rgba(45,45,45,0)");
    rctx.fillStyle = rgrad;
    rctx.fillRect(tx - 22, 0, 44, size);
  }

  // Fine stone aggregate micro-grain (no chunky pixel squares!)
  for (let i = 0; i < 18000; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const v = 32 + Math.floor(rand() * 28);
    mctx.fillStyle = `rgba(${v},${v + 2},${v + 6},0.55)`;
    mctx.fillRect(x, y, 1, 1);
  }

  // Subtle smooth rain damp patches
  for (let i = 0; i < 16; i++) {
    const x = rand() * size;
    const y = rand() * size;
    const rx = 28 + rand() * 56;
    const ry = 20 + rand() * 48;
    const grad = rctx.createRadialGradient(x, y, 4, x, y, Math.max(rx, ry));
    grad.addColorStop(0, "rgba(26,26,26,0.72)");
    grad.addColorStop(1, "rgba(122,122,122,0)");
    rctx.fillStyle = grad;
    rctx.beginPath();
    rctx.ellipse(x, y, rx, ry, rand() * Math.PI, 0, Math.PI * 2);
    rctx.fill();
  }

  const map = new THREE.CanvasTexture(mapCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.repeat.set(2, 8);
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.repeat.set(2, 8);

  return { map, roughnessMap };
}

export function createBrickTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#5c3429";
  ctx.fillRect(0, 0, 256, 256);

  const bw = 42;
  const bh = 18;
  for (let row = 0; row < 15; row++) {
    const offset = row % 2 === 0 ? 0 : bw / 2;
    for (let col = -1; col < 7; col++) {
      const shade = 75 + ((row * 17 + col * 31) & 31);
      ctx.fillStyle = `rgb(${shade + 24}, ${Math.floor(shade * 0.56)}, ${Math.floor(shade * 0.44)})`;
      ctx.fillRect(col * bw + offset + 2, row * bh + 2, bw - 3, bh - 3);
    }
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.wrapS = tex.wrapT = THREE.RepeatWrapping;
  tex.repeat.set(4, 2);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createCinemaScreenTexture(
  mode: "blank" | "film_tight" | "film_dev_insert" | "credits" | "photos" | "b2_full" | "dark"
): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 512;
  canvas.height = 256;
  const ctx = canvas.getContext("2d")!;

  if (mode === "dark") {
    ctx.fillStyle = "#08090c";
    ctx.fillRect(0, 0, 512, 256);
  } else if (mode === "blank") {
    ctx.fillStyle = "#f2efe4";
    ctx.fillRect(0, 0, 512, 256);
    // Subtle projector flicker frame border
    ctx.strokeStyle = "#cbc5b5";
    ctx.lineWidth = 8;
    ctx.strokeRect(10, 10, 492, 236);
    ctx.fillStyle = "#4d463e";
    ctx.font = "600 18px monospace";
    ctx.textAlign = "center";
    ctx.fillText("11:30 PM · REEL 6 MISSING", 256, 132);
  } else if (mode === "film_tight") {
    ctx.fillStyle = "#262119";
    ctx.fillRect(0, 0, 512, 256);
    // Iron bridge silhouette + red jeep tight crop
    ctx.strokeStyle = "#d9c292";
    ctx.lineWidth = 5;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(40 + i * 75, 190);
      ctx.lineTo(80 + i * 75, 70);
      ctx.lineTo(120 + i * 75, 190);
      ctx.stroke();
    }
    ctx.fillStyle = "#a32d26";
    ctx.fillRect(200, 145, 110, 48);
    ctx.fillStyle = "#f2e7cc";
    ctx.font = "600 16px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("RAAT KI DAAK · RELEASED CROP (A CAMERA)", 256, 228);
  } else if (mode === "film_dev_insert") {
    ctx.fillStyle = "#2c221b";
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = "#e8d2ab";
    ctx.font = "700 22px sans-serif";
    ctx.textAlign = "center";
    ctx.fillText("DEV · TWO FINGERS · WINK · TWO TAPS", 256, 95);
    ctx.fillStyle = "#b98a5b";
    ctx.font = "600 16px monospace";
    ctx.fillText("[CONCEALED DASH PANEL OPENS]", 256, 142);
    ctx.fillStyle = "#f4dca8";
    ctx.font = "500 15px sans-serif";
    ctx.fillText("रात की डाक · 1994", 256, 190);
  } else if (mode === "credits") {
    ctx.fillStyle = "#111216";
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = "#ebe3d0";
    ctx.textAlign = "center";
    ctx.font = "700 24px serif";
    ctx.fillText("RAAT KI DAAK", 256, 92);
    ctx.font = "400 15px sans-serif";
    ctx.fillText("Stunt Driver · Dev", 256, 134);
    ctx.fillText("Aakhri Show · Naaz Cinema, Noorabad", 256, 168);
  } else if (mode === "photos") {
    ctx.fillStyle = "#251f1a";
    ctx.fillRect(0, 0, 512, 256);
    ctx.fillStyle = "#c9b595";
    ctx.fillRect(100, 48, 312, 148);
    ctx.fillStyle = "#3b3026";
    ctx.font = "600 16px serif";
    ctx.textAlign = "center";
    ctx.fillText("CREW PHOTO · DEV & YOUNG RAGHU", 256, 128);
  } else {
    // b2_full — the uncropped wide shot showing Raghu in the white shirt!
    ctx.fillStyle = "#1e2226";
    ctx.fillRect(0, 0, 512, 256);
    // Bridge
    ctx.strokeStyle = "#d9d0b8";
    ctx.lineWidth = 4;
    for (let i = 0; i < 6; i++) {
      ctx.beginPath();
      ctx.moveTo(20 + i * 78, 175);
      ctx.lineTo(59 + i * 78, 65);
      ctx.lineTo(98 + i * 78, 175);
      ctx.stroke();
    }
    // Red jeep swerving left into fruit stall
    ctx.fillStyle = "#b33029";
    ctx.fillRect(110, 135, 92, 42);
    // Oranges
    ctx.fillStyle = "#eb8b2d";
    for (let i = 0; i < 10; i++) {
      ctx.beginPath();
      ctx.arc(82 + i * 11, 178 - (i % 3) * 8, 5, 0, Math.PI * 2);
      ctx.fill();
    }
    // Boy on the right edge (white sleeve clearly visible in B2!)
    ctx.fillStyle = "#f2f0ea";
    ctx.fillRect(390, 122, 22, 48);
    ctx.beginPath();
    ctx.arc(401, 110, 11, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = "#e8c454";
    ctx.lineWidth = 2;
    ctx.strokeRect(12, 12, 488, 232);
    ctx.fillStyle = "#f7e6ad";
    ctx.font = "700 16px monospace";
    ctx.textAlign = "center";
    ctx.fillText("B2 FULL-WIDTH PRINT · UNIT B · POSITION 2", 256, 40);
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}
