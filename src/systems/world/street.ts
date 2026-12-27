import type { SimCoreState } from "../../simulation";
import { createInitialGangState, createInitialPursuitState } from "../../simulation";
import { createCoins } from "./coins";
import { createDefaultJeep, createInitialActors, createInitialTraffic, createInitialWildlife } from "./noorabad";

/** Where every drive begins: behind the cinema, with the bazaar to the right, the forest ahead and the studio far off. */
export const START_SPOT = { x: 0, z: -30, yaw: Math.PI };

/** A fresh, peaceful city with the jeep parked at (0, 12). */
export function createStreet(overrides: Partial<SimCoreState> = {}): SimCoreState {
  const jeep = createDefaultJeep();
  jeep.handbrake = 0;
  return {
    playerLead: "kabir",
    playerOnFoot: false,
    playerTransform: { position: { ...jeep.position }, yaw: jeep.yaw },
    playerVelocity: { x: 0, y: 0, z: 0 },
    weather: "rain",
    jeep,
    actors: createInitialActors(),
    traffic: createInitialTraffic(),
    wildlife: createInitialWildlife(),
    coins: createCoins(),
    pursuit: createInitialPursuitState(),
    gang: createInitialGangState(),
    events: [],
    ...overrides
  };
}
