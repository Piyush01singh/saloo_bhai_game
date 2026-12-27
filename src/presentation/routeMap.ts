import type { ActionPreset, SimulationSnapshot } from "../contracts";
import { NOORABAD_ROADS } from "../systems/world";

const xy = (v: {x: number; z: number}) => `${v.x} ${v.z}`;

export function createRouteMap(element: HTMLElement) {
  const roads = NOORABAD_ROADS.map(({ a, b, route }) => {
    const stroke = route === "market" ? "#ffa850" : route === "forest" ? "#5cdba3" : "#7d94a0";
    return `<path d="M${xy(a)} L${xy(b)}" stroke="${stroke}" stroke-width="3.5"/>`;
  });
  element.innerHTML = `<svg viewBox="-40 -105 218 153" role="img" aria-label="Noorabad routes and destination">
    <g stroke-linecap="round">${roads.join("")}</g>
    <path d="M56 -20H62" stroke="#7d94a0" stroke-width="3.5"/>
    <circle id="destination" r="8" fill="#ffba3040" stroke="#ffd163" stroke-width="3"/>
    <path id="heading" d="M0 10L-7 -7L0 -4L7 -7Z" fill="white" stroke="#06191f" stroke-width="2"/>
  </svg>`;
  const target = element.querySelector("#destination")!;
  const player = element.querySelector("#heading")!;
  let previous = "";
  return (snap: SimulationSnapshot, preset: ActionPreset | null) => {
    const { position, yaw } = snap.playerOnFoot ? snap.playerTransform : snap.jeep;
    const goal = snap.playerOnFoot && preset?.action === "drive" ? snap.jeep.position : preset?.zoneCenter;
    const pose = `translate(${xy(position)}) rotate(${-yaw * 180 / Math.PI})`;
    const mark = goal ? `translate(${xy(goal)})` : "";
    if (pose + mark === previous) return;
    previous = pose + mark;
    target.setAttribute("visibility", goal ? "visible" : "hidden");
    target.setAttribute("transform", mark);
    player.setAttribute("transform", pose);
  };
}
