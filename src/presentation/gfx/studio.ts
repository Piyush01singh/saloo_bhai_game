import * as THREE from "three";
import { mergeGeometries } from "three/examples/jsm/utils/BufferGeometryUtils.js";
import { NOORABAD_BUILDINGS } from "../../systems/world/noorabad";
import type { AABB, QualityTier } from "../../contracts";
import { canvas2d, canvasTexture, REFLECT_LAYER, seededRandom } from "./common";
import { CityBatches, MeshBatch, rgb, trs, type Color3, type UvRect } from "./kit";
import { createBeamMaterial, createHalos, type Glow } from "./lamps";
import { worldUniforms } from "./surfaces";

/**
 * Noorabad Film Studio, the lot at the corner where the service road turns north.
 * Every company, film and poster here is invented.
 * Solid parts take their footprint from the `b.studio_*` colliders, so what a car hits is what it sees.
 */
export interface FilmStudio {
  group: THREE.Group;
  setTier(tier: QualityTier): void;
}

interface StudioContext {
  /** The city's shared materials. */
  materials: Record<string, THREE.Material>;
  batches: CityBatches;
  glows: Glow[];
}

const AW = 2048;
const AH = 1536;
const rect = (x: number, y: number, w: number, h: number): UvRect => [x / AW, 1 - (y + h) / AH, (x + w) / AW, 1 - y / AH];

const DEVA = `"Noto Sans Devanagari","Nirmala UI","Segoe UI",sans-serif`;
const LATIN = `"Segoe UI",system-ui,Arial,sans-serif`;

/** One canvas for every painted thing on the lot. */
function paintAtlas() {
  const [c, ctx] = canvas2d(AW, AH);
  const rand = seededRandom(1958);
  ctx.textAlign = "center";
  ctx.textBaseline = "middle";

  const text = (s: string, x: number, y: number, size: number, color: string, max: number, family = LATIN, weight = 900) => {
    ctx.font = `${weight} ${size}px ${family}`;
    ctx.fillStyle = color;
    ctx.fillText(s, x, y, max);
  };

  // Gate sign: a strip of film with the name in the frame.
  ctx.fillStyle = "#0b0b0e";
  ctx.fillRect(0, 0, 1536, 512);
  ctx.fillStyle = "#efe6cf";
  for (let x = 18; x < 1536; x += 58) {
    ctx.fillRect(x, 14, 30, 30);
    ctx.fillRect(x, 468, 30, 30);
  }
  const bg = ctx.createLinearGradient(0, 58, 0, 454);
  bg.addColorStop(0, "#561016");
  bg.addColorStop(1, "#2a070c");
  ctx.fillStyle = bg;
  ctx.fillRect(22, 58, 1492, 396);
  ctx.strokeStyle = "#f2b93b";
  ctx.lineWidth = 6;
  ctx.strokeRect(36, 72, 1464, 368);
  text("★  NOORABAD  ★", 768, 122, 96, "#ffc64a", 1300);
  text("FILM STUDIO", 768, 258, 210, "#fff6e4", 1420);
  text("नूराबाद फ़िल्म स्टूडियो", 768, 394, 82, "#ffd477", 1300, DEVA, 800);

  // Film reel emblem, holes cut through.
  const reel = (cx: number, cy: number, r: number) => {
    ctx.fillStyle = "#e9b64a";
    ctx.beginPath();
    ctx.arc(cx, cy, r, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#17120e";
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.9, 0, Math.PI * 2);
    ctx.fill();
    ctx.fillStyle = "#f4d585";
    for (let i = 0; i < 5; i++) {
      const a = (i / 5) * Math.PI * 2 - Math.PI / 2;
      ctx.beginPath();
      ctx.arc(cx + Math.cos(a) * r * 0.54, cy + Math.sin(a) * r * 0.54, r * 0.27, 0, Math.PI * 2);
      ctx.fill();
    }
    ctx.beginPath();
    ctx.arc(cx, cy, r * 0.13, 0, Math.PI * 2);
    ctx.fill();
  };
  reel(1792, 256, 248);

  // Posters for films that do not exist.
  const poster = (i: number, hi: string, en: string, sky: [string, string], line: string, art: (x: number) => void) => {
    const x = i * 384;
    const y = 512;
    const g = ctx.createLinearGradient(0, y, 0, y + 512);
    g.addColorStop(0, sky[0]);
    g.addColorStop(1, sky[1]);
    ctx.fillStyle = g;
    ctx.fillRect(x, y, 384, 512);
    art(x);
    ctx.fillStyle = "rgba(10,6,8,0.78)";
    ctx.fillRect(x, y + 372, 384, 140);
    text(hi, x + 192, y + 405, 54, "#ffd463", 350, DEVA);
    text(en, x + 192, y + 457, 40, "#fff7ea", 350);
    text(line, x + 192, y + 494, 19, "#cbbfae", 340, LATIN, 600);
    ctx.strokeStyle = "#f3e8cc";
    ctx.lineWidth = 10;
    ctx.strokeRect(x + 7, y + 7, 370, 498);
  };
  const disc = (x: number, y: number, r: number, color: string) => {
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.arc(x, y, r, 0, Math.PI * 2);
    ctx.fill();
  };
  poster(0, "बारिश का शहर", "CITY OF RAIN", ["#123a63", "#2f8a94"], "A NOORABAD PICTURES ROMANCE", (x) => {
    disc(x + 270, 620, 56, "#f6e7b4");
    ctx.fillStyle = "#0c1c2c";
    for (let i = 0; i < 8; i++) ctx.fillRect(x + 14 + i * 46, 760 - rand() * 90, 40, 130);
    // A couple under one umbrella.
    ctx.fillStyle = "#c92f3c";
    ctx.beginPath();
    ctx.arc(x + 170, 716, 112, Math.PI, 0);
    ctx.fill();
    ctx.fillStyle = "#140d12";
    ctx.fillRect(x + 168, 712, 6, 110);
    for (const [cx, w] of [[132, 52], [212, 46]]) {
      disc(x + cx, 750, 24, "#140d12");
      ctx.fillRect(x + cx - w / 2, 772, w, 112);
    }
    ctx.strokeStyle = "rgba(225,240,255,0.5)";
    ctx.lineWidth = 2;
    for (let i = 0; i < 60; i++) {
      const rx = x + 20 + rand() * 340;
      const ry = 520 + rand() * 340;
      ctx.beginPath();
      ctx.moveTo(rx, ry);
      ctx.lineTo(rx - 8, ry + 26);
      ctx.stroke();
    }
  });
  poster(1, "आख़िरी लोकल", "THE LAST LOCAL", ["#7a1b12", "#f08a24"], "ONE NIGHT · ONE TRAIN", (x) => {
    disc(x + 192, 660, 128, "#ffd35a");
    ctx.fillStyle = "#160b0a";
    ctx.beginPath();
    ctx.roundRect(x + 100, 640, 184, 200, 34);
    ctx.fill();
    ctx.fillStyle = "#ffdf8a";
    ctx.fillRect(x + 122, 668, 60, 62);
    ctx.fillRect(x + 202, 668, 60, 62);
    disc(x + 138, 790, 17, "#fff6d0");
    disc(x + 246, 790, 17, "#fff6d0");
    ctx.strokeStyle = "#160b0a";
    ctx.lineWidth = 10;
    for (const s of [-1, 1]) {
      ctx.beginPath();
      ctx.moveTo(x + 192 + s * 60, 838);
      ctx.lineTo(x + 192 + s * 170, 884);
      ctx.stroke();
    }
  });
  poster(2, "नीली पतंग", "THE BLUE KITE", ["#e9b93f", "#d6562c"], "A FAMILY ADVENTURE", (x) => {
    ctx.fillStyle = "#1f57b0";
    ctx.beginPath();
    ctx.moveTo(x + 230, 540);
    ctx.lineTo(x + 328, 650);
    ctx.lineTo(x + 230, 780);
    ctx.lineTo(x + 132, 650);
    ctx.fill();
    ctx.strokeStyle = "#f8efd8";
    ctx.lineWidth = 4;
    ctx.beginPath();
    ctx.moveTo(x + 230, 540);
    ctx.lineTo(x + 230, 780);
    ctx.moveTo(x + 132, 650);
    ctx.quadraticCurveTo(x + 230, 610, x + 328, 650);
    ctx.stroke();
    ctx.lineWidth = 3;
    ctx.beginPath();
    ctx.moveTo(x + 230, 780);
    ctx.quadraticCurveTo(x + 210, 850, x + 96, 832);
    ctx.stroke();
    // A child on a rooftop holding the string.
    ctx.fillStyle = "#3a1710";
    ctx.fillRect(x + 20, 858, 160, 30);
    disc(x + 90, 786, 22, "#3a1710");
    ctx.fillRect(x + 72, 806, 36, 56);
  });

  // Clapperboard face.
  ctx.fillStyle = "#121316";
  ctx.fillRect(1152, 512, 512, 384);
  ctx.strokeStyle = "#f4f1e8";
  ctx.lineWidth = 6;
  ctx.strokeRect(1164, 524, 488, 360);
  for (const [x0, y0, x1, y1] of [[1164, 620, 1652, 620], [1164, 722, 1652, 722], [1164, 804, 1652, 804], [1408, 722, 1408, 884]]) {
    ctx.beginPath();
    ctx.moveTo(x0, y0);
    ctx.lineTo(x1, y1);
    ctx.stroke();
  }
  text("NOORABAD PICTURES", 1408, 574, 44, "#ffffff", 450);
  text("बारिश का शहर", 1408, 672, 62, "#ffffff", 450, DEVA);
  text("SCENE 27", 1286, 764, 40, "#ffffff", 220);
  text("TAKE 3", 1530, 764, 40, "#ffffff", 220);
  text("NIGHT · EXT", 1286, 845, 32, "#ffffff", 220);
  text("ROLL 8", 1530, 845, 32, "#ffffff", 220);

  // Stage numbers, painted straight onto a cream patch of wall.
  const stageNumber = (y: number, n: string) => {
    disc(1792, y + 128, 126, "#efe4c8");
    ctx.strokeStyle = "#8c2620";
    ctx.lineWidth = 12;
    ctx.beginPath();
    ctx.arc(1792, y + 128, 114, 0, Math.PI * 2);
    ctx.stroke();
    text("STAGE", 1792, y + 58, 36, "#8c2620", 160);
    text(n, 1792, y + 152, 172, "#8c2620", 180);
  };
  stageNumber(512, "1");
  stageNumber(768, "2");

  ctx.fillStyle = "#8c2a26";
  ctx.fillRect(1152, 896, 384, 96);
  text("DIRECTOR", 1344, 946, 64, "#fff3da", 350);

  ctx.fillStyle = "#e8b526";
  ctx.fillRect(0, 1024, 640, 160);
  ctx.strokeStyle = "#1a140c";
  ctx.lineWidth = 8;
  ctx.strokeRect(10, 1034, 620, 140);
  text("शूटिंग चालू है", 320, 1078, 58, "#1a140c", 580, DEVA);
  text("SHOOTING IN PROGRESS", 320, 1138, 42, "#1a140c", 580);

  text("VANITY 1", 896, 1056, 62, "#8c2620", 250);
  text("VANITY 2", 896, 1136, 62, "#8c2620", 250);

  // Painted sunset cloth seen through the open stage door.
  const sun = ctx.createLinearGradient(0, 1184, 0, 1536);
  sun.addColorStop(0, "#43357a");
  sun.addColorStop(0.55, "#e8705a");
  sun.addColorStop(1, "#ffcf7a");
  ctx.fillStyle = sun;
  ctx.fillRect(0, 1184, 768, 352);
  disc(500, 1400, 62, "#fff0b8");
  ctx.fillStyle = "#4a2340";
  ctx.beginPath();
  ctx.moveTo(0, 1536);
  for (let x = 0; x <= 768; x += 96) ctx.lineTo(x, 1420 + (x % 192 ? 70 : 0) - rand() * 40);
  ctx.lineTo(768, 1536);
  ctx.fill();

  const texture = canvasTexture(c);
  texture.anisotropy = 8;
  return {
    texture,
    gate: rect(0, 0, 1536, 512),
    reel: rect(1536, 0, 512, 512),
    posters: [0, 1, 2].map((i) => rect(i * 384 + 2, 514, 380, 508)),
    clapper: rect(1154, 514, 508, 380),
    stages: [rect(1664, 512, 256, 256), rect(1664, 768, 256, 256)],
    director: rect(1152, 896, 384, 96),
    shooting: rect(0, 1024, 640, 160),
    vans: [rect(768, 1016, 256, 80), rect(768, 1096, 256, 80)],
    sunset: rect(2, 1186, 764, 348)
  };
}

