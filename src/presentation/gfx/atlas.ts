import { canvas2d, canvasTexture, seededRandom } from "./common";
import type { UvRect } from "./kit";
import type * as THREE from "three";

const W = 2048;
const H = 1600;
const rect = (x: number, y: number, w: number, h: number): UvRect => [x / W, 1 - (y + h) / H, (x + w) / W, 1 - y / H];

export interface CityAtlas {
  texture: THREE.Texture;
  windows: UvRect[];
  shops: UvRect[];
  signs: UvRect[];
  posters: UvRect[];
  neons: UvRect[];
  white: UvRect;
}

// All businesses below are invented for Noorabad.
const SIGNS: [string, string, string, string][] = [
  ["सागर कैफ़े", "SAGAR CAFE", "#0f4f4a", "#fdf0cf"],
  ["महादेव मेडिकल", "MAHADEV MEDICAL", "#0f6b3c", "#ffffff"],
  ["गणेश प्रोविज़न", "GANESH STORES", "#9c2a1e", "#ffe9a8"],
  ["नूर टेलर्स", "NOOR TAILORS", "#243a7a", "#eef2ff"],
  ["मीठा घर", "MEETHA GHAR SWEETS", "#c4661a", "#fff6dd"],
  ["नीलम साड़ी", "NEELAM SAREES", "#7a1f5c", "#ffe1f3"],
  ["अंबिका हार्डवेयर", "AMBIKA HARDWARE", "#3a3f46", "#ffd34a"],
  ["मानसून चाय", "MONSOON CHAI HOUSE", "#d8a21c", "#2a1606"],
  ["राजू मोबाइल", "RAJU MOBILE POINT", "#12151f", "#53e0ff"],
  ["किरण ऑप्टिकल", "KIRAN OPTICALS", "#e8e4d6", "#1d3a6b"],
  ["बसेरा लॉज", "BASERA LODGE", "#4a1414", "#ffcf8a"],
  ["शिवम जूस", "SHIVAM JUICE CENTRE", "#1d7a2e", "#f6ffd0"],
  ["दीपक बुक डिपो", "DEEPAK BOOK DEPOT", "#1c4d74", "#fbf3dc"],
  ["हीरा ज्वेलर्स", "HEERA JEWELLERS", "#2a0f12", "#f4cd6a"],
  ["सुनील साइकल", "SUNIL CYCLE WORKS", "#d9d2bf", "#8c2016"],
  ["तारा स्टूडियो", "TARA PHOTO STUDIO", "#31204f", "#ffd9f0"]
];

