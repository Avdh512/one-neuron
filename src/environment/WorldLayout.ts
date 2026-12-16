import { RNG } from '../core/rng';
import { getPonds, PLAY_RADIUS, Pond, terrainHeight } from '../core/terrain';

/** The vertical challenge tiers. These are environmental settings, never generation milestones. */
export const TIER_HEIGHTS = [0.2, 0.5, 1, 2, 5, 10, 20, 50, 100] as const;
export const TIER_COPIES = [6, 5, 3, 2, 2, 2, 2, 2, 2] as const;
export const TIER_MAX = TIER_HEIGHTS.length - 1;

export function tierForHeight(height: number): number {
  let tier = 0;
  for (let i = 0; i < TIER_HEIGHTS.length; i++) {
    if (height + 1e-6 >= TIER_HEIGHTS[i]) tier = i;
  }
  return tier;
}

export function tierLabel(tier: number): string {
  const h = TIER_HEIGHTS[tier];
  return `${h} m`;
}

export interface Tree {
  id: number;
  x: number;
  z: number;
  y: number;
  scale: number;
  trunkHeight: number;
  kind: 'canopy' | 'pine';
  rot: number;
  hue: number;
}

export interface Rock {
  id: number;
  x: number;
  z: number;
  y: number;
  scale: number;
  radius: number;
  rot: number;
  tilt: number;
  tone: number;
}

export interface Bush {
  id: number;
  x: number;
  z: number;
  y: number;
  scale: number;
  hue: number;
}

export interface AppleSlot {
  slotId: string;
  tier: number;
  copy: number;
  x: number;
  z: number;
}

export interface Collider {
  x: number;
  z: number;
  y: number;
  radius: number;
  height: number;
}

export interface WorldLayout {
  seed: number;
  ponds: Pond[];
  trees: Tree[];
  rocks: Rock[];
  bushes: Bush[];
  appleSlots: AppleSlot[];
}

const AVOID_TIER_COPY = 2.6;