const plane = new THREE.PlaneGeometry(1, 1);
const cylinder = new THREE.CylinderGeometry(0.5, 0.5, 1, 12);
const cone = new THREE.ConeGeometry(0.5, 1, 12);
const halfDisc = new THREE.CircleGeometry(0.5, 12, 0, Math.PI);
const UP = new THREE.Vector3(0, 1, 0);

/** Barrel vault: arched skin along local Z, plus the two arched gable ends. Base at y = 0. */
function vault(span: number, rise: number, length: number): { skin: THREE.BufferGeometry; ends: THREE.BufferGeometry } {
  const steps = 16;
  const skin = new THREE.CylinderGeometry(0.5, 0.5, 1, steps, 1, true, Math.PI / 2, Math.PI);
  skin.rotateX(-Math.PI / 2);
  skin.scale(span, rise * 2, length);
  skin.computeVertexNormals();
  const front = new THREE.CircleGeometry(0.5, steps, 0, Math.PI);
  front.scale(span, rise * 2, 1);
  const back = front.clone().rotateY(Math.PI);
  front.translate(0, 0, length / 2);
  back.translate(0, 0, -length / 2);
  const ends = mergeGeometries([front, back])!;
  front.dispose();
  back.dispose();
  return { skin, ends };
}

export function buildFilmStudio(ctx: StudioContext): FilmStudio {
  const atlas = paintAtlas();
  const group = new THREE.Group();
  group.name = "film_studio";

  const walls = new MeshBatch();
  const metal = new MeshBatch();
  const trim = new MeshBatch();
  const signs = new MeshBatch();
  const lit = new MeshBatch();
  const halos: { x: number; y: number; z: number; color: string; size: number; power: number }[] = [];
  const beams: { from: THREE.Vector3; to: THREE.Vector3 }[] = [];
  const cones: { from: THREE.Vector3; dir: THREE.Vector3 }[] = [];

  const solid = (id: string): AABB => NOORABAD_BUILDINGS.find((b) => b.id === id)!.bounds;
  const mid = (b: AABB) => [(b.minX + b.maxX) / 2, (b.minZ + b.maxZ) / 2] as const;

  const halo = (x: number, y: number, z: number, color = "#ffd59a", size = 2.2, power = 0.8) => halos.push({ x, y, z, color, size, power });

  /** Round bar between two points. */
  const tube = (batch: MeshBatch, a: [number, number, number], b: [number, number, number], d: number, color: Color3) => {
    const va = new THREE.Vector3(...a);
    const dir = new THREE.Vector3(...b).sub(va);
    const len = dir.length();
    const q = new THREE.Quaternion().setFromUnitVectors(UP, dir.normalize());
    batch.add(cylinder, new THREE.Matrix4().compose(va.addScaledVector(dir, len / 2), q, new THREE.Vector3(d, len, d)), color);
  };

  /** Local space of something facing `yaw`: u to the viewer's right, y up, n toward the viewer. */
  const frame = (x: number, z: number, yaw: number) => {
    const wx = (u: number, n: number) => x + Math.cos(yaw) * u + Math.sin(yaw) * n;
    const wz = (u: number, n: number) => z - Math.sin(yaw) * u + Math.cos(yaw) * n;
    return {
      wx,
      wz,
      yaw,
      at: (u: number, y: number, n: number): [number, number, number] => [wx(u, n), y, wz(u, n)],
      box(batch: MeshBatch, u: number, y: number, n: number, w: number, h: number, d: number, color: Color3, pitch = 0, roll = 0) {
        batch.box(wx(u, n), y, wz(u, n), w, h, d, color, yaw, pitch, roll);
      },
      quad(batch: MeshBatch, u: number, y: number, n: number, w: number, h: number, color: Color3, uv?: UvRect, pitch = 0) {
        batch.add(plane, trs(wx(u, n), y, wz(u, n), pitch, yaw, 0, w, h, 1), color, uv);
      },
      /** Painted sign, `k` is its brightness. */
      sign(u: number, y: number, n: number, w: number, h: number, uv: UvRect, k: number) {
        signs.add(plane, trs(wx(u, n), y, wz(u, n), 0, yaw, 0, w, h, 1), [k, k, k], uv);
      },
      add(batch: MeshBatch, geo: THREE.BufferGeometry, u: number, y: number, n: number, w: number, h: number, d: number, color: Color3, turn = 0) {
        batch.add(geo, trs(wx(u, n), y, wz(u, n), 0, yaw + turn, 0, w, h, d), color);
      }
    };
  };
  type Frame = ReturnType<typeof frame>;

  /** Bent-arm sign lamp reaching out above a painted panel. */
  const signLamp = (f: Frame, u: number, y: number, n: number) => {
    tube(metal, f.at(u, y + 0.15, n), f.at(u, y + 0.3, n + 0.7), 0.07, rgb("#2b2f36"));
    f.box(metal, u, y + 0.27, n + 0.78, 0.36, 0.16, 0.24, rgb("#23262c"), -0.5);
    f.box(lit, u, y + 0.17, n + 0.76, 0.24, 0.05, 0.16, rgb("#ffe0a8", 4), -0.5);
    halo(f.wx(u, n + 0.8), y + 0.14, f.wz(u, n + 0.8), "#ffd59a", 1.5, 0.55);
  };

  const cream = rgb("#d9c9a2");
  const sand = rgb("#c4ad84");
  const red = rgb("#8c2a26");
  const gold = rgb("#c99a3a");
  const dark = rgb("#24272c");
  const steel = rgb("#6c737c");
  const black = rgb("#121316");

  // === Entrance gate, set across the corner so both approaches read it ===
  {
    const west = solid("b.studio_gate_west");
    const east = solid("b.studio_gate_east");
    const [ax, az] = mid(west);
    const [bx, bz] = mid(east);
    const half = Math.hypot(ax - bx, az - bz) / 2;
    const f = frame((ax + bx) / 2, (az + bz) / 2, -Math.PI * 0.75);

    for (const u of [-half, half]) {
      f.box(walls, u, 0.45, 0, 1.75, 0.9, 1.75, red);
      f.box(walls, u, 6.2, 0, 1.4, 10.6, 1.4, cream);
      for (const k of [-0.36, 0, 0.36]) f.box(trim, u + k, 3.9, 0.71, 0.14, 5.4, 0.06, red);
      f.box(trim, u, 11.6, 0, 1.75, 0.28, 1.75, gold);
      f.box(walls, u, 11.95, 0, 1.2, 0.45, 1.2, cream);
      f.box(trim, u, 12.27, 0, 0.8, 0.22, 0.8, gold);
      f.box(lit, u, 12.62, 0, 0.36, 0.46, 0.36, rgb("#ffcf7a", 4));
      halo(f.wx(u, 0), 12.65, f.wz(u, 0), "#ffcf7a", 3.2);
      // Lantern on the road face of each pillar.
      f.box(lit, u, 3.0, 0.8, 0.34, 0.6, 0.1, rgb("#ffc872", 2.6));
      f.box(metal, u, 3.36, 0.8, 0.46, 0.1, 0.18, dark);
      halo(f.wx(u, 0.95), 3.0, f.wz(u, 0.95), "#ffc070", 1.6, 0.5);
    }
    // Shallow arch; 5.7 m clear at the pillars, higher in the middle.
    const inner = half - 0.7;
    const spring = 5.7;
    const crownY = 6.25;
    const arch = new THREE.Shape();
    arch.moveTo(-inner, spring);
    arch.quadraticCurveTo(0, crownY * 2 - spring, inner, spring);
    arch.lineTo(inner, 6.65);
    arch.lineTo(-inner, 6.65);
    const beam = new THREE.ExtrudeGeometry(arch, { depth: 0.9, bevelEnabled: false, curveSegments: 20 });
    walls.add(beam, trs(f.wx(0, -0.35), 0, f.wz(0, -0.35), 0, f.yaw, 0), cream);
    beam.dispose();
    const curve = new THREE.QuadraticBezierCurve(new THREE.Vector2(-inner, spring), new THREE.Vector2(0, crownY * 2 - spring), new THREE.Vector2(inner, spring));
    const pts = curve.getPoints(16);
    for (let k = 1; k < pts.length; k++) tube(trim, f.at(pts[k - 1].x, pts[k - 1].y, 0.57), f.at(pts[k].x, pts[k].y, 0.57), 0.16, gold);

    const w = 13.2;
    const h = w / 3;
    const y = 6.55 + h / 2;
    f.box(metal, 0, y, 0.76, w + 0.3, h + 0.3, 0.24, dark);
    f.sign(0, y, 0.9, w, h, atlas.gate, 1.3);
    // Marquee bulbs all round.
    const bulb = rgb("#ffd07a", 3.2);
    const globe = new THREE.IcosahedronGeometry(0.5, 1);
    const light = (u: number, by: number) => lit.add(globe, trs(f.wx(u, 0.95), by, f.wz(u, 0.95), 0, 0, 0, 0.16, 0.16, 0.16), bulb);
    for (let u = -w / 2; u <= w / 2 + 0.01; u += w / 24) {
      for (const by of [y - h / 2 - 0.08, y + h / 2 + 0.08]) light(u, by);
    }
    for (let k = 1; k < 8; k++) {
      for (const u of [-w / 2 - 0.08, w / 2 + 0.08]) light(u, y - h / 2 + (k * h) / 8);
    }
    globe.dispose();
    // Great film reel crowning the sign.
    const crown = y + h / 2 + 1.85;
    f.box(metal, 0, y + h / 2 + 0.3, 0.6, 1.6, 0.5, 0.3, dark);
    f.sign(0, crown, 0.72, 3.7, 3.7, atlas.reel, 1.15);
    f.quad(metal, 0, crown, 0.66, 2.6, 2.6, black);
    halo(f.wx(-3.5, 1.5), 6.5, f.wz(-3.5, 1.5), "#ffd9a0", 4, 0.16);
    halo(f.wx(3.5, 1.5), 6.5, f.wz(3.5, 1.5), "#ffd9a0", 4, 0.16);
    for (const u of [-4, 0, 4]) ctx.glows.push({ x: f.wx(u, 3), z: f.wz(u, 3), radius: 9, color: "#ffc474", strength: 0.62 });
  }

  // === Sound stages ===
  const roofColor = rgb("#737c84");
  /** Pitched vault over a stage. `alongX` puts the arched gables on the west and east faces. */
  const roof = (b: AABB, alongX: boolean, rise: number) => {
    const [cx, cz] = mid(b);
    const span = alongX ? b.maxZ - b.minZ : b.maxX - b.minX;
    const length = alongX ? b.maxX - b.minX : b.maxZ - b.minZ;
    const turn = alongX ? Math.PI / 2 : 0;
    const v = vault(span, rise, length);
    metal.add(v.skin, trs(cx, b.maxY, cz, 0, turn, 0), roofColor);
    walls.add(v.ends, trs(cx, b.maxY, cz, 0, turn, 0), sand);
    // Standing seams and the eave lip that traces each gable.
    const rib = vault(span + 0.28, rise + 0.14, 0.24);
    const ribs = 5;
    for (let i = 0; i <= ribs; i++) {
      const off = -length / 2 + (i * length) / ribs;
      metal.add(rib.skin, trs(cx + (alongX ? off : 0), b.maxY, cz + (alongX ? 0 : off), 0, turn, 0), i === 0 || i === ribs ? red : dark);
    }
    for (let i = 1; i < 4; i++) {
      const off = -length / 2 + (i * length) / 4;
      const x = cx + (alongX ? off : 0);
      const z = cz + (alongX ? 0 : off);
      metal.add(cylinder, trs(x, b.maxY + rise + 0.25, z, 0, 0, 0, 0.8, 0.8, 0.8), steel);
      metal.add(cone, trs(x, b.maxY + rise + 0.85, z, 0, 0, 0, 1.3, 0.45, 1.3), dark);
    }
    v.skin.dispose();
    v.ends.dispose();
    rib.skin.dispose();
    rib.ends.dispose();
  };

  /** Plinth, pilasters and cornice on one face of a stage, leaving `gap` clear for the door. */
  const stageFace = (f: Frame, width: number, height: number, gap: [number, number]) => {
    const n = Math.round(width / 4.6);
    for (let i = 0; i <= n; i++) {
      const u = -width / 2 + 0.25 + (i * (width - 0.5)) / n;
      if (u > gap[0] - 0.3 && u < gap[1] + 0.3) continue;
      f.box(walls, u, height / 2, 0.06, 0.5, height, 0.2, cream);
    }
    f.box(walls, (-width / 2 + gap[0]) / 2, 0.5, 0.08, gap[0] + width / 2, 1.0, 0.24, red);
    f.box(walls, (width / 2 + gap[1]) / 2, 0.5, 0.08, width / 2 - gap[1], 1.0, 0.24, red);
    f.box(trim, 0, height - 0.1, 0.14, width + 0.2, 0.34, 0.34, red);
  };

  /** A ribbed sliding leaf. */
  const leaf = (f: Frame, u: number, w: number, h: number, n: number) => {
    f.box(metal, u, h / 2, n, w, h, 0.16, rgb("#2f5a63"));
    for (let y = 0.5; y < h; y += 0.9) f.box(metal, u, y, n + 0.1, w - 0.1, 0.1, 0.06, rgb("#44757e"));
    for (const s of [-1, 0, 1]) f.box(metal, u + s * (w / 2 - 0.1), h / 2, n + 0.11, 0.12, h - 0.1, 0.06, rgb("#44757e"));
    for (let i = 0; i < 5; i++) f.box(trim, u - w / 2 + ((i + 0.5) * w) / 5, 0.3, n + 0.13, w / 10, 0.42, 0.03, rgb("#e0ad33"), 0, 0);
  };

  // Stage 1: east of the corner, shut, its gable facing the service road.
  {
    const b = solid("b.studio_hall");
    const [cx, cz] = mid(b);
    const d = b.maxZ - b.minZ;
    walls.box(cx, b.maxY / 2, cz, b.maxX - b.minX, b.maxY, d, sand);
    roof(b, true, 3.4);
    const f = frame(b.minX, cz, -Math.PI / 2);
    stageFace(f, d, b.maxY, [-4.4, 4.4]);
    leaf(f, -1.9, 3.75, 6.2, 0.12);
    leaf(f, 1.9, 3.75, 6.2, 0.12);
    f.box(metal, 0, 6.45, 0.2, 12, 0.3, 0.4, dark);
    f.sign(0, 9.3, 0.14, 4.6, 4.6, atlas.stages[0], 0.82);
    signLamp(f, 0, 11.7, 0.1);
    for (const u of [-9, 9]) {
      signLamp(f, u, 6.4, 0.1);
      ctx.glows.push({ x: f.wx(u, 2), z: f.wz(u, 2), radius: 6, color: "#ffc070", strength: 0.6 });
    }
    ctx.batches.at("occluder", cx, cz).box(cx, b.maxY / 2, cz, b.maxX - b.minX, b.maxY, d, [0, 0, 0]);
    beams.push({ from: new THREE.Vector3(cx, b.maxY + 3.9, cz - 6), to: new THREE.Vector3(-0.25, 1, -0.2) });
    metal.add(cylinder, trs(cx, b.maxY + 3.6, cz - 6, 0, 0, 0, 1.3, 0.8, 1.3), dark);
    halo(cx, b.maxY + 4.1, cz - 6, "#dce8ff", 3, 0.7);
  }

  // Stage 2: south of the road, big door rolled open with the floor lit inside.
  {
    const b = solid("b.studio_stage2");
    const [cx, cz] = mid(b);
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    const h = b.maxY;
    const f = frame(cx, b.minZ, Math.PI);
    const open: [number, number] = [-8.2, -0.9];
    const doorH = 5.8;
    const deep = 4.4;
    const t = 0.4;
    walls.box(cx, h / 2, b.minZ + (deep + d) / 2, w, h, d - deep, sand);
    f.box(walls, (-w / 2 + open[0]) / 2, h / 2, -deep / 2, open[0] + w / 2, h, deep, sand);
    f.box(walls, (w / 2 + open[1]) / 2, h / 2, -deep / 2, w / 2 - open[1], h, deep, sand);
    f.box(walls, (open[0] + open[1]) / 2, (h + doorH) / 2, -t / 2, open[1] - open[0], h - doorH, t, sand);
    roof(b, false, 3.2);

    // Inside: painted sunset cloth, lamps in the grid, a crew at work.
    const ow = open[1] - open[0];
    const ou = (open[0] + open[1]) / 2;
    f.quad(lit, ou, 0.06, -deep / 2, ow, deep, rgb("#6b4b2e"), undefined, -Math.PI / 2);
    f.sign(ou, doorH / 2, -deep + 0.03, ow, doorH, atlas.sunset, 0.95);
    for (const s of [-1, 1]) {
      lit.add(plane, trs(f.wx(ou + (s * ow) / 2 - s * 0.01, -deep / 2), doorH / 2, f.wz(ou + (s * ow) / 2, -deep / 2), 0, f.yaw - (s * Math.PI) / 2, 0, deep, doorH, 1), rgb("#4a3320"));
    }
    f.quad(lit, ou, doorH - 0.02, -deep / 2, ow, deep, rgb("#2a1c12"), undefined, Math.PI / 2);
    f.box(metal, ou, doorH - 0.5, -1.2, ow, 0.12, 0.12, dark);
    for (const k of [-0.3, 0, 0.3]) {
      f.box(metal, ou + k * ow, doorH - 0.75, -1.2, 0.42, 0.36, 0.42, dark);
      f.box(lit, ou + k * ow, doorH - 0.96, -1.2, 0.3, 0.06, 0.3, rgb("#ffe2b0", 5));
      halo(f.wx(ou + k * ow, -0.9), doorH - 1.0, f.wz(ou + k * ow, -0.9), "#ffca80", 1.8, 0.55);
    }
    for (const [u, n, tall] of [[ou - 2.3, -1.6, 1.75], [ou + 0.4, -2.6, 1.6]]) {
      f.box(trim, u, tall * 0.28, n, 0.36, tall * 0.56, 0.24, black);
      f.box(trim, u, tall * 0.72, n, 0.52, tall * 0.34, 0.28, black);
      f.add(trim, cylinder, u, tall * 0.98, n, 0.3, 0.3, 0.3, black);
    }
    tube(metal, f.at(ou + 2.3, 0, -1.4), f.at(ou + 2.3, 2.4, -1.4), 0.1, black);
    f.box(metal, ou + 2.3, 2.55, -1.4, 0.6, 0.45, 0.5, black);

    stageFace(f, w, h, open);
    leaf(f, open[0] - 0.75, 1.8, doorH, 0.14);
    leaf(f, open[1] + 1.55, 3.3, doorH, 0.14);
    f.box(metal, -3.2, doorH + 0.22, 0.2, 14, 0.3, 0.4, dark);
    f.sign(5.2, 6.3, 0.2, 4.6, 4.6, atlas.stages[1], 0.82);
    signLamp(f, 5.2, 8.6, 0.1);
    // Red "on air" lamp beside the door.
    f.box(lit, open[1] + 0.5, 6.6, 0.2, 0.34, 0.34, 0.2, rgb("#ff2a1e", 4));
    halo(f.wx(open[1] + 0.5, 0.4), 6.6, f.wz(open[1] + 0.5, 0.4), "#ff3a2a", 1.8, 0.8);
    for (const u of [ou - 2, ou + 2]) ctx.glows.push({ x: f.wx(u, 2), z: f.wz(u, 2), radius: 8, color: "#ffb866", strength: 0.9 });
    ctx.batches.at("occluder", cx, cz).box(cx, h / 2, b.minZ + (deep + d) / 2, w, h, d - deep, [0, 0, 0]);
    beams.push({ from: new THREE.Vector3(cx - 4, h + 3.7, cz + 2), to: new THREE.Vector3(0.22, 1, -0.3) });
    metal.add(cylinder, trs(cx - 4, h + 3.2, cz + 2, 0, 0, 0, 1.3, 1.2, 1.3), dark);
    halo(cx - 4, h + 3.9, cz + 2, "#dce8ff", 3, 0.7);
  }

  // === Outdoor set in the middle of a night shoot ===
  {
    const b = solid("b.studio_set");
    const [cx, cz] = mid(b);
    const w = b.maxX - b.minX;
    const d = b.maxZ - b.minZ;
    const deck = 0.34;
    // Plank platform: this is the footprint a car stops against.
    trim.box(cx, 0.15, cz, w, 0.3, d, rgb("#3b291b"));
    for (let x = b.minX; x < b.maxX - 0.1; x += w / 12) {
      trim.box(x + w / 24, 0.32, cz, w / 12 - 0.05, 0.05, d - 0.1, rgb(Math.round(x * 7) % 2 ? "#8a6238" : "#77532f"));
    }
    for (const z of [b.minZ, b.maxZ]) trim.box(cx, 0.2, z, w, 0.34, 0.12, rgb("#e0ad33"));
    for (const x of [b.minX, b.maxX]) trim.box(x, 0.2, cz, 0.12, 0.34, d, rgb("#e0ad33"));

    // Facade flat: an old-town house front, all paint and no house.
    const f = frame(b.maxX - 1.7, cz, -Math.PI / 2);
    const fw = 11;
    const tint = (hex: string) => rgb(hex, 0.5);
    f.box(trim, 0, deck + 2.6, -0.1, fw, 5.2, 0.14, rgb("#b58a5a"));
    f.quad(lit, 0, deck + 2.6, -0.02, fw, 5.2, tint("#d98a6c"));
    f.quad(lit, 0, deck + 2.78, -0.01, fw, 0.2, tint("#f4e4c4"));
    for (let u = -fw / 2 + 0.45; u < fw / 2; u += 0.9) f.quad(lit, u, deck + 5.4, -0.02, 0.5, 0.45, tint("#d98a6c"));
    for (const u of [-3.6, 0, 3.6]) {
      // Arched doorway below, shuttered window above.
      f.quad(lit, u, deck + 0.95, 0.0, 1.5, 1.9, tint("#f4e4c4"));
      lit.add(halfDisc, trs(f.wx(u, 0.0), deck + 1.9, f.wz(u, 0.0), 0, f.yaw, 0, 1.5, 1.5, 1), tint("#f4e4c4"));
      f.quad(lit, u, deck + 0.95, 0.02, 1.1, 1.9, rgb("#2a1612", 0.6));
      lit.add(halfDisc, trs(f.wx(u, 0.02), deck + 1.9, f.wz(u, 0.02), 0, f.yaw, 0, 1.1, 1.1, 1), rgb("#2a1612", 0.6));
      f.quad(lit, u, deck + 3.8, 0.01, 1.3, 1.5, tint("#f4e4c4"));
      f.quad(lit, u, deck + 3.8, 0.02, 1.0, 1.25, rgb("#ffd27a", 0.75));
      for (const s of [-1, 1]) f.box(lit, u + s * 0.82, deck + 3.8, 0.08, 0.42, 1.35, 0.06, tint("#2f8a7c"));
      f.box(trim, u, deck + 3.02, 0.3, 1.9, 0.12, 0.55, rgb("#e6d6b4"));
      f.box(metal, u, deck + 3.5, 0.55, 1.9, 0.06, 0.06, black);
      for (let k = 0; k <= 6; k++) f.box(metal, u - 0.9 + k * 0.3, deck + 3.28, 0.55, 0.04, 0.45, 0.04, black);
    }
    // Timber braces and sandbags: seen from the side it is plainly a flat.
    for (const u of [-fw / 2 + 0.15, -1.8, 1.8, fw / 2 - 0.15]) {
      tube(trim, f.at(u, deck + 4.4, -0.2), f.at(u, deck, -1.65), 0.12, rgb("#c79a62"));
      tube(trim, f.at(u, deck + 2.1, -0.2), f.at(u, deck, -1.0), 0.09, rgb("#c79a62"));
      tube(trim, f.at(u, deck + 0.08, -0.1), f.at(u, deck + 0.08, -1.65), 0.1, rgb("#c79a62"));
      f.box(trim, u, deck + 0.16, -1.45, 0.55, 0.26, 0.4, rgb("#7d704e"));
    }

    // Studio lights on stands, all aimed at the flat.
    const aim = new THREE.Vector3(b.maxX - 1.7, 1.9, cz);
    for (const [x, z] of [[b.minX + 1.0, b.minZ + 1.2], [b.minX + 1.0, b.maxZ - 3.4], [b.maxX - 3.3, b.minZ + 1.0], [b.maxX - 3.3, b.maxZ - 0.9]]) {
      const top: [number, number, number] = [x, 3.3, z];
      for (let i = 0; i < 3; i++) {
        const a = (i / 3) * Math.PI * 2 + 0.4;
        tube(metal, [x, 1.1, z], [x + Math.cos(a) * 0.62, deck, z + Math.sin(a) * 0.62], 0.07, dark);
      }
      tube(metal, [x, 1.0, z], top, 0.08, steel);
      const dir = aim.clone().sub(new THREE.Vector3(x, 3.45, z)).normalize();
      const yaw = Math.atan2(dir.x, dir.z);
      const h = frame(x, z, yaw);
      h.box(metal, 0, 3.45, 0, 0.66, 0.56, 0.5, black, 0.3);
      h.quad(lit, 0, 3.37, 0.27, 0.54, 0.44, rgb("#ffdca0", 4.5), undefined, 0.3);
      // Barn doors.
      for (const s of [-1, 1]) h.box(metal, s * 0.43, 3.36, 0.36, 0.05, 0.56, 0.3, black, 0.3);
      h.box(metal, 0, 3.72, 0.28, 0.66, 0.05, 0.3, black, 0.3);
      halo(x + dir.x * 0.42, 3.36, z + dir.z * 0.42, "#ffd090", 1.9, 0.8);
      cones.push({ from: new THREE.Vector3(x + dir.x * 0.3, 3.38, z + dir.z * 0.3), dir });
    }

    // Camera on a crane, running on rails.
    const rail = b.minX + 1.9;
    for (const x of [rail - 0.5, rail + 0.5]) metal.box(x, deck + 0.07, cz, 0.09, 0.09, d - 5.5, steel);
    for (let z = b.minZ + 2.9; z < b.maxZ - 2.6; z += 0.8) trim.box(rail, deck + 0.02, z, 1.4, 0.05, 0.18, rgb("#2a1c12"));
    const pz = cz + 1.2;
    metal.box(rail, deck + 0.34, pz, 1.35, 0.24, 1.7, rgb("#d9a520"));
    for (const x of [rail - 0.5, rail + 0.5]) for (const z of [pz - 0.65, pz + 0.65]) metal.add(cylinder, trs(x, deck + 0.22, z, 0, 0, Math.PI / 2, 0.34, 0.2, 0.34), black);
    tube(metal, [rail, deck + 0.4, pz], [rail, 2.0, pz], 0.26, dark);
    const head: [number, number, number] = [rail + 1.5, 3.35, pz - 3.3];
    const tail: [number, number, number] = [rail - 0.8, 1.35, pz + 1.75];
    for (const dy of [0, 0.34]) tube(metal, [tail[0], tail[1] + dy, tail[2]], [head[0], head[1] - 0.4 + dy, head[2]], 0.11, rgb("#d9a520"));
    metal.box(tail[0], tail[1], tail[2], 0.55, 0.55, 0.7, black);
    const cam = frame(head[0], head[2], Math.atan2(aim.x - head[0], aim.z - head[2]));
    cam.box(metal, 0, head[1], 0, 0.55, 0.66, 1.15, rgb("#3b4048"));
    tube(metal, cam.at(0, head[1], 0.5), cam.at(0, head[1], 1.0), 0.36, black);
    cam.box(metal, 0, head[1], 1.12, 0.62, 0.5, 0.24, black);
    cam.quad(lit, 0, head[1], 1.25, 0.24, 0.2, rgb("#7fb6ff", 1.4));
    // Twin film magazines: the shape that says "movie camera".
    for (const n of [-0.34, 0.36]) {
      const c = cam.at(0, head[1] + 0.68, n);
      metal.add(cylinder, trs(c[0], c[1], c[2], 0, cam.yaw, Math.PI / 2, 0.74, 0.22, 0.74), black);
      for (const s of [-1, 1]) {
        const e = cam.at(s * 0.12, head[1] + 0.68, n);
        metal.add(cylinder, trs(e[0], e[1], e[2], 0, cam.yaw, Math.PI / 2, 0.5, 0.01, 0.5), rgb("#59616c"));
        metal.add(cylinder, trs(e[0], e[1], e[2], 0, cam.yaw, Math.PI / 2, 0.14, 0.03, 0.14), rgb("#c99a3a"));
      }
    }
    cam.box(lit, 0.29, head[1] + 0.2, -0.45, 0.05, 0.08, 0.08, rgb("#ff2a1e", 5));

    // Director's chair, its back to the road.
    const ch = frame(b.minX + 0.9, b.maxZ - 1.6, -Math.PI / 2);
    const wood = rgb("#d9b77e");
    for (const u of [-0.45, 0.45]) {
      tube(trim, ch.at(u, deck, -0.45), ch.at(u, deck + 0.85, 0.4), 0.08, wood);
      tube(trim, ch.at(u, deck, 0.4), ch.at(u, deck + 0.85, -0.45), 0.08, wood);
      tube(trim, ch.at(u, deck + 0.85, 0.34), ch.at(u, deck + 2.0, 0.44), 0.08, wood);
      ch.box(trim, u, deck + 1.12, 0, 0.09, 0.07, 0.9, wood);
    }
    ch.box(trim, 0, deck + 0.83, 0, 0.92, 0.07, 0.8, red);
    ch.box(trim, 0, deck + 1.72, 0.4, 0.98, 0.34, 0.05, red);
    ch.sign(0, deck + 1.72, 0.44, 0.96, 0.3, atlas.director, 0.85);

    // Round reflector discs tilted toward the action.
    for (const [x, z, face] of [[b.minX + 0.8, cz - 3.2, 1.2], [b.maxX - 3.2, b.maxZ - 2.4, 2.4]]) {
      const p = frame(x, z, face);
      tube(metal, [x, deck, z], [x, 1.6, z], 0.07, dark);
      for (const [d, thick, n, color] of [[1.32, 0.04, 0, gold], [1.14, 0.08, 0, rgb("#cdd5de")]] as const) {
        metal.add(cylinder, trs(p.wx(0, n), 2.15, p.wz(0, n), Math.PI / 2 - 0.25, face, 0, d, thick, d), color);
      }
    }

    // Flight cases.
    const chest = (x: number, y: number, z: number, cw: number, chh: number, cd: number, yaw: number) => {
      const c = frame(x, z, yaw);
      c.box(metal, 0, y + chh / 2, 0, cw, chh, cd, black);
      for (const e of [0.03, chh - 0.03]) c.box(metal, 0, y + e, 0, cw + 0.04, 0.06, cd + 0.04, rgb("#aab2bc"));
      for (const s of [-1, 1]) c.box(metal, s * (cw / 2), y + chh / 2, 0, 0.06, chh, cd + 0.04, rgb("#aab2bc"));
    };
    chest(b.minX + 0.9, deck, cz + 4.2, 1.0, 0.75, 0.7, 0.1);
    chest(b.minX + 0.95, deck + 0.75, cz + 4.25, 0.8, 0.45, 0.55, -0.25);
    chest(b.maxX - 3.6, deck, b.minZ + 2.4, 1.3, 0.6, 0.6, 0.7);

    ctx.glows.push({ x: b.maxX - 2.6, z: cz - 2.5, radius: 8, color: "#ffc680", strength: 1.0 }, { x: b.maxX - 2.6, z: cz + 3, radius: 8, color: "#ffc680", strength: 1.0 });
  }

  // === Giant clapperboard on the corner ===
  {
    const [x, z] = mid(solid("b.studio_clapper"));
    const f = frame(x, z, -Math.PI * 0.72);
    for (const u of [-1.2, 1.2]) f.box(metal, u, 0.3, 0, 0.18, 0.6, 0.18, dark);
    f.box(metal, 0, 1.55, 0, 3.1, 2.1, 0.22, black);
    f.sign(0, 1.54, 0.12, 2.8, 2.1, atlas.clapper, 0.95);
    const stripes = (u0: number, y0: number, angle: number) => {
      const len = 3.1;
      for (let i = 0; i < 8; i++) {
        const k = ((i + 0.5) * len) / 8;
        f.box(lit, u0 + Math.cos(angle) * k, y0 + Math.sin(angle) * k, 0.08, len / 8, 0.34, 0.2, i % 2 ? rgb("#101114") : rgb("#f2eee2", 0.75), 0, angle);
      }
    };
    stripes(-1.55, 2.77, 0);
    stripes(-1.55, 3.0, 0.27);
    f.box(metal, -1.55, 2.92, 0.14, 0.2, 0.5, 0.1, steel);
    signLamp(f, 0, 3.55, -0.55);
    ctx.glows.push({ x: f.wx(0, 2), z: f.wz(0, 2), radius: 5, color: "#ffc474", strength: 0.6 });
  }

  // === Low compound wall with hand-painted hoardings ===
  {
    const b = solid("b.studio_wall");
    const [cx, cz] = mid(b);
    const w = b.maxX - b.minX;
    walls.box(cx, b.maxY / 2 - 0.05, cz, w, b.maxY - 0.1, b.maxZ - b.minZ, cream);
    trim.box(cx, b.maxY - 0.03, cz, w + 0.1, 0.14, b.maxZ - b.minZ + 0.12, red);
    const f = frame(cx, b.minZ, Math.PI);
    // +u is west here, so positive offsets run away from the gate.
    [142.0, 138.8, 135.6].forEach((x, i) => {
      const u = cx - x;
      for (const s of [-1.1, 1.1]) f.box(metal, u + s, 2.6, -0.3, 0.14, 2.9, 0.14, dark);
      f.box(metal, u, 3.35, -0.14, 3.06, 4.06, 0.14, dark);
      f.sign(u, 3.35, 0.0, 2.9, 3.88, atlas.posters[i], 0.82);
      signLamp(f, u, 5.35, -0.12);
      ctx.glows.push({ x, z: b.minZ - 2, radius: 5, color: "#ffc474", strength: 0.5 });
    });
    f.sign(cx - 149.6, 0.62, 0.03, 3.4, 0.85, atlas.shooting, 0.7);
  }

  // === Vanity vans ===
  ["b.studio_van_1", "b.studio_van_2"].forEach((id, i) => {
    const b = solid(id);
    const [cx, cz] = mid(b);
    const len = b.maxX - b.minX;
    const f = frame(cx, cz, Math.PI);
    const half = (b.maxZ - b.minZ) / 2 - 0.1;
    const body = rgb(i ? "#c9d2dc" : "#e3d8bd");
    const box = len - 1.7;
    const bu = 0.85;
    // Coach body and cab; the cab is at the gate end.
    f.box(metal, bu, 1.95, 0, box, 2.5, half * 2, body);
    f.box(metal, bu, 3.26, 0, box - 0.3, 0.14, half * 2 - 0.3, body);
    f.box(metal, -len / 2 + 0.85, 1.45, 0, 1.7, 1.5, half * 2 - 0.1, body);
    f.box(metal, -len / 2 + 0.95, 2.45, 0, 1.4, 0.55, half * 2 - 0.16, rgb("#141a22"));
    f.box(metal, -len / 2 + 1.05, 2.8, 0, 1.2, 0.16, half * 2 - 0.2, body);
    f.box(metal, bu, 3.5, 0, 1.6, 0.34, 1.2, rgb("#b9bec4"));
    for (const s of [-1, 1]) {
      f.box(trim, 0, 1.42, s * (half + 0.01), len - 0.06, 0.22, 0.05, red);
      f.box(trim, 0, 1.2, s * (half + 0.01), len - 0.06, 0.07, 0.05, gold);
      for (const u of [-0.9, 0.7, 2.3]) {
        f.box(metal, u, 2.4, s * (half + 0.01), 1.0, 0.66, 0.05, dark);
        f.box(lit, u, 2.4, s * (half + 0.035), 0.88, 0.54, 0.02, rgb("#ffcf8a", 0.9));
      }
      for (const u of [-len / 2 + 1.0, len / 2 - 1.3]) {
        f.add(metal, new THREE.CylinderGeometry(0.5, 0.5, 1, 14).rotateX(Math.PI / 2), u, 0.48, s * (half - 0.16), 0.95, 0.95, 0.34, black);
        f.add(metal, new THREE.CylinderGeometry(0.5, 0.5, 1, 10).rotateX(Math.PI / 2), u, 0.48, s * (half + 0.02), 0.42, 0.42, 0.04, steel);
      }
    }
    const tail = len / 2 + 0.01;
    f.box(metal, tail, 2.45, 0, 0.05, 0.6, half * 1.4, rgb("#141a22"));
    f.box(trim, tail, 1.42, 0, 0.05, 0.22, half * 2 - 0.1, red);
    f.box(metal, tail, 0.72, 0, 0.16, 0.22, half * 2, dark);
    for (const s of [-1, 1]) f.box(lit, tail + 0.03, 1.05, s * (half - 0.25), 0.04, 0.22, 0.3, rgb("#ff2a1e", 2));
    f.box(metal, -1.85, 1.6, half + 0.02, 0.72, 1.85, 0.05, rgb("#8d939a"));
    f.box(metal, -1.85, 0.45, half + 0.1, 0.8, 0.12, 0.2, dark);
    f.sign(1.6, 1.82, half + 0.05, 1.8, 0.56, atlas.vans[i], 0.75);
    halo(f.wx(-1.85, half + 0.4), 2.75, f.wz(-1.85, half + 0.4), "#ffd59a", 1.2, 0.6);
    ctx.glows.push({ x: cx - 1, z: cz - half - 1.5, radius: 6, color: "#ffc474", strength: 0.6 });
  });

  // === Prop water tower with the studio's reel ===
  {
    const [x, z] = mid(solid("b.studio_water_tower"));
    for (const sx of [-1, 1]) {
      for (const sz of [-1, 1]) tube(metal, [x + sx * 2.2, 0, z + sz * 2.2], [x + sx * 1.6, 11, z + sz * 1.6], 0.28, steel);
    }
    for (const y of [1.2, 4.6, 8.0]) {
      const r = (yy: number) => 2.2 - (yy / 11) * 0.6;
      for (const [ax, az, bx, bz] of [[-1, -1, 1, -1], [1, -1, 1, 1], [1, 1, -1, 1], [-1, 1, -1, -1]]) {
        tube(metal, [x + ax * r(y), y, z + az * r(y)], [x + bx * r(y + 3), y + 3, z + bz * r(y + 3)], 0.09, dark);
        tube(metal, [x + ax * r(y + 3), y + 3, z + az * r(y + 3)], [x + bx * r(y + 3), y + 3, z + bz * r(y + 3)], 0.11, steel);
      }
    }
    metal.box(x, 11.1, z, 5.0, 0.22, 5.0, dark);
    metal.add(cylinder, trs(x, 13.25, z, 0, 0, 0, 5.0, 4.1, 5.0), rgb("#b9b2a0"));
    for (const y of [11.6, 14.9]) metal.add(cylinder, trs(x, y, z, 0, 0, 0, 5.16, 0.2, 5.16), red);
    metal.add(cone, trs(x, 16.0, z, 0, 0, 0, 5.4, 1.5, 5.4), red);
    metal.add(cylinder, trs(x, 16.9, z, 0, 0, 0, 0.16, 0.6, 0.16), steel);
    lit.box(x, 17.3, z, 0.24, 0.24, 0.24, rgb("#ff2a1e", 4));
    halo(x, 17.3, z, "#ff3a2a", 2.4, 0.8);
    const f = frame(x, z, -Math.PI * 0.73);
    f.box(metal, 0, 13.25, 2.55, 2.5, 2.5, 0.3, black, 0, Math.PI / 4);
    f.sign(0, 13.25, 2.75, 3.9, 3.9, atlas.reel, 0.95);
    signLamp(f, 0, 15.3, 2.4);
  }

  // === Meshes ===
  const add = (mesh: THREE.Mesh | null, name: string, reflect = false, shadows = false) => {
    if (!mesh) return;
    mesh.name = `studio:${name}`;
    mesh.matrixAutoUpdate = false;
    if (reflect) mesh.layers.enable(REFLECT_LAYER);
    mesh.castShadow = mesh.receiveShadow = shadows;
    group.add(mesh);
  };
  add(walls.build(ctx.materials.plaster), "walls", false, true);
  add(metal.build(ctx.materials.metal), "metal", false, true);
  add(trim.build(ctx.materials.trim), "trim");
  add(signs.build(new THREE.MeshBasicMaterial({ map: atlas.texture, vertexColors: true, alphaTest: 0.5 })), "signs", true);
  add(lit.build(new THREE.MeshBasicMaterial({ vertexColors: true })), "lit", true);
  group.add(createHalos(halos));

  // Shafts of light from the lamp stands.
  const coneGeo = new THREE.ConeGeometry(1.5, 4.6, 16, 1, true).translate(0, -2.3, 0);
  const coneMesh = new THREE.InstancedMesh(coneGeo, createBeamMaterial("#ffdfae", 0.07), cones.length);
  const down = new THREE.Vector3(0, -1, 0);
  const one = new THREE.Vector3(1, 1, 1);
  cones.forEach((c, i) => coneMesh.setMatrixAt(i, new THREE.Matrix4().compose(c.from, new THREE.Quaternion().setFromUnitVectors(down, c.dir), one)));
  coneMesh.computeBoundingSphere();
  coneMesh.renderOrder = 55;
  group.add(coneMesh);

  const searchlights = buildSearchlights(beams);
  group.add(searchlights.mesh);

  return {
    group,
    setTier(tier) {
      searchlights.mesh.visible = tier !== "low";
      searchlights.sweep.value = tier === "high" ? 1 : 0;
      coneMesh.visible = tier !== "low";
    }
  };
}

