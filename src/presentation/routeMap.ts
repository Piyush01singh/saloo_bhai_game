import type { ActionPreset, SimulationSnapshot } from "../contracts";
import { NOORABAD_ROADS } from "../systems/world";

const xy = (v: {x: number; z: number}) => `${v.x} ${v.z}`;
/** World metres from the player to the rim of the round map. */
const RADIUS = 48;

/** Round, player-centred, north-up minimap. Police and the goal stick to the rim when out of range. */
export function createRouteMap(element: HTMLElement) {
  const roads = NOORABAD_ROADS.map(({ a, b, route }) => {
    const stroke = route === "market" ? "#ffa850" : route === "forest" ? "#5cdba3" : "#8792c4";
    return `<path d="M${xy(a)} L${xy(b)}" stroke="${stroke}" stroke-width="7"/>`;
  });
  element.innerHTML = `<svg viewBox="-48 -48 96 96" role="img" aria-label="Map: roads, police and your destination">
    <g stroke-linecap="round" fill="none">${roads.join("")}</g>
    <g id="deerLayer"></g>
    <circle id="destination" r="6" fill="#ffc64740" stroke="#ffc647" stroke-width="2.5"/>
    <g id="policeLayer"></g>
    <path id="heading" d="M0 8L-6 -6L0 -3L6 -6Z" fill="#fff" stroke="#0a0f2e" stroke-width="1.5"/>
  </svg>`;
  const svg = element.querySelector("svg")!;
  const deerLayer = element.querySelector("#deerLayer")!;
  const policeLayer = element.querySelector("#policeLayer")!;
  const target = element.querySelector("#destination")!;
  const player = element.querySelector("#heading")!;
  let previous = "";
  return (snap: SimulationSnapshot, preset: ActionPreset | null) => {
    const { position, yaw } = snap.playerOnFoot ? snap.playerTransform : snap.jeep;
    const goal = snap.playerOnFoot && preset?.action === "drive" ? snap.jeep.position : preset?.zoneCenter;
    const rim = (p: { x: number; z: number }) => {
      const dx = p.x - position.x;
      const dz = p.z - position.z;
      const k = Math.min(1, (RADIUS - 6) / Math.max(1e-3, Math.hypot(dx, dz)));
      return { x: +(position.x + dx * k).toFixed(1), z: +(position.z + dz * k).toFixed(1) };
    };
    const police = snap.pursuit.units
      .filter((u) => u.active && u.kind !== "rescue" && !u.wrecked)
      .map((u) => rim(u.position));
    const deer = snap.wildlife.filter((w) => w.kind === "deer");
    const mark = goal ? `translate(${xy(rim(goal))})` : "";
    const signature = [
      position.x.toFixed(1), position.z.toFixed(1), yaw.toFixed(2), mark,
      police.map(xy).join(), deer.map((w) => `${w.position.x.toFixed(0)},${w.position.z.toFixed(0)},${w.injured ? 1 : 0}`).join()
    ].join("|");
    if (signature === previous) return;
    previous = signature;
    svg.setAttribute("viewBox", `${position.x - RADIUS} ${position.z - RADIUS} ${RADIUS * 2} ${RADIUS * 2}`);
    deerLayer.innerHTML = deer
      .map((w) => `<circle cx="${w.position.x}" cy="${w.position.z}" r="${w.injured ? 4 : 3}" fill="${w.injured ? "#c0392b" : "#f0c078"}"/>`)
      .join("");
    policeLayer.innerHTML = police
      .map((p) => `<circle class="police-blip" cx="${p.x}" cy="${p.z}" r="4.5" stroke="#fff" stroke-width="1.2"/>`)
      .join("");
    target.setAttribute("visibility", goal ? "visible" : "hidden");
    target.setAttribute("transform", mark);
    player.setAttribute("transform", `translate(${xy(position)}) rotate(${-yaw * 180 / Math.PI})`);
  };
}