export function buildCityAtlas(): CityAtlas {
  const [c, ctx] = canvas2d(W, H);
  const rand = seededRandom(77);
  ctx.fillStyle = "#000";
  ctx.fillRect(0, 0, W, H);

  // Lit window interiors.
  const windows: UvRect[] = [];
  const winStyles = ["#ffcf8a", "#ffe0ad", "#cfe6ff", "#ffb56b", "#f6e2b8", "#9fc4ff", "#ffd7a0", "#e9f3e4"];
  winStyles.forEach((base, i) => {
    const x = i * 256;
    const g = ctx.createLinearGradient(x, 0, x, 256);
    g.addColorStop(0, base);
    g.addColorStop(1, "#6b4a30");
    ctx.fillStyle = g;
    ctx.fillRect(x, 0, 256, 256);
    // Ceiling lamp or tube light.
    ctx.fillStyle = "#fffdf2";
    if (i % 2) ctx.fillRect(x + 60, 26, 136, 9);
    else {
      const l = ctx.createRadialGradient(x + 150, 60, 2, x + 150, 60, 60);
      l.addColorStop(0, "rgba(255,255,235,1)");
      l.addColorStop(1, "rgba(255,255,235,0)");
      ctx.fillStyle = l;
      ctx.fillRect(x + 80, 0, 150, 130);
    }
    // Furniture silhouettes.
    ctx.fillStyle = "rgba(38,22,14,0.72)";
    ctx.fillRect(x + 20 + rand() * 60, 170, 60 + rand() * 60, 86);
    ctx.fillRect(x + 160, 130 + rand() * 40, 40, 126);
    if (i === 3 || i === 6) {
      ctx.beginPath();
      ctx.arc(x + 128, 140, 22, 0, Math.PI * 2);
      ctx.fill();
      ctx.fillRect(x + 100, 160, 56, 96);
    }
    // Curtains.
    const curtain = ["#7d2430", "#2f5d55", "#a2762e", "#56466e", "#31537a"][i % 5];
    for (const [cx, cw] of [[x, 46 + rand() * 40], [x + 256 - (40 + rand() * 44), 90]] as const) {
      ctx.fillStyle = curtain;
      ctx.globalAlpha = 0.86;
      ctx.fillRect(cx, 0, Math.min(cw, x + 256 - cx), 256);
      ctx.globalAlpha = 0.3;
      ctx.fillStyle = "#000";
      for (let f = 6; f < cw && cx + f < x + 256; f += 16) ctx.fillRect(cx + f, 0, 5, 256);
      ctx.globalAlpha = 1;
    }
    // Window grille.
    ctx.strokeStyle = "rgba(20,14,12,0.85)";
    ctx.lineWidth = 5;
    for (let gx = 1; gx < 4; gx++) {
      ctx.beginPath();
      ctx.moveTo(x + gx * 64, 0);
      ctx.lineTo(x + gx * 64, 256);
      ctx.stroke();
    }
    ctx.beginPath();
    ctx.moveTo(x, 84);
    ctx.lineTo(x + 256, 84);
    ctx.stroke();
    ctx.lineWidth = 12;
    ctx.strokeRect(x + 6, 6, 244, 244);
    windows.push(rect(x + 2, 2, 252, 252));
  });

  // Open shop fronts: shelves of goods under tube light.
  const shops: UvRect[] = [];
  for (let i = 0; i < 4; i++) {
    const x = i * 512;
    const y = 256;
    const g = ctx.createLinearGradient(x, y, x, y + 320);
    g.addColorStop(0, ["#d9bd8c", "#b9c6cc", "#d2ac78", "#c3c9ac"][i]);
    g.addColorStop(1, "#57381f");
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 512, 320);
    ctx.fillStyle = "#fffef4";
    ctx.fillRect(x + 90, y + 14, 330, 10);
    for (let shelf = 0; shelf < 4; shelf++) {
      const sy = y + 52 + shelf * 50;
      ctx.fillStyle = "#3b2616";
      ctx.fillRect(x + 14, sy + 36, 484, 7);
      let gx = x + 22;
      while (gx < x + 480) {
        const w = 10 + rand() * 24;
        const h = 14 + rand() * 22;
        ctx.fillStyle = `hsl(${Math.floor(rand() * 360)},${18 + rand() * 30}%,${22 + rand() * 30}%)`;
        ctx.fillRect(gx, sy + 36 - h, w - 2, h);
        ctx.fillStyle = "rgba(255,255,255,0.45)";
        ctx.fillRect(gx + 2, sy + 40 - h, w - 6, 3);
        gx += w;
      }
    }
    // Shopkeeper silhouette and counter.
    ctx.fillStyle = "#2b1b12";
    ctx.beginPath();
    ctx.arc(x + 180 + rand() * 140, y + 196, 26, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillRect(x + 150 + rand() * 120, y + 218, 74, 60);
    ctx.fillStyle = "#4b2c18";
    ctx.fillRect(x, y + 256, 512, 64);
    ctx.fillStyle = "#86613c";
    ctx.fillRect(x, y + 250, 512, 10);
    // Hanging packets.
    for (let p = 0; p < 18; p++) {
      ctx.fillStyle = `hsl(${Math.floor(rand() * 360)},40%,45%)`;
      ctx.fillRect(x + 12 + p * 27, y + 28, 14, 20 + rand() * 26);
    }
    shops.push(rect(x + 2, y + 2, 508, 316));
  }

  const signs: UvRect[] = [];
  SIGNS.forEach(([hi, en, bg, fg], i) => {
    const x = (i % 4) * 512;
    const y = 576 + Math.floor(i / 4) * 128;
    ctx.fillStyle = bg;
    ctx.fillRect(x, y, 512, 128);
    ctx.strokeStyle = fg;
    ctx.globalAlpha = 0.65;
    ctx.lineWidth = 4;
    ctx.strokeRect(x + 7, y + 7, 498, 114);
    ctx.globalAlpha = 1;
    ctx.fillStyle = fg;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 56px "Noto Sans Devanagari","Nirmala UI","Segoe UI",sans-serif`;
    ctx.fillText(hi, x + 256, y + 48, 470);
    ctx.font = `700 28px "Segoe UI",system-ui,sans-serif`;
    ctx.fillText(en, x + 256, y + 98, 470);
    // Weathering.
    for (let s = 0; s < 60; s++) {
      ctx.fillStyle = `rgba(0,0,0,${rand() * 0.14})`;
      ctx.fillRect(x + rand() * 512, y + rand() * 128, 1 + rand() * 3, 6 + rand() * 30);
    }
    signs.push(rect(x + 2, y + 2, 508, 124));
  });

  const posters: UvRect[] = [];
  const posterText: [string, string][] = [
    ["मेला", "RIVER FAIR"], ["सर्कस", "STAR CIRCUS"], ["संगीत", "MUSIC NIGHT"], ["सेल", "MONSOON SALE"],
    ["कुश्ती", "WRESTLING"], ["नाटक", "STAGE PLAY"], ["योग", "YOGA CAMP"], ["ट्यूशन", "TUITION"]
  ];
  posterText.forEach(([hi, en], i) => {
    const x = i * 256;
    const y = 1088;
    const hue = Math.floor(rand() * 360);
    ctx.fillStyle = `hsl(${hue},62%,46%)`;
    ctx.fillRect(x, y, 256, 320);
    ctx.fillStyle = "#f7edd3";
    ctx.fillRect(x + 12, y + 12, 232, 74);
    ctx.fillStyle = "#1b1210";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `900 44px "Noto Sans Devanagari","Nirmala UI",sans-serif`;
    ctx.fillText(hi, x + 128, y + 50);
    ctx.fillStyle = `hsl(${(hue + 180) % 360},70%,62%)`;
    ctx.beginPath();
    ctx.arc(x + 128, y + 176, 70, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f7edd3";
    ctx.font = "800 26px sans-serif";
    ctx.fillText(en, x + 128, y + 282, 232);
    // Torn, rain-stained paper.
    for (let s = 0; s < 40; s++) {
      ctx.fillStyle = `rgba(220,210,190,${rand() * 0.3})`;
      ctx.fillRect(x + rand() * 250, y + rand() * 316, 2 + rand() * 18, 2 + rand() * 9);
    }
    posters.push(rect(x + 2, y + 2, 252, 316));
  });

  ctx.fillStyle = "#fff";
  ctx.fillRect(0, 1408, 64, 64);
  const white = rect(16, 1424, 32, 32);

  const neons: UvRect[] = [];
  const neonText: [string, string][] = [
    ["होटल", "#ff3d7a"], ["CHAI", "#ffb030"], ["बार", "#46e0ff"], ["PCO · STD", "#ffe23a"],
    ["दवा", "#46ff8e"], ["LODGE", "#ff5a3c"], ["PAAN", "#8dff4a"], ["24 HRS", "#b98cff"]
  ];
  neonText.forEach(([txt, color], i) => {
    const x = i * 256;
    const y = 1472;
    ctx.fillStyle = "#08080c";
    ctx.fillRect(x, y, 256, 128);
    ctx.save();
    ctx.shadowColor = color;
    ctx.shadowBlur = 20;
    ctx.strokeStyle = color;
    ctx.lineWidth = 5;
    ctx.strokeRect(x + 14, y + 14, 228, 100);
    ctx.fillStyle = color;
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    ctx.font = `800 ${txt.length > 6 ? 40 : 58}px "Noto Sans Devanagari","Nirmala UI","Segoe UI",sans-serif`;
    ctx.fillText(txt, x + 128, y + 66, 205);
    ctx.fillText(txt, x + 128, y + 66, 205);
    ctx.restore();
    neons.push(rect(x + 2, y + 2, 252, 124));
  });

  const texture = canvasTexture(c);
  texture.anisotropy = 8;
  return { texture, windows, shops, signs, posters, neons, white };
}
