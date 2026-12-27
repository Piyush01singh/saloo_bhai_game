import type { ActionPreset, SimulationSnapshot } from "../contracts";
import { NOORABAD_ROADS } from "../systems/world";

const xy = (v: {x: number; z: number}) => `${v.x} ${v.z}`;

export function createRouteMap(element: HTMLElement) {
  const roads = NOORABAD_ROADS.map(({ a, b, route }) => {
    const stroke = route === "market" ? "#ffa850" : route === "forest" ? "#5cdba3" : "#7d94a0";
    return `<path d="M${xy(a)} L${xy(b)}" stroke="${stroke}" stroke-width="3.5"/>`;
  });
  element.innerHTML = `<svg viewBox="-40 -108 232 168" role="img" aria-label="Noorabad routes, Movie Studio, deer trail, landmarks and destination">
    <rect x="6" y="-102" width="144" height="18" rx="4" fill="#0d2a3d" opacity="0.72"/>
    <rect x="122" y="6" width="43" height="34" rx="3" fill="#ff5a3c1f" stroke="#ff7c57" stroke-width="1.4" stroke-dasharray="4 3"/>
    <rect x="158" y="6" width="18" height="32" rx="2" fill="#8d2d3b" stroke="#ffd163" stroke-width="1.4"/>
    <rect x="142" y="38" width="20" height="10" rx="1.5" fill="#6b2532" stroke="#ffd163" stroke-width="1.1"/>
    <g stroke-linecap="round">${roads.join("")}</g>
    <path d="M56 -20H62" stroke="#7d94a0" stroke-width="3.5"/>
    <g font-family="system-ui, sans-serif" font-size="8.0" font-weight="700" fill="#dbe6ee" opacity="0.92">
      <text x="-18" y="4">Naaz</text>
      <text x="16" y="38">Colaba Bend</text>
      <text x="84" y="38">Art Deco</text>
      <text x="124" y="55" fill="#ffd163" font-size="8.4">Movie Studio</text>
      <text x="38" y="-45">Bazaar</text>
      <text x="72" y="-93" fill="#89d6b2">Marine / Bridge</text>
      <text x="120" y="-73" fill="#f0c078" font-size="7.4">Deer Trail</text>
    </g>
    <g id="deerLayer"></g>
    <circle id="destination" r="8" fill="#ffba3040" stroke="#ffd163" stroke-width="3"/>
    <circle id="policeDot" r="5" fill="#ff3b30" stroke="#2b8aff" stroke-width="2" visibility="hidden"/>
    <path id="heading" d="M0 10L-7 -7L0 -4L7 -7Z" fill="white" stroke="#06191f" stroke-width="2"/>
  </svg>`;
  const deerLayer = element.querySelector("#deerLayer")!;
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
    const dSig = snap.wildlife
      .filter((w) => w.kind === "deer")
      .map((w) => `${w.id}:${w.position.x.toFixed(0)},${w.position.z.toFixed(0)},${w.injured ? 1 : 0}`)
      .join("|");
    if (pose + mark + pPos + dSig === previous) return;
    previous = pose + mark + pPos + dSig;
    deerLayer.innerHTML = snap.wildlife
      .filter((w) => w.kind === "deer")
      .map((w) => w.injured
        ? `<circle cx="${w.position.x}" cy="${w.position.z}" r="4.2" fill="#991b24" stroke="#ffd163" stroke-width="1.2"/>`
        : `<circle cx="${w.position.x}" cy="${w.position.z}" r="3.2" fill="#f0c078" stroke="#2c1d10" stroke-width="1"/>`
      )
      .join("");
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
