import * as THREE from "three";

export interface JeepTexturePack {
  paintMap: THREE.CanvasTexture;
  paintRough: THREE.CanvasTexture;
  paintBump: THREE.CanvasTexture;
  treadMap: THREE.CanvasTexture;
  treadBump: THREE.CanvasTexture;
  hubMap: THREE.CanvasTexture;
  hubBump: THREE.CanvasTexture;
  tailLensMap: THREE.CanvasTexture;
  bumperMap: THREE.CanvasTexture;
  bumperRough: THREE.CanvasTexture;
  contactShadowMap: THREE.CanvasTexture;
}

let cachedPack: JeepTexturePack | null = null;

function makeRand(seed = 1994): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

export function getJeepTexturePack(): JeepTexturePack {
  if (cachedPack) return cachedPack;
  const rand = makeRand(2711);

  // 1. Weathered Crimson Jeep Paint (grime gradient + panel seams + rivets + rain speckle)
  const pSize = 256;
  const pCan = document.createElement("canvas");
  pCan.width = pCan.height = pSize;
  const pCtx = pCan.getContext("2d")!;

  const pGrad = pCtx.createLinearGradient(0, 0, 0, pSize);
  pGrad.addColorStop(0.0, "#b82a22");
  pGrad.addColorStop(0.55, "#9f221b");
  pGrad.addColorStop(0.82, "#73201b");
  pGrad.addColorStop(1.0, "#4a241c"); // lower road grime
  pCtx.fillStyle = pGrad;
  pCtx.fillRect(0, 0, pSize, pSize);

  // Subtle vertical panel seam lines & tiny rivets
  pCtx.strokeStyle = "rgba(24,8,6,0.45)";
  pCtx.lineWidth = 2;
  for (const sx of [64, 192]) {
    pCtx.beginPath();
    pCtx.moveTo(sx, 0);
    pCtx.lineTo(sx, pSize);
    pCtx.stroke();
  }
  pCtx.fillStyle = "rgba(22,8,6,0.42)";
  for (let ry = 16; ry < pSize; ry += 28) {
    pCtx.beginPath(); pCtx.arc(58, ry, 1.5, 0, Math.PI * 2); pCtx.fill();
    pCtx.beginPath(); pCtx.arc(198, ry, 1.5, 0, Math.PI * 2); pCtx.fill();
  }

  // Fine mud splash along bottom edge
  for (let i = 0; i < 420; i++) {
    const x = rand() * pSize;
    const y = pSize * (0.58 + rand() * 0.42);
    const r = 0.8 + rand() * 2.6;
    pCtx.fillStyle = `rgba(52,36,24,${0.12 + rand() * 0.24})`;
    pCtx.beginPath();
    pCtx.arc(x, y, r, 0, Math.PI * 2);
    pCtx.fill();
  }

  // Roughness & bump maps with rain droplets speckle!
  const prCan = document.createElement("canvas");
  prCan.width = prCan.height = pSize;
  const prCtx = prCan.getContext("2d")!;
  const rGrad = prCtx.createLinearGradient(0, 0, 0, pSize);
  rGrad.addColorStop(0.0, "#424242"); // glossy wet top
  rGrad.addColorStop(0.75, "#5c5c5c");
  rGrad.addColorStop(1.0, "#9e9e9e"); // rougher muddy bottom
  prCtx.fillStyle = rGrad;
  prCtx.fillRect(0, 0, pSize, pSize);

  const pbCan = document.createElement("canvas");
  pbCan.width = pbCan.height = pSize;
  const pbCtx = pbCan.getContext("2d")!;
  pbCtx.fillStyle = "#808080";
  pbCtx.fillRect(0, 0, pSize, pSize);
  for (let i = 0; i < 550; i++) {
    const x = rand() * pSize;
    const y = rand() * pSize;
    const r = 0.8 + rand() * 1.9;
    prCtx.fillStyle = "rgba(18,18,18,0.65)"; // wet drop gloss
    prCtx.beginPath(); prCtx.arc(x, y, r, 0, Math.PI * 2); prCtx.fill();
    pbCtx.fillStyle = "rgba(210,210,210,0.75)"; // subtle raised drop bump
    pbCtx.beginPath(); pbCtx.arc(x, y, r, 0, Math.PI * 2); pbCtx.fill();
  }

  // 2. Knobby Off-Road Tyre Tread (map + bump)
  const tCan = document.createElement("canvas");
  tCan.width = 256; tCan.height = 128;
  const tCtx = tCan.getContext("2d")!;
  const tbCan = document.createElement("canvas");
  tbCan.width = 256; tbCan.height = 128;
  const tbCtx = tbCan.getContext("2d")!;

  tCtx.fillStyle = "#16181a";
  tCtx.fillRect(0, 0, 256, 128);
  tbCtx.fillStyle = "#222222";
  tbCtx.fillRect(0, 0, 256, 128);

  // Interlocking off-road tread lugs + subtle dusty grooves
  for (let i = 0; i < 16; i++) {
    const x = i * 16;
    const off = i % 2 === 0 ? 0 : 8;
    // Outer shoulder lugs
    tCtx.fillStyle = "#232629";
    tbCtx.fillStyle = "#dcdcdc";
    tCtx.fillRect(x + 2, 4, 11, 28);
    tbCtx.fillRect(x + 2, 4, 11, 28);
    tCtx.fillRect(x + 2, 96, 11, 28);
    tbCtx.fillRect(x + 2, 96, 11, 28);
    // Center staggered chevron lugs
    tCtx.fillRect((x + off + 2) % 256, 38, 10, 22);
    tbCtx.fillRect((x + off + 2) % 256, 38, 10, 22);
    tCtx.fillRect((x + 8 - off + 256) % 256, 68, 10, 22);
    tbCtx.fillRect((x + 8 - off + 256) % 256, 68, 10, 22);
    // Subtle dusty wet crease
    tCtx.fillStyle = "rgba(62,56,48,0.22)";
    tCtx.fillRect(x + 13, 0, 3, 128);
  }
  const treadMap = new THREE.CanvasTexture(tCan);
  treadMap.wrapS = treadMap.wrapT = THREE.RepeatWrapping;
  treadMap.repeat.set(2, 1);
  treadMap.colorSpace = THREE.SRGBColorSpace;
  const treadBump = new THREE.CanvasTexture(tbCan);
  treadBump.wrapS = treadBump.wrapT = THREE.RepeatWrapping;
  treadBump.repeat.set(2, 1);

  // 3. Detailed Sidewall + Dished Steel Wheel + 5-Lug Hub Cap
  const hSize = 256;
  const hCan = document.createElement("canvas");
  hCan.width = hCan.height = hSize;
  const hCtx = hCan.getContext("2d")!;
  const hbCan = document.createElement("canvas");
  hbCan.width = hbCan.height = hSize;
  const hbCtx = hbCan.getContext("2d")!;
  const cx = hSize / 2;
  const cy = hSize / 2;

  // Rubber sidewall base
  hCtx.fillStyle = "#191b1d";
  hCtx.fillRect(0, 0, hSize, hSize);
  hbCtx.fillStyle = "#404040";
  hbCtx.fillRect(0, 0, hSize, hSize);

  // Outer rubber shoulder scallops (tread wrap!)
  for (let i = 0; i < 24; i++) {
    const a = (i / 24) * Math.PI * 2;
    const x1 = cx + Math.cos(a) * 112;
    const y1 = cy + Math.sin(a) * 112;
    const x2 = cx + Math.cos(a) * 126;
    const y2 = cy + Math.sin(a) * 126;
    hCtx.strokeStyle = "#26292c";
    hCtx.lineWidth = 8;
    hCtx.beginPath(); hCtx.moveTo(x1, y1); hCtx.lineTo(x2, y2); hCtx.stroke();
    hbCtx.strokeStyle = "#c8c8c8";
    hbCtx.lineWidth = 8;
    hbCtx.beginPath(); hbCtx.moveTo(x1, y1); hbCtx.lineTo(x2, y2); hbCtx.stroke();
  }

  // Subtle sidewall rib ring + faint dusty white lettering dashes
  hCtx.strokeStyle = "#2d3033";
  hCtx.lineWidth = 3;
  hCtx.beginPath(); hCtx.arc(cx, cy, 95, 0, Math.PI * 2); hCtx.stroke();
  hCtx.strokeStyle = "rgba(180,174,162,0.34)";
  hCtx.setLineDash([7, 5]);
  hCtx.lineWidth = 3;
  hCtx.beginPath(); hCtx.arc(cx, cy, 90, 0.3, 1.8); hCtx.stroke();
  hCtx.beginPath(); hCtx.arc(cx, cy, 90, 3.4, 4.8); hCtx.stroke();
  hCtx.setLineDash([]);

  // Outer steel rim bead lip
  const rimGrad = hCtx.createRadialGradient(cx, cy, 18, cx, cy, 74);
  rimGrad.addColorStop(0.0, "#636b70");
  rimGrad.addColorStop(0.32, "#a8b1b5");
  rimGrad.addColorStop(0.68, "#7e868c");
  rimGrad.addColorStop(0.92, "#b8c0c4");
  rimGrad.addColorStop(1.0, "#4c5257");
  hCtx.fillStyle = rimGrad;
  hCtx.beginPath(); hCtx.arc(cx, cy, 72, 0, Math.PI * 2); hCtx.fill();
  hbCtx.fillStyle = "#b0b0b0";
  hbCtx.beginPath(); hbCtx.arc(cx, cy, 72, 0, Math.PI * 2); hbCtx.fill();

  // Dark dished rim ventilation slots (5 curved openings)
  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2 + 0.3;
    hCtx.strokeStyle = "#202428";
    hCtx.lineWidth = 10;
    hCtx.beginPath(); hCtx.arc(cx, cy, 50, a - 0.25, a + 0.25); hCtx.stroke();
    hbCtx.strokeStyle = "#181818";
    hbCtx.lineWidth = 10;
    hbCtx.beginPath(); hbCtx.arc(cx, cy, 50, a - 0.25, a + 0.25); hbCtx.stroke();
  }

  // Center raised metal hub + 5 chrome lug nuts!
  hCtx.fillStyle = "#52585d";
  hCtx.beginPath(); hCtx.arc(cx, cy, 24, 0, Math.PI * 2); hCtx.fill();
  hCtx.fillStyle = "#cfd5d8";
  hCtx.beginPath(); hCtx.arc(cx, cy, 13, 0, Math.PI * 2); hCtx.fill();
  hbCtx.fillStyle = "#f0f0f0";
  hbCtx.beginPath(); hbCtx.arc(cx, cy, 13, 0, Math.PI * 2); hbCtx.fill();

  for (let i = 0; i < 5; i++) {
    const a = (i / 5) * Math.PI * 2;
    const lx = cx + Math.cos(a) * 32;
    const ly = cy + Math.sin(a) * 32;
    hCtx.fillStyle = "#282c30";
    hCtx.beginPath(); hCtx.arc(lx, ly, 6.2, 0, Math.PI * 2); hCtx.fill();
    hCtx.fillStyle = "#e4e8ea";
    hCtx.beginPath(); hCtx.arc(lx, ly, 4.2, 0, Math.PI * 2); hCtx.fill();
    hbCtx.fillStyle = "#ffffff";
    hbCtx.beginPath(); hbCtx.arc(lx, ly, 4.5, 0, Math.PI * 2); hbCtx.fill();
  }

  // 4. Multi-Chamber Detailed Tail Lamp Lens (ruby red brake, amber signal, clear reverse)
  const lCan = document.createElement("canvas");
  lCan.width = 128; lCan.height = 64;
  const lCtx = lCan.getContext("2d")!;
  lCtx.fillStyle = "#181a1c";
  lCtx.fillRect(0, 0, 128, 64);
  // Brake / tail chamber (ruby red)
  const brkG = lCtx.createRadialGradient(34, 32, 4, 34, 32, 28);
  brkG.addColorStop(0, "#ff5538");
  brkG.addColorStop(0.6, "#b81a12");
  brkG.addColorStop(1, "#5c0b08");
  lCtx.fillStyle = brkG;
  lCtx.fillRect(6, 6, 56, 52);
  // Amber indicator chamber
  const ambG = lCtx.createRadialGradient(84, 32, 4, 84, 32, 22);
  ambG.addColorStop(0, "#ffc247");
  ambG.addColorStop(0.7, "#c96e10");
  ambG.addColorStop(1, "#663404");
  lCtx.fillStyle = ambG;
  lCtx.fillRect(66, 6, 36, 52);
  // Crisp white reverse chamber
  lCtx.fillStyle = "#e8e8e4";
  lCtx.fillRect(106, 6, 16, 52);
  // Fresnel lens horizontal ribs
  lCtx.fillStyle = "rgba(255,255,255,0.16)";
  for (let y = 8; y < 58; y += 6) {
    lCtx.fillRect(6, y, 116, 2);
  }
  // Black divider gaskets
  lCtx.fillStyle = "#181a1c";
  lCtx.fillRect(62, 4, 4, 56);
  lCtx.fillRect(102, 4, 4, 56);

  // 5. Brushed Weathered Steel Bumper
  const bCan = document.createElement("canvas");
  bCan.width = 256; bCan.height = 64;
  const bCtx = bCan.getContext("2d")!;
  bCtx.fillStyle = "#8e969c";
  bCtx.fillRect(0, 0, 256, 64);
  const brCan = document.createElement("canvas");
  brCan.width = 256; brCan.height = 64;
  const brCtx = brCan.getContext("2d")!;
  brCtx.fillStyle = "#626262";
  brCtx.fillRect(0, 0, 256, 64);
  for (let i = 0; i < 160; i++) {
    const y = rand() * 64;
    bCtx.fillStyle = `rgba(${rand() > 0.5 ? 210 : 58},${rand() > 0.5 ? 215 : 62},${rand() > 0.5 ? 220 : 65},0.14)`;
    bCtx.fillRect(0, y, 256, 1.5);
    brCtx.fillStyle = `rgba(${rand() > 0.5 ? 140 : 40},${rand() > 0.5 ? 140 : 40},${rand() > 0.5 ? 140 : 40},0.2)`;
    brCtx.fillRect(rand() * 256, y, 30, 2);
  }

  // 6. Soft Grounded Oval Contact Shadow (all quality tiers!)
  const sCan = document.createElement("canvas");
  sCan.width = 128; sCan.height = 256;
  const sCtx = sCan.getContext("2d")!;
  sCtx.clearRect(0, 0, 128, 256);
  const sg = sCtx.createRadialGradient(64, 128, 12, 64, 128, 62);
  sg.addColorStop(0.0, "rgba(4,6,9,0.78)");
  sg.addColorStop(0.55, "rgba(4,6,9,0.46)");
  sg.addColorStop(1.0, "rgba(4,6,9,0)");
  sCtx.save();
  sCtx.translate(64, 128);
  sCtx.scale(0.95, 1.9);
  sCtx.translate(-64, -128);
  sCtx.fillStyle = sg;
  sCtx.fillRect(0, 0, 128, 256);
  sCtx.restore();

  const makeTex = (canvas: HTMLCanvasElement, srgb = true) => {
    const t = new THREE.CanvasTexture(canvas);
    if (srgb) t.colorSpace = THREE.SRGBColorSpace;
    t.anisotropy = 4;
    return t;
  };

  cachedPack = {
    paintMap: makeTex(pCan, true),
    paintRough: makeTex(prCan, false),
    paintBump: makeTex(pbCan, false),
    treadMap,
    treadBump,
    hubMap: makeTex(hCan, true),
    hubBump: makeTex(hbCan, false),
    tailLensMap: makeTex(lCan, true),
    bumperMap: makeTex(bCan, true),
    bumperRough: makeTex(brCan, false),
    contactShadowMap: makeTex(sCan, true)
  };
  return cachedPack;
}