/** Two sky beams in one draw call; they sway on the shared world clock. */
function buildSearchlights(items: readonly { from: THREE.Vector3; to: THREE.Vector3 }[]) {
  const geos = items.map((it, i) => {
    const geo = new THREE.CylinderGeometry(3.2, 0.45, 58, 16, 1, true).translate(0, 29, 0);
    geo.applyQuaternion(new THREE.Quaternion().setFromUnitVectors(UP, it.to.clone().normalize()));
    const n = geo.getAttribute("position").count;
    const pivot = new Float32Array(n * 3);
    const phase = new Float32Array(n).fill(i * 2.4);
    for (let v = 0; v < n; v++) pivot.set([it.from.x, it.from.y, it.from.z], v * 3);
    geo.setAttribute("aPivot", new THREE.BufferAttribute(pivot, 3));
    geo.setAttribute("aPhase", new THREE.BufferAttribute(phase, 1));
    return geo;
  });
  const merged = mergeGeometries(geos)!;
  geos.forEach((g) => g.dispose());
  const sweep = { value: 1 };
  const material = new THREE.ShaderMaterial({
    uniforms: { uTime: worldUniforms.uTime, uSweep: sweep, uColor: { value: new THREE.Color("#a9c2ff").multiplyScalar(0.16) } },
    vertexShader: /* glsl */ `
      attribute vec3 aPivot;
      attribute float aPhase;
      uniform float uTime;
      uniform float uSweep;
      varying vec3 vN;
      varying vec3 vView;
      varying float vAlong;
      void main() {
        float a = sin(uTime * 0.31 + aPhase) * 0.34 * uSweep;
        float b = sin(uTime * 0.19 + aPhase * 1.7) * 0.22 * uSweep;
        mat3 rz = mat3(cos(a), sin(a), 0.0, -sin(a), cos(a), 0.0, 0.0, 0.0, 1.0);
        mat3 rx = mat3(1.0, 0.0, 0.0, 0.0, cos(b), sin(b), 0.0, -sin(b), cos(b));
        mat3 rot = rx * rz;
        vec4 mv = viewMatrix * vec4(aPivot + rot * position, 1.0);
        vN = normalize(mat3(viewMatrix) * (rot * normal));
        vView = -mv.xyz;
        vAlong = uv.y;
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uColor;
      varying vec3 vN;
      varying vec3 vView;
      varying float vAlong;
      void main() {
        float facing = abs(dot(normalize(vN), normalize(vView)));
        float a = pow(facing, 1.8) * pow(clamp(1.0 - vAlong, 0.0, 1.0), 1.3) * smoothstep(8.0, 30.0, length(vView));
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
    blending: THREE.AdditiveBlending,
    transparent: true,
    depthWrite: false
  });
  const mesh = new THREE.Mesh(merged, material);
  mesh.name = "studio:searchlights";
  // The shader moves the beams, so the static bounds cannot be trusted.
  mesh.frustumCulled = false;
  mesh.renderOrder = 57;
  return { mesh, sweep };
}
