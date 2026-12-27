import type { ActionPreset, SimulationSnapshot } from "../contracts";
import { NOORABAD_ROADS } from "../systems/world";

const xy = (v: {x: number; z: number}) => `${v.x} ${v.z}`;

export function createRouteMap(element: HTMLElement) {
  const roads = NOORABAD_ROADS.map(({ a, b, route }) => {
    const stroke = route === "market" ? "#ffa850" : route === "forest" ? "#5cdba3" : "#7d94a0";
    return `<path d="M${xy(a)} L${xy(b)}" stroke="${stroke}" stroke-width="3.5"/>`;
  });
  element.innerHTML = `<svg viewBox="-40 -108 218 158" role="img" aria-label="Noorabad routes, landmarks and destination">
    <rect x="6" y="-102" width="144" height="18" rx="4" fill="#0d2a3d" opacity="0.72"/>
    <g stroke-linecap="round">${roads.join("")}</g>
    <path d="M56 -20H62" stroke="#7d94a0" stroke-width="3.5"/>
    <g font-family="system-ui, sans-serif" font-size="8.2" font-weight="700" fill="#dbe6ee" opacity="0.88">
      <text x="-18" y="4">Naaz</text>
      <text x="16" y="38">Colaba Bend</text>
      <text x="84" y="38">Art Deco</text>
      <text x="38" y="-45">Bazaar</text>
      <text x="72" y="-93" fill="#89d6b2">Marine / Bridge</text>
    </g>
    <circle id="destination" r="8" fill="#ffba3040" stroke="#ffd163" stroke-width="3"/>
    <circle id="policeDot" r="5" fill="#ff3b30" stroke="#2b8aff" stroke-width="2" visibility="hidden"/>
    <path id="heading" d="M0 10L-7 -7L0 -4L7 -7Z" fill="white" stroke="#06191f" stroke-width="2"/>
  </svg>`;
  const target = element.querySelector("#destination")!;
  const policeDot = element.querySelector("#policeDot")!;
  const player = element.querySelector("#heading")!;
  let previous = "";
  return (snap: SimulationSnapshot, preset: ActionPreset | null) => {
    const { position, yaw } = snap.playerOnFoot ? snap.playerTransform : snap.jeep;
    const goal = snap.playerOnFoot && preset?.action === "drive" ? snap.jeep.position : preset?.zoneCenter;
    const police = snap.pursuit.units.find((u) => u.active && u.kind === "jeep");
    const pose = `translate(${xy(position)}) rotate(${-yaw * 180 / Math.PI})`;
    const mark = goal ? `translate(${xy(goal)})` : "";
    const pPos = police ? `${police.position.x.toFixed(1)},${police.position.z.toFixed(1)}` : "";
    if (pose + mark + pPos === previous) return;
    previous = pose + mark + pPos;
    target.setAttribute("visibility", goal ? "visible" : "hidden");
    target.setAttribute("transform", mark);
    if (police) {
      policeDot.setAttribute("visibility", "visible");
      policeDot.setAttribute("cx", `${police.position.x}`);
      policeDot.setAttribute("cy", `${police.position.z}`);
    } else {
      policeDot.setAttribute("visibility", "hidden");
    }
    player.setAttribute("transform", pose);
  };
}
