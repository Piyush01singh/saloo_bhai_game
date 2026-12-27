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

export function createWetAsphaltTexture(): { map: THREE.CanvasTexture; roughnessMap: THREE.CanvasTexture; normalMap: THREE.DataTexture } {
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

  // Shared grain for stone colour, normal variation and patchy water gloss.
  const pixels = mctx.getImageData(0, 0, size, size);
  const rough = rctx.getImageData(0, 0, size, size);
  const normals = new Uint8Array(size * size * 4);
  for (let i = 0; i < normals.length; i += 4) {
    const grain = rand() - 0.5;
    const relief = rough.data[i + 1] / 122;
    for (let channel = 0; channel < 3; channel++) pixels.data[i + channel] += grain * 37;
    rough.data[i + 1] += grain * 75 + 20;
    normals[i] = 128 + grain * relief * 72;
    normals[i + 1] = 128 + (rand() - 0.5) * relief * 72;
    normals[i + 2] = normals[i + 3] = 255;
  }
  mctx.putImageData(pixels, 0, 0);
  rctx.putImageData(rough, 0, 0);
  const normalMap = new THREE.DataTexture(normals, size, size);
  normalMap.wrapS = normalMap.wrapT = THREE.RepeatWrapping;
  normalMap.generateMipmaps = true;
  normalMap.flipY = true;
  normalMap.minFilter = THREE.LinearMipmapLinearFilter;
  normalMap.magFilter = THREE.LinearFilter;
  normalMap.needsUpdate = true;

  const map = new THREE.CanvasTexture(mapCanvas);
  map.wrapS = map.wrapT = THREE.RepeatWrapping;
  map.anisotropy = 4;
  map.colorSpace = THREE.SRGBColorSpace;

  const roughnessMap = new THREE.CanvasTexture(roughCanvas);
  roughnessMap.wrapS = roughnessMap.wrapT = THREE.RepeatWrapping;
  roughnessMap.anisotropy = normalMap.anisotropy = 4;

  return { map, roughnessMap, normalMap };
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

/**
 * Phase 17 Mumbai Architectural Textures (procedural, crisp sRGB, zero external requests)
 * 1) Colaba Causeway cream arched heritage shops with Marathi/English signs
 * 2) Marine Drive Art Deco cream apartments with bold maroon horizontal bands
 * 3) Worn striped Colaba canvas awnings
 * 4) Dark asphalt painted speed humps (replaces flat yellow bar)
 */
export function createColabaFacadeTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  // Weathered cream lime plaster base
  ctx.fillStyle = "#dfd2b4";
  ctx.fillRect(0, 0, w, h);

  // Subtle monsoon patina streaks & grime gradients
  const topGrime = ctx.createLinearGradient(0, 0, 0, 90);
  topGrime.addColorStop(0, "rgba(42,36,28,0.48)");
  topGrime.addColorStop(1, "rgba(42,36,28,0)");
  ctx.fillStyle = topGrime;
  ctx.fillRect(0, 0, w, 90);

  const botGrime = ctx.createLinearGradient(0, h - 75, 0, h);
  botGrime.addColorStop(0, "rgba(38,32,26,0)");
  botGrime.addColorStop(1, "rgba(28,24,20,0.52)");
  ctx.fillStyle = botGrime;
  ctx.fillRect(0, h - 75, w, 75);

  const bays = [
    { hi: "सागर कॅफे", en: "SAGAR CAFE", shutter: "#2b4d47", lit: true },
    { hi: "कोलाबा स्टोअर", en: "COLABA STORES", shutter: "#6e322b", lit: false },
    { hi: "महाराष्ट्र फोटो", en: "MAHARASHTRA PHOTO", shutter: "#2b445e", lit: true },
    { hi: "नूराबाद टेलर्स", en: "NOORABAD TAILORS", shutter: "#5c4a32", lit: true }
  ];
  const bayW = w / bays.length;

  // Roofline parapet & molded cornice band
  ctx.fillStyle = "#b5a382";
  ctx.fillRect(0, 0, w, 24);
  ctx.fillStyle = "#6e5c45";
  ctx.fillRect(0, 24, w, 6);
  // Horizontal floor belt course
  ctx.fillStyle = "#baa886";
  ctx.fillRect(0, 238, w, 16);
  ctx.fillStyle = "#6b5944";
  ctx.fillRect(0, 254, w, 6);

  bays.forEach((b, i) => {
    const x0 = i * bayW;
    const cx = x0 + bayW / 2;

    // Cream heritage stone pilaster dividers
    ctx.fillStyle = "#c9ba98";
    ctx.fillRect(x0, 24, 18, h - 24);
    ctx.fillRect(x0 + bayW - 18, 24, 18, h - 24);

    // Upper floor arched colonnade window + warm backlit interior
    ctx.fillStyle = "#4d3d2e";
    ctx.beginPath();
    ctx.arc(cx, 128, 56, Math.PI, 0);
    ctx.lineTo(cx + 56, 214);
    ctx.lineTo(cx - 56, 214);
    ctx.closePath();
    ctx.fill();

    const winGrad = ctx.createLinearGradient(cx, 80, cx, 210);
    if (i % 3 === 1) {
      winGrad.addColorStop(0, "#1d2a33");
      winGrad.addColorStop(1, "#2f414d");
    } else {
      winGrad.addColorStop(0, "#ffcf82");
      winGrad.addColorStop(0.65, "#c9853c");
      winGrad.addColorStop(1, "#5c361a");
    }
    ctx.fillStyle = winGrad;
    ctx.beginPath();
    ctx.arc(cx, 128, 46, Math.PI, 0);
    ctx.lineTo(cx + 46, 206);
    ctx.lineTo(cx - 46, 206);
    ctx.closePath();
    ctx.fill();

    // Window mullions + wrought-iron balcony railing
    ctx.fillStyle = "#2b241d";
    ctx.fillRect(cx - 2, 82, 4, 124);
    ctx.fillRect(cx - 46, 138, 92, 4);
    ctx.fillStyle = "#1c2224";
    ctx.fillRect(x0 + 26, 178, bayW - 52, 6);
    ctx.fillRect(x0 + 26, 210, bayW - 52, 5);
    for (let rx = x0 + 34; rx < x0 + bayW - 30; rx += 14) {
      ctx.fillRect(rx, 178, 3, 34);
    }

    // Heritage dark wood / green louvered side shutters
    ctx.fillStyle = "#2d4d42";
    ctx.fillRect(cx - 72, 108, 18, 94);
    ctx.fillRect(cx + 54, 108, 18, 94);

    // Marathi + English shop fascia signboard
    const signBg = i % 2 === 0 ? "#1f3e3b" : "#6b2429";
    ctx.fillStyle = signBg;
    ctx.fillRect(x0 + 20, 268, bayW - 40, 56);
    ctx.strokeStyle = "#e8cf95";
    ctx.lineWidth = 3;
    ctx.strokeRect(x0 + 24, 272, bayW - 48, 48);
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.fillStyle = "#ffe6a8";
    ctx.font = '700 22px "Noto Sans Devanagari", "Segoe UI", sans-serif';
    ctx.fillText(b.hi, cx, 288);
    ctx.fillStyle = "#f2ead8";
    ctx.font = '600 13px "Segoe UI", sans-serif';
    ctx.fillText(b.en, cx, 309);

    // Ground-floor recessed arched shop bay
    ctx.fillStyle = "#261f1a";
    ctx.beginPath();
    ctx.arc(cx, 392, 74, Math.PI, 0);
    ctx.lineTo(cx + 74, h);
    ctx.lineTo(cx - 74, h);
    ctx.closePath();
    ctx.fill();

    if (b.lit) {
      const shopGrad = ctx.createLinearGradient(cx, 332, cx, h);
      shopGrad.addColorStop(0, "#ffe4ad");
      shopGrad.addColorStop(0.55, "#b37435");
      shopGrad.addColorStop(1, "#3b2719");
      ctx.fillStyle = shopGrad;
      ctx.fillRect(cx - 64, 344, 128, h - 348);
      // Warm interior tube bar
      ctx.fillStyle = "#fff7de";
      ctx.fillRect(cx - 42, 350, 84, 6);
    } else {
      // Closed corrugated metal shutter
      ctx.fillStyle = b.shutter;
      ctx.fillRect(cx - 64, 342, 128, h - 344);
      ctx.fillStyle = "rgba(0,0,0,0.22)";
      for (let sy = 350; sy < h; sy += 10) {
        ctx.fillRect(cx - 64, sy, 128, 3);
      }
    }
  });

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createMarineDriveDecoTexture(): THREE.CanvasTexture {
  const w = 1024;
  const h = 512;
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext("2d")!;

  // Warm cream Art Deco stucco
  ctx.fillStyle = "#e6dbc1";
  ctx.fillRect(0, 0, w, h);

  // Subtle sea-salt weathering at base & top
  const wash = ctx.createLinearGradient(0, 0, 0, 60);
  wash.addColorStop(0, "rgba(48,40,34,0.34)");
  wash.addColorStop(1, "rgba(48,40,34,0)");
  ctx.fillStyle = wash;
  ctx.fillRect(0, 0, w, 60);

  // Iconic Marine Drive bold MAROON horizontal bands!
  const bandColor = "#6e2230";
  const bands = [14, 118, 224, 330, 488];
  for (const by of bands) {
    ctx.fillStyle = bandColor;
    ctx.fillRect(0, by, w, by === 14 || by === 488 ? 16 : 12);
    ctx.fillStyle = "#f2ead6";
    ctx.fillRect(0, by - 3, w, 3);
  }

  // Stepped Art Deco vertical central rib fins
  for (const fx of [250, 762]) {
    ctx.fillStyle = "#d4c6a6";
    ctx.fillRect(fx, 0, 12, h);
    ctx.fillStyle = bandColor;
    ctx.fillRect(fx + 4, 0, 4, h);
  }

  // 3 apartment floors x 4 wide streamlined horizontal windows
  const rowYs = [42, 148, 254];
  for (let r = 0; r < rowYs.length; r++) {
    const ry = rowYs[r];
    for (let c = 0; c < 4; c++) {
      const wx = 34 + c * 250;
      const ww = 186;
      const wh = 62;
      const isLit = (r * 3 + c * 5) % 4 !== 0;

      // Recessed window box
      ctx.fillStyle = "#261d1c";
      ctx.fillRect(wx, ry, ww, wh);
      ctx.fillStyle = isLit ? "#ffd591" : "#223442";
      ctx.fillRect(wx + 4, ry + 4, ww - 8, wh - 8);
      if (isLit) {
        const g = ctx.createLinearGradient(wx, ry, wx, ry + wh);
        g.addColorStop(0, "rgba(255,244,214,0.8)");
        g.addColorStop(1, "rgba(180,106,48,0.6)");
        ctx.fillStyle = g;
        ctx.fillRect(wx + 4, ry + 4, ww - 8, wh - 8);
      }
      // Streamlined Art Deco horizontal grille bars
      ctx.fillStyle = "#3a2325";
      ctx.fillRect(wx, ry + 20, ww, 3);
      ctx.fillRect(wx, ry + 40, ww, 3);
      ctx.fillRect(wx + ww / 2 - 2, ry, 4, wh);
    }
  }

  // Ground-floor pillared promenade colonnade
  ctx.fillStyle = "#3a2626";
  ctx.fillRect(0, 356, w, 130);
  for (let c = 0; c < 6; c++) {
    const px = c * 170;
    ctx.fillStyle = "#d9ccb0";
    ctx.fillRect(px, 344, 34, 146);
    ctx.fillStyle = bandColor;
    ctx.fillRect(px, 344, 34, 12);
    const warmBay = ctx.createLinearGradient(px + 34, 360, px + 34, 486);
    warmBay.addColorStop(0, "#4f3a2a");
    warmBay.addColorStop(0.6, "#2c221d");
    warmBay.addColorStop(1, "#1a1718");
    ctx.fillStyle = warmBay;
    ctx.fillRect(px + 34, 356, 136, 130);
    if (c % 2 === 0) {
      ctx.fillStyle = "rgba(255,214,142,0.58)";
      ctx.fillRect(px + 68, 378, 68, 56);
    }
  }

  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.anisotropy = 4;
  return tex;
}

export function createAwningTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 128;
  const ctx = canvas.getContext("2d")!;
  for (let i = 0; i < 8; i++) {
    ctx.fillStyle = i % 2 === 0 ? "#7a2c2b" : "#cfc2a3";
    ctx.fillRect(i * 32, 0, 32, 128);
  }
  const grime = ctx.createLinearGradient(0, 0, 0, 128);
  grime.addColorStop(0, "rgba(0,0,0,0.45)");
  grime.addColorStop(0.7, "rgba(0,0,0,0.12)");
  grime.addColorStop(1, "rgba(0,0,0,0.38)");
  ctx.fillStyle = grime;
  ctx.fillRect(0, 0, 256, 128);
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  return tex;
}

export function createSpeedHumpTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 64;
  const ctx = canvas.getContext("2d")!;
  ctx.fillStyle = "#2b2f36";
  ctx.fillRect(0, 0, 256, 64);
  ctx.fillStyle = "#c9982c";
  for (let x = -32; x < 288; x += 48) {
    ctx.beginPath();
    ctx.moveTo(x, 64);
    ctx.lineTo(x + 22, 0);
    ctx.lineTo(x + 38, 0);
    ctx.lineTo(x + 16, 64);
    ctx.closePath();
    ctx.fill();
  }
  const tex = new THREE.CanvasTexture(canvas);
  tex.colorSpace = THREE.SRGBColorSpace;
  tex.wrapS = THREE.RepeatWrapping;
  tex.repeat.set(3, 1);
  return tex;
}
