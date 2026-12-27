interface Point { x: number; z: number }
interface Road { a: Point; b: Point }

/** A spot on a road a short way behind the player for the next police jeep. */
export function pickSpawnPoint(roads: readonly Road[], pos: Point, yaw: number): { x: number; y: number; z: number } {
  const fx = Math.sin(yaw);
  const fz = Math.cos(yaw);
  let best: Point | null = null;
  let bestScore = Infinity;
  for (const { a, b } of roads) {
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const samples = Math.max(1, Math.ceil(length / 3));
    for (let i = 0; i <= samples; i++) {
      const x = a.x + ((b.x - a.x) * i) / samples;
      const z = a.z + ((b.z - a.z) * i) / samples;
      const d = Math.hypot(x - pos.x, z - pos.z);
      if (d < 20 || d > 45) continue;
      const ahead = ((x - pos.x) * fx + (z - pos.z) * fz) / d;
      const score = ahead + Math.abs(d - 28) / 40;
      if (score < bestScore) {
        bestScore = score;
        best = { x, z };
      }
    }
  }
  return best ? { x: best.x, y: 0, z: best.z } : { x: pos.x - fx * 24, y: 0, z: pos.z - fz * 24 };
}
