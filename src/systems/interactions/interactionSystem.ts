import type { ActionPreset, ItemId, ItemOwner, Lead } from "../../contracts";
import type { SimCoreState } from "../../simulation";
import { distXZ } from "../../simulation";

export interface PresetEvaluation {
  ready: boolean;
  distance: number;
  missingReason?: string;
}

export function evaluateActionPreset(state: SimCoreState, preset: ActionPreset): PresetEvaluation {
  const focusPos = state.playerOnFoot ? state.playerTransform.position : state.jeep.position;
  const dist = preset.zoneCenter ? distXZ(focusPos, preset.zoneCenter) : 0;

  if (state.pursuit.active && preset.action !== "scene") {
    return {
      ready: false,
      distance: dist,
      missingReason: "Clear the active pursuit first (unseen for 15 s)"
    };
  }

  if (preset.action === "scene") {
    return { ready: true, distance: dist };
  }

  if (preset.action === "drive" && state.playerOnFoot) {
    return { ready: false, distance: distXZ(state.playerTransform.position, state.jeep.position),
      missingReason: "Walk to the jeep and board" };
  }

  if (preset.zoneCenter && preset.zoneRadius !== undefined && dist > preset.zoneRadius) {
    return {
      ready: false,
      distance: dist,
      missingReason: `Reach ${preset.destinationName ?? "objective"} (${Math.round(dist)} m)`
    };
  }

  if (preset.action === "drive") {
    if (preset.requireDriver && state.jeep.seats.driver !== preset.requireDriver) {
      return { ready: false, distance: dist, missingReason: `${preset.requireDriver} must drive` };
    }
    if (preset.requireParty) {
      const seated = Object.values(state.jeep.seats).filter(Boolean) as Lead[];
      const missing = preset.requireParty.filter((p) => !seated.includes(p));
      if (missing.length > 0) {
        return { ready: false, distance: dist, missingReason: `Wait for party: ${missing.join(", ")}` };
      }
    }
    if (preset.requireStopped && Math.abs(state.jeep.speed) > 1.1) {
      return { ready: false, distance: dist, missingReason: "Stop the jeep inside the bay" };
    }
    if (preset.requireItems) {
      const ok = preset.requireItems.every((item) => hasAccessibleItem(state, item));
      if (!ok) {
        return { ready: false, distance: dist, missingReason: "Required item is missing" };
      }
    }
    return { ready: true, distance: dist };
  }

  if (preset.requireItems) {
    const ok = preset.requireItems.every((item) => hasAccessibleItem(state, item));
    if (!ok) {
      return { ready: false, distance: dist, missingReason: "Required item not carried" };
    }
  }

  return { ready: true, distance: dist };
}

export function hasAccessibleItem(state: SimCoreState, item: ItemId): boolean {
  const owner = state.itemOwners[item];
  return (
    owner === state.playerLead ||
    owner === "kabir" ||
    owner === "meera" ||
    owner === "raghu" ||
    owner === "jeep_case"
  );
}

/**
 * Applies deterministic, idempotent item grants/transfers when a step finishes.
 * Retries can never duplicate keys, prints, or reels because itemOwners is a single map.
 */
export function applyPresetEffects(state: SimCoreState, preset: ActionPreset): void {
  if (preset.grantItems) {
    for (const g of preset.grantItems) {
      state.itemOwners[g.item] = g.owner;
      state.events.push({ type: "ItemTransferred", item: g.item, to: g.owner });
    }
  }
  if (preset.transferItems) {
    for (const t of preset.transferItems) {
      const target: ItemOwner = t.to;
      state.itemOwners[t.item] = target;
      state.events.push({ type: "ItemTransferred", item: t.item, to: target });
    }
  }
  if (preset.setFacts) {
    for (const f of preset.setFacts) {
      state.facts.add(f);
    }
  }
  if (preset.weatherAfter) {
    state.weather = preset.weatherAfter;
  }

  // Sync physical jeep visual props with single-owner itemOwners
  state.jeep.dryCaseHasSix = state.itemOwners.reel_six === "jeep_case";
  state.jeep.dryCaseHasB2 = state.itemOwners.reel_b2 === "jeep_case" || state.itemOwners.reel_b2 === "raghu";
}
