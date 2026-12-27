/**
 * Knockable street furniture. Everything sits off the carriageway, clear of
 * footpath walkers, buildings and the protected bays.
 */
import type { PropState, Vec3 } from "../../contracts";

type Kind = PropState["kind"];

export const PROP_SPECS: Record<Kind, { size: Vec3; mass: number }> = {
  cone: { size: { x: 0.45, y: 0.75, z: 0.45 }, mass: 4 },
  crate: { size: { x: 0.8, y: 0.8, z: 0.8 }, mass: 18 },
  barrel: { size: { x: 0.6, y: 0.95, z: 0.6 }, mass: 28 },
  barricade: { size: { x: 1.8, y: 0.9, z: 0.4 }, mass: 24 },
  fruit_cart: { size: { x: 1.7, y: 1.1, z: 0.9 }, mass: 65 },
  bin: { size: { x: 0.7, y: 1.1, z: 0.7 }, mass: 14 }
};

/** [kind, x, z] */
const LAYOUT: readonly (readonly [Kind, number, number])[] = [
  // Sadar Bazaar stalls, south kerb
  ["fruit_cart", 12, -50.2], ["crate", 14.2, -50.1], ["crate", 15.2, -50.3],
  ["fruit_cart", 21, -50.2], ["barrel", 23.4, -50.3], ["crate", 25, -50.1],
  ["fruit_cart", 41, -50.2], ["crate", 43.4, -50.2], ["bin", 48, -50.4],
  ["fruit_cart", 52, -50.2], ["crate", 81, -50.2], ["fruit_cart", 84, -50.2],
  ["barrel", 88, -50.3], ["crate", 91, -50.1], ["fruit_cart", 96, -50.2], ["bin", 100, -50.4],
  // Depot / studio road works
  ["cone", 100, 31.6], ["cone", 103, 31.6], ["barricade", 106.5, 31.7], ["cone", 110, 31.6],
  ["barricade", 118, 31.6], ["barrel", 121, 31.8], ["barrel", 122, 31.7], ["cone", 125, 31.5],
  ["barricade", 130, 31.6], ["cone", 134, 31.5], ["cone", 137, 31.5],
  ["cone", 118, 20.5], ["barricade", 122, 20.4], ["crate", 127, 20.2], ["bin", 138, 20.3],
  // Studio fork
  ["bin", 155.6, -8], ["crate", 155.7, -14], ["crate", 155.6, -15.1], ["barrel", 155.5, -24],
  ["cone", 155.3, -36], ["cone", 144.8, -12], ["cone", 144.8, -18],
  // Raghu Motors lane
  ["barrel", 56.7, -44], ["barrel", 56.8, -42.9], ["crate", 56.8, -31], ["cone", 56.8, -12],
  // Pharmacy bend ends
  ["cone", 8, 20.3], ["cone", 11, 20.3], ["bin", 53, 31.8], ["crate", -9, 31.9],
  // Cinema lane
  ["bin", -16.6, -17], ["crate", -16.5, -8], ["barrel", -16.6, 2],
  // River road
  ["crate", 42, -81.3], ["crate", 43.1, -81.4], ["barrel", 50, -81.4],
  ["cone", 114, -81.6], ["cone", 117, -81.6], ["barricade", 121, -81.3]
];

export function createStreetProps(): PropState[] {
  return LAYOUT.map(([kind, x, z], i) => {
    const size = { ...PROP_SPECS[kind].size };
    return {
      id: `prop.${kind}_${i}`,
      kind,
      position: { x, y: size.y / 2, z },
      rotation: { x: 0, y: 0, z: 0, w: 1 },
      size,
      knocked: false
    };
  });
}