export function createWorldLayout(seed: number): WorldLayout {
  const ponds = getPonds(seed);
  const rng = new RNG((seed ^ 0x51a7c0de) >>> 0);

  const trees: Tree[] = [];
  const rocks: Rock[] = [];
  const bushes: Bush[] = [];

  const nearPond = (x: number, z: number, extra = 0) => {
    for (const p of ponds) {
      if (Math.hypot(x - p.x, z - p.z) < p.radius * 0.92 + extra) return true;
    }
    return false;
  };

  // Trees: a sparse inner set (real obstacles) and a lush perimeter ring.
  let treeId = 0;
  for (let i = 0; i < 7; i++) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = rng.range(15, PLAY_RADIUS - 2.5);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const scale = rng.range(0.82, 1.22);
      if (nearPond(x, z, 1) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 4.2)) continue;
      const kind: Tree['kind'] = rng.chance(0.3) ? 'pine' : 'canopy';
      trees.push({
        id: treeId++,
        x,
        z,
        y: terrainHeight(x, z, seed),
        scale,
        trunkHeight: (kind === 'pine' ? 2.4 : 2.05) * scale,
        kind,
        rot: rng.range(0, Math.PI * 2),
        hue: rng.range(0.24, 0.36),
      });
      break;
    }
  }
  for (let i = 0; i < 48; i++) {
    for (let attempt = 0; attempt < 30; attempt++) {
      const angle = (i / 48) * Math.PI * 2 + rng.range(-0.18, 0.18);
      const radius = rng.range(PLAY_RADIUS + 1.5, 55);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      if (nearPond(x, z, 0.8) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 2.8)) continue;
      const scale = rng.range(1.0, 1.85) * (0.88 + 0.12 * Math.min(1, radius / 45));
      const kind: Tree['kind'] = rng.chance(0.36) ? 'pine' : 'canopy';
      trees.push({
        id: treeId++,
        x,
        z,
        y: terrainHeight(x, z, seed),
        scale,
        trunkHeight: (kind === 'pine' ? 2.55 : 2.15) * scale,
        kind,
        rot: rng.range(0, Math.PI * 2),
        hue: rng.range(0.23, 0.37),
      });
      break;
    }
  }

  // Rocks: small inner obstacles and scenic outer boulders.
  let rockId = 0;
  for (let i = 0; i < 8; i++) {
    for (let attempt = 0; attempt < 40; attempt++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = rng.range(11, PLAY_RADIUS - 3);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const scale = rng.range(0.36, 0.82);
      if (nearPond(x, z, 1) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 2.6) || rocks.some((r) => Math.hypot(r.x - x, r.z - z) < 4)) continue;
      rocks.push({
        id: rockId++,
        x,
        z,
        y: terrainHeight(x, z, seed),
        scale,
        radius: scale * 0.78,
        rot: rng.range(0, Math.PI * 2),
        tilt: rng.range(-0.25, 0.25),
        tone: rng.range(0.42, 0.6),
      });
      break;
    }
  }
  for (let i = 0; i < 26; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const radius = rng.range(PLAY_RADIUS + 1, 56);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    const scale = rng.range(0.65, 1.75);
    if (nearPond(x, z, 0.2) || trees.some((t) => Math.hypot(t.x - x, t.z - z) < 1.7) || rocks.some((r) => Math.hypot(r.x - x, r.z - z) < 2.2)) continue;
    rocks.push({
      id: rockId++,
      x,
      z,
      y: terrainHeight(x, z, seed),
      scale,
      radius: scale * 0.78,
      rot: rng.range(0, Math.PI * 2),
      tilt: rng.range(-0.3, 0.3),
      tone: rng.range(0.4, 0.62),
    });
  }

  // Bushes (scenery, no collision).
  for (let i = 0; i < 58; i++) {
    const angle = rng.range(0, Math.PI * 2);
    const radius = rng.range(6, 54);
    const x = Math.cos(angle) * radius;
    const z = Math.sin(angle) * radius;
    if (nearPond(x, z, 0.4)) continue;
    const scale = rng.range(0.35, 1.0) * (radius > 30 ? 1.15 : 0.8);
    bushes.push({ id: i, x, z, y: terrainHeight(x, z, seed), scale, hue: rng.range(0.23, 0.36) });
  }

  // Food slots for every tier. Higher tiers are unlocked later by the challenge system.
  const appleSlots: AppleSlot[] = [];
  const appleRng = new RNG((seed ^ 0x0a991e55) >>> 0);
  const colliders: Collider[] = [
    ...trees.map((t) => ({ x: t.x, z: t.z, y: t.y, radius: Math.max(0.32, 0.48 * t.scale), height: t.trunkHeight })),
    ...rocks.map((r) => ({ x: r.x, z: r.z, y: r.y, radius: r.radius, height: r.radius * 1.25 })),
  ];
  // Food "ladders": ground apples are scattered; every higher tier appears just
  // beside a parent apple of the tier below, so the vertical challenge literally
  // rises out of the feeding sites rather than appearing in unrelated places.
  // This is environmental design only; no organism is guided toward it.
  for (let tier = 0; tier < TIER_HEIGHTS.length; tier++) {
    for (let copy = 0; copy < TIER_COPIES[tier]; copy++) {
      let best: { x: number; z: number } | null = null;
      const parent = tier >= 1 ? appleSlots.find((s) => s.tier === tier - 1 && s.copy === copy) : undefined;
      for (let attempt = 0; attempt < 110; attempt++) {
        let x: number;
        let z: number;
        if (parent) {
          const angle = appleRng.range(0, Math.PI * 2);
          const dist = attempt < 86 ? appleRng.range(0.95, 1.75) : appleRng.range(1.9, 3.0);
          x = parent.x + Math.cos(angle) * dist;
          z = parent.z + Math.sin(angle) * dist;
        } else {
          const angle = appleRng.range(0, Math.PI * 2);
          const radius = appleRng.range(3.2, 11.5);
          x = Math.cos(angle) * radius;
          z = Math.sin(angle) * radius;
        }
        const r = Math.hypot(x, z);
        if (r > 27) continue;
        let ok = !nearPond(x, z, 1.4);
        if (ok) {
          for (const c of colliders) {
            if (Math.hypot(c.x - x, c.z - z) < c.radius + 1.25) {
              ok = false;
              break;
            }
          }
        }
        if (ok) {
          const minSep = parent ? 0.8 : AVOID_TIER_COPY;
          for (const s of appleSlots) {
            if (Math.hypot(s.x - x, s.z - z) < minSep) {
              ok = false;
              break;
            }
          }
        }
        if (ok) {
          best = { x, z };
          break;
        }
      }
      if (!best) {
        if (parent) {
          const dx = parent.x >= 0 ? 1.4 : -1.4;
          best = { x: Math.max(-27, Math.min(27, parent.x + dx)), z: parent.z + 0.8 };
        } else {
          best = { x: appleRng.range(-10, 10), z: appleRng.range(-10, 10) };
        }
      }
      appleSlots.push({ slotId: `T${tier}C${copy}`, tier, copy, x: best.x, z: best.z });
    }
  }

  return { seed, ponds, trees, rocks, bushes, appleSlots };
}

/** Collision field used by the physics (static natural obstacles). */
export function layoutColliders(layout: WorldLayout): Collider[] {
  const out: Collider[] = [];
  for (const t of layout.trees) {
    if (Math.hypot(t.x, t.z) < PLAY_RADIUS + 3) {
      out.push({ x: t.x, z: t.z, y: t.y, radius: Math.max(0.32, 0.48 * t.scale), height: t.trunkHeight * 0.85 });
    }
  }
  for (const r of layout.rocks) {
    if (Math.hypot(r.x, r.z) < PLAY_RADIUS + 3) {
      out.push({ x: r.x, z: r.z, y: r.y, radius: r.radius, height: r.radius * 1.35 });
    }
  }
  return out;
}
