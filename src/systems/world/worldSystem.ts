import type { SimCoreState } from "../../simulation";
import { weatherToRainIntensity } from "../../simulation";
import { findNearestCell, getLoadedCellsForPosition, isPositionOnRoad } from "./noorabad";

export interface WorldStepResult {
  activeCellId: string;
  loadedCells: string[];
  rainIntensity: number;
  routeChoice: "none" | "market" | "forest";
}

export function stepWorldSystem(state: SimCoreState, dt: number): WorldStepResult {
  const focusPos = state.playerOnFoot ? state.playerTransform.position : state.jeep.position;
  const focusVel = state.playerOnFoot
    ? state.playerVelocity
    : {
        x: Math.sin(state.jeep.yaw) * state.jeep.speed,
        y: 0,
        z: Math.cos(state.jeep.yaw) * state.jeep.speed
      };

  const activeCell = findNearestCell(focusPos);
  state.activeCellId = activeCell.id;
  state.loadedCells = getLoadedCellsForPosition(focusPos, focusVel);

  const roadInfo = isPositionOnRoad(focusPos);
  if (roadInfo.route === "market" || roadInfo.route === "forest") {
    state.routeChoice = roadInfo.route;
  }

  // Update wildlife crossing gently near river / forest road
  for (const w of state.wildlife) {
    if (w.injured) continue;
    w.phase += dt * (w.kind === "peacock" ? 1.8 : 1.1);
    if (w.crossing) {
      const targetZ = w.kind === "deer" ? (w.targetOffset < 0 ? -91.5 : -80.5) : -86 + w.targetOffset * 5.2;
      const diff = targetZ - w.position.z;
      if (Math.abs(diff) < 0.2) {
        w.targetOffset *= -1;
      } else {
        const speed = w.kind === "peacock" ? 0.65 : 0.9;
        const step = Math.sign(diff) * Math.min(Math.abs(diff), speed * dt);
        w.position.z += step;
        w.yaw = step > 0 ? 0 : Math.PI;
      }
    }
  }

  return {
    activeCellId: state.activeCellId,
    loadedCells: state.loadedCells,
    rainIntensity: weatherToRainIntensity(state.weather),
    routeChoice: state.routeChoice
  };
}
