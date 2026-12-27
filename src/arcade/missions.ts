/** Rotating missions, the date-seeded daily challenge and the paint shop. Pure data and math. */

export type Metric =
  | "distanceM"
  | "driftSec"
  | "escapes"
  | "maxCombo"
  | "nearMisses"
  | "score"
  | "policeWrecked"
  | "propsHit"
  | "elapsedSec";

/** "total" adds up across runs; "run" has to be reached inside a single run. */
export type Scope = "total" | "run";

export interface Goal {
  metric: Metric;
  scope: Scope;
  target: number;
  label: string;
  labelHi: string;
  reward: number;
}

type Template = Omit<Goal, "label" | "labelHi"> & { label: (n: string) => string; labelHi: (n: string) => string };

const POOL: readonly Template[] = [
  { metric: "distanceM", scope: "total", target: 1500, reward: 40, label: (n) => `Drive ${n} m`, labelHi: (n) => `${n} मीटर चलाओ` },
  { metric: "driftSec", scope: "total", target: 8, reward: 40, label: (n) => `Drift for ${n} seconds`, labelHi: (n) => `${n} सेकंड ड्रिफ़्ट` },
  { metric: "escapes", scope: "total", target: 1, reward: 60, label: (n) => `Lose the police ${n}×`, labelHi: (n) => `पुलिस को ${n} बार चकमा दो` },
  { metric: "maxCombo", scope: "run", target: 4, reward: 60, label: (n) => `Reach a ×${n} combo`, labelHi: (n) => `×${n} कॉम्बो बनाओ` },
  { metric: "nearMisses", scope: "total", target: 10, reward: 60, label: (n) => `${n} near misses`, labelHi: (n) => `${n} बाल-बाल बचाव` },
  { metric: "score", scope: "run", target: 5000, reward: 80, label: (n) => `Score ${n} in one run`, labelHi: (n) => `एक रन में ${n} स्कोर` },
  { metric: "propsHit", scope: "total", target: 10, reward: 50, label: (n) => `Smash ${n} street props`, labelHi: (n) => `${n} सड़क का सामान उड़ाओ` },
  { metric: "elapsedSec", scope: "run", target: 90, reward: 80, label: (n) => `Survive ${n} s in one run`, labelHi: (n) => `एक रन में ${n} सेकंड टिको` },
  { metric: "policeWrecked", scope: "total", target: 1, reward: 100, label: (n) => `Wreck ${n} police jeep`, labelHi: (n) => `${n} पुलिस जीप ठोको` }
];

const format = (n: number) => n.toLocaleString("en-IN");

function fill(t: Template, target: number, reward: number): Goal {
  return {
    metric: t.metric,
    scope: t.scope,
    target,
    reward,
    label: t.label(format(target)),
    labelHi: t.labelHi(format(target))
  };
}

/** Mission number `index` of an endless sequence; every full lap of the pool asks for more. */
export function missionAt(index: number): Goal {
  const template = POOL[index % POOL.length];
  const lap = Math.floor(index / POOL.length) + 1;
  // The combo meter stops at 8, so a combo goal must never ask for more.
  const target = template.metric === "maxCombo" ? Math.min(8, template.target + lap - 1) : template.target * lap;
  return fill(template, target, template.reward * lap);
}

const DAILY: readonly Template[] = [
  { metric: "distanceM", scope: "run", target: 800, reward: 100, label: (n) => `Drive ${n} m in one run`, labelHi: (n) => `एक रन में ${n} मीटर` },
  { metric: "driftSec", scope: "run", target: 5, reward: 100, label: (n) => `Drift ${n} s in one run`, labelHi: (n) => `एक रन में ${n} सेकंड ड्रिफ़्ट` },
  { metric: "escapes", scope: "run", target: 1, reward: 120, label: (n) => `Lose the police ${n}× in one run`, labelHi: (n) => `एक रन में ${n} बार बच निकलो` },
  { metric: "score", scope: "run", target: 3000, reward: 100, label: (n) => `Score ${n} in one run`, labelHi: (n) => `एक रन में ${n} स्कोर` },
  { metric: "elapsedSec", scope: "run", target: 60, reward: 100, label: (n) => `Survive ${n} s`, labelHi: (n) => `${n} सेकंड टिको` }
];

export function dateKey(date: Date): string {
  const two = (n: number) => String(n).padStart(2, "0");
  return `${date.getFullYear()}-${two(date.getMonth() + 1)}-${two(date.getDate())}`;
}

/** Same date, same challenge, for everybody, with no server. */
export function dailyChallenge(key: string): Goal {
  let hash = 2166136261;
  for (let i = 0; i < key.length; i++) hash = Math.imul(hash ^ key.charCodeAt(i), 16777619) >>> 0;
  const template = DAILY[hash % DAILY.length];
  return fill(template, template.target, template.reward);
}

export interface Paint {
  id: string;
  name: string;
  hex: string;
  price: number;
}

export const PAINTS: readonly Paint[] = [
  { id: "naaz-red", name: "Naaz Red", hex: "#a9241d", price: 0 },
  { id: "marigold", name: "Marigold", hex: "#d9930f", price: 100 },
  { id: "monsoon", name: "Monsoon Teal", hex: "#0f7c78", price: 250 },
  { id: "midnight", name: "Midnight Show", hex: "#1c2f7a", price: 400 },
  { id: "gulaal", name: "Gulaal Pink", hex: "#c0266a", price: 600 },
  { id: "premiere", name: "Premiere Cream", hex: "#e9dcb8", price: 900 }
];
