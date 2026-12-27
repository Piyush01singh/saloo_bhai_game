import type { SimulationSnapshot } from "../contracts";
import { NOORABAD_ROADS } from "../systems/world";

const xy = (v: {x: number; z: number}) => `${v.x} ${v.z}`;
/** World metres from the player to the rim of the round map. */
const RADIUS = 48;
const STUDIO = { x: 150, z: 26 };

/** Round, player-centred, north-up minimap. Pursuers and the film studio stick to the rim when out of range. */
export function createRouteMap(element: HTMLElement) {
  const roads = NOORABAD_ROADS.map(({ a, b, route }) => {
    const stroke = route === "market" ? "#ffa850" : route === "forest" ? "#5cdba3" : "#8792c4";
    return `<path d="M${xy(a)} L${xy(b)}" stroke="${stroke}" stroke-width="7"/>`;
  });
  element.innerHTML = `<svg viewBox="-48 -48 96 96" role="img" aria-label="Map: roads, deer, the film studio and anyone chasing you">
    <g stroke-linecap="round" fill="none">${roads.join("")}</g>
    <g id="deerLayer"></g>
    <g id="studio"><circle r="7.5" fill="#8a2be2" stroke="#fff" stroke-width="1.5"/><path d="M-3.8 -1.2H3.8V3.6H-3.8ZM-3.8 -1.8L3.2 -4L3.8 -2.4" fill="#fff"/></g>
    <g id="policeLayer"></g>
    <path id="heading" d="M0 8L-6 -6L0 -3L6 -6Z" fill="#fff" stroke="#0a0f2e" stroke-width="1.5"/>
  </svg>`;
  const svg = element.querySelector("svg")!;
  const deerLayer = element.querySelector("#deerLayer")!;
  const policeLayer = element.querySelector("#policeLayer")!;
  const target = element.querySelector("#studio")!;
  const player = element.querySelector("#heading")!;
  let previous = "";
  return (snap: SimulationSnapshot) => {
    const { position, yaw } = snap.playerOnFoot ? snap.playerTransform : snap.jeep;
    const rim = (p: { x: number; z: number }) => {
      const dx = p.x - position.x;
      const dz = p.z - position.z;
      const k = Math.min(1, (RADIUS - 6) / Math.max(1e-3, Math.hypot(dx, dz)));
      return { x: +(position.x + dx * k).toFixed(1), z: +(position.z + dz * k).toFixed(1) };
    };
    const chasers = [...snap.pursuit.units, ...snap.gang.units]
      .filter((u) => u.active && u.kind !== "rescue" && !u.wrecked)
      .map((u) => ({ ...rim(u.position), gang: u.service === "gang" }));
    const deer = snap.wildlife.filter((w) => w.kind === "deer");
    const mark = `translate(${xy(rim(STUDIO))})`;
    const signature = [
      position.x.toFixed(1), position.z.toFixed(1), yaw.toFixed(2), mark,
      chasers.map(xy).join(), deer.map((w) => `${w.position.x.toFixed(0)},${w.position.z.toFixed(0)},${w.injured ? 1 : 0}`).join()
    ].join("|");
    if (signature === previous) return;
    previous = signature;
    svg.setAttribute("viewBox", `${position.x - RADIUS} ${position.z - RADIUS} ${RADIUS * 2} ${RADIUS * 2}`);
    deerLayer.innerHTML = deer
      .map((w) => `<circle cx="${w.position.x}" cy="${w.position.z}" r="${w.injured ? 4 : 3}" fill="${w.injured ? "#c0392b" : "#f0c078"}"/>`)
      .join("");
    policeLayer.innerHTML = chasers
      .map((p) => `<circle class="${p.gang ? "gang-blip" : "police-blip"}" cx="${p.x}" cy="${p.z}" r="4.5" stroke="#fff" stroke-width="1.2"/>`)
      .join("");
    target.setAttribute("transform", mark);
    player.setAttribute("transform", `translate(${xy(position)}) rotate(${-yaw * 180 / Math.PI})`);
  };
}
