import { clamp, smoothstep } from '../ai/constants';

/**
 * The terrain is an analytic height field shared by the renderer and the
 * headless physics. 1 world unit = 1 metre.
 */
export const PLAY_RADIUS = 34;
export const WORLD_HALF_EXTENT = 80;

export interface Pond {
  id: number;
  x: number;
  z: number;
  radius: number;
  waterY: number;
}

const pondCache = new Map<number, Pond[]>();

export function getPonds(seed: number): Pond[] {
  const s = seed >>> 0;
  const cached = pondCache.get(s);
  if (cached) return cached;
  const basePhase = ((s % 997) / 997) * Math.PI * 2;
  const ponds: Pond[] = [];
  const count = 3;
  for (let i = 0; i < count; i++) {
    const angle = basePhase + 0.55 + i * 2.16 + ((s >>> (i * 3 + 2)) & 15) * 0.015;
    const radius = 41 + 6.5 * Math.sin(i * 2.3 + basePhase);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const base = baseTerrainRaw(x, z, seed, 0);
    ponds.push({ id: i, x, z, radius: 6.4 + 1.6 * Math.sin(i * 1.7 + basePhase), waterY: base - 0.72 });
  }
  if (pondCache.size > 12) {
    const firstKey = pondCache.keys().next().value as number | undefined;
    if (firstKey !== undefined) pondCache.delete(firstKey);
  }
  pondCache.set(s, ponds);
  return ponds;
}

function baseTerrainRaw(x: number, z: number, seed: number, pondMask: number): number {
  const s = seed >>> 0;
  const phase = ((s % 1009) / 1009) * Math.PI * 2 + ((s >>> 11) & 255) * 0.002;
  const r = Math.hypot(x, z);
  const hills = 0.35 + 0.65 * smoothstep(4, 27, r);
  let h =
    hills *
    (1.05 * Math.sin(x * 0.071 + phase) * Math.cos(z * 0.061 - phase * 0.4) +
      0.5 * Math.sin((x * 0.6 + z * 0.8) * 0.105 + 1.75 + phase * 0.6) +
      0.22 * Math.sin(x * 0.205 - z * 0.17 + phase * 2.1));
  // A shallow bowl rising gently outside the arena gives the world a horizon.
  h += 0.032 * Math.pow(Math.max(0, r - 33), 1.28);

  if (pondMask > 0) {
    const ponds = rawPonds(seed);
    for (const p of ponds) {
      const d = Math.hypot(x - p.x, z - p.z);
      if (d < p.radius * 1.8) {
        const t = 1 - smoothstep(p.radius * 0.55, p.radius * 1.75, d);
        h -= 2.25 * t * pondMask;
      }
    }
  }
  return h;
}

/** Pond shapes, cached per seed (used by the terrain bowl depressions). */
function rawPonds(seed: number): Pond[] {
  return getPonds(seed);
}

export function terrainHeight(x: number, z: number, seed: number): number {
  return baseTerrainRaw(x, z, seed, 1);
}

/** Approximate surface normal (not normalised, y = 1). */
export function terrainSlope(x: number, z: number, seed: number): { dx: number; dz: number } {
  const e = 0.35;
  const dx = (terrainHeight(x + e, z, seed) - terrainHeight(x - e, z, seed)) / (2 * e);
  const dz = (terrainHeight(x, z + e, seed) - terrainHeight(x, z - e, seed)) / (2 * e);
  return { dx, dz };
}

export function terrainColor(x: number, z: number, y: number, seed: number): [number, number, number] {
  // returns sRGB-ish floats; the renderer converts to linear via THREE.Color
  const slope = Math.hypot(
    (terrainHeight(x + 0.8, z, seed) - terrainHeight(x - 0.8, z, seed)) / 1.6,
    (terrainHeight(x, z + 0.8, seed) - terrainHeight(x, z - 0.8, seed)) / 1.6,
  );
  const n1 = 0.5 + 0.5 * Math.sin(x * 0.33 + seed * 0.0001) * Math.cos(z * 0.27 - seed * 0.00007);
  const n2 = 0.5 + 0.5 * Math.sin(x * 0.11 + z * 0.17 + 1.4);
  let r = 0.16 + 0.06 * n2;
  let g = 0.275 + 0.085 * n1 + 0.035 * smoothstep(0.5, 2.2, y);
  let b = 0.145 + 0.04 * n2;
  // dry, warm earth on steeper slopes and worn patches
  const earth = clamp(smoothstep(0.26, 0.52, slope) + 0.24 * smoothstep(0.62, 0.9, n1) * smoothstep(0.45, 0.8, n2), 0, 0.82);
  r = r * (1 - earth) + 0.38 * earth;
  g = g * (1 - earth) + 0.31 * earth;
  b = b * (1 - earth) + 0.22 * earth;
  return [r, g, b];
}
