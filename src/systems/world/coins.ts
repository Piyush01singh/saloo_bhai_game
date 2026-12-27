import type { CoinState } from "../../contracts";
import type { SimCoreState } from "../../simulation";
import { NOORABAD_ROADS } from "./noorabad";

const TRAIL = 6;
const SPACING_M = 3.4;
const GAP_M = 24;
const PICKUP_M = 2.1;
export const COIN_RETURN_SEC = 50;

/** Trails of six down the left lane of every road, alternating direction so both ways pay. */
export function createCoins(): CoinState[] {
  const coins: CoinState[] = [];
  let flip = 1;
  for (const r of NOORABAD_ROADS) {
    const dx = r.b.x - r.a.x;
    const dz = r.b.z - r.a.z;
    const length = Math.hypot(dx, dz);
    const ux = dx / length;
    const uz = dz / length;
    for (let s = 6; s + TRAIL * SPACING_M < length - 3; s += TRAIL * SPACING_M + GAP_M) {
      flip = -flip;
      for (let i = 0; i < TRAIL; i++) {
        const d = s + i * SPACING_M;
        // The first trail winds across the road ahead of the starting jeep and teaches steering without a word.
        const side = r.id === "r.return_naaz" ? Math.sin(i * 0.9) * 2.4 : flip * r.width * 0.22;
        coins.push({ x: r.a.x + ux * d + uz * side, z: r.a.z + uz * d - ux * side, awaySec: 0 });
      }
    }
  }
  return coins;
}

export function stepCoins(state: SimCoreState, dt: number, tick: number): void {
  const at = state.playerOnFoot ? state.playerTransform.position : state.jeep.position;
  for (const coin of state.coins ?? []) {
    if (coin.awaySec > 0) {
      coin.awaySec = Math.max(0, coin.awaySec - dt);
    } else if (Math.abs(coin.x - at.x) < PICKUP_M && Math.abs(coin.z - at.z) < PICKUP_M) {
      coin.awaySec = COIN_RETURN_SEC;
      if (!state.playerOnFoot) state.jeep.nitro = Math.min(1, (state.jeep.nitro ?? 0) + 0.03);
      state.events.push({ type: "Coin", tick });
    }
  }
}
