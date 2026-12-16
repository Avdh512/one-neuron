import { RNG } from '../core/rng';
import type { WorldConfig } from './types';

/**
 * Shared, deterministic environment layout. Both the worker-side collision /
 * spawning logic and the main-thread renderer build from this single layout,
 * so coral heads and rocks visible on screen are exactly where the organisms
 * collide with them.
 */

export interface LayoutParams {
  seed: number;
  width: number;
  length: number;
  depth: number;
  terrainComplexity: number;
}

export interface RockSpec {
  x: number;
  y: number;
  z: number;
  sx: number;
  sy: number;
  sz: number;
  rotY: number;
  rotX: number;
  rotZ: number;
  colorIdx: number;
  /** rock shape variation: 0 angular boulder, 1 slab, 2 spire */
  shape: number;
}

export type CoralType = 0 | 1 | 2 | 3; // branch, fan, brain, table

export interface CoralSpec {
  x: number;
  y: number;
  z: number;
  scale: number;
  rotY: number;
  tilt: number;
  type: CoralType;
  colorIdx: number;
}

export interface KelpSpec {
  x: number;
  y: number;
  z: number;
  height: number;
  width: number;
  phase: number;
  colorIdx: number;
  kind: 'kelp' | 'seagrass';
  rotY: number;
}

export interface CaveSpec {
  x: number;
  y: number;
  z: number;
  rotY: number;
  radius: number;
}

export interface ObstacleSpec {
  id: number;
  x: number;
  y: number;
  z: number;
  radius: number;
  kind: 'rock' | 'coral';
}

export interface WorldLayout {
  params: LayoutParams;
  floorBase: number;
  floorAmp: number;
  phases: [number, number, number, number];
  rocks: RockSpec[];
  corals: CoralSpec[];
  kelp: KelpSpec[];
  caves: CaveSpec[];
  obstacles: ObstacleSpec[];
  habitat: {
    floorBase: number;
    floorAmp: number;
    minSpawnY: number;
    maxSpawnY: number;
    centerY: number;
  };
  reefSites: { x: number; z: number; radius: number }[];
}

const TAU = Math.PI * 2;

export function createLayout(params: LayoutParams): WorldLayout {
  const { seed, width, length, depth, terrainComplexity: cx } = params;
  const rng = new RNG((seed ^ 0x85ebca6b) >>> 0);
  const phases: [number, number, number, number] = [
    rng.range(0, TAU),
    rng.range(0, TAU),
    rng.range(0, TAU),
    rng.range(0, TAU),
  ];
  const floorBase = -depth * 0.84;
  const floorAmp = depth * (0.02 + 0.035 * cx);
  const partial: WorldLayout = {
    params,
    floorBase,
    floorAmp,
    phases,
    rocks: [],
    corals: [],
    kelp: [],
    caves: [],
    obstacles: [],
    habitat: { floorBase, floorAmp, minSpawnY: 0, maxSpawnY: 0, centerY: 0 },
    reefSites: [],
  };

  const minSpawnY = floorBase - floorAmp + 1.2;
  const maxSpawnY = depth <= 60 ? -1.6 : Math.min(-1.6, floorBase + floorAmp + Math.min(24, depth * 0.12));
  partial.habitat = {
    floorBase,
    floorAmp,
    minSpawnY,
    maxSpawnY,
    centerY: (minSpawnY + maxSpawnY) * 0.5,
  };

  // Reef focal points: coral and kelp cluster around these.
  const siteCount = 5;
  for (let i = 0; i < siteCount; i++) {
    partial.reefSites.push({
      x: rng.range(-width * 0.3, width * 0.3),
      z: rng.range(-length * 0.32, length * 0.32),
      radius: rng.range(width * 0.07, width * 0.13),
    });
  }

  let obstacleId = 1;
  const addObstacle = (x: number, y: number, z: number, radius: number, kind: 'rock' | 'coral') => {
    partial.obstacles.push({ id: obstacleId++, x, y, z, radius, kind });
  };

  // Underwater caves: rock arches with a passable opening. The top lintel is
  // deliberately not a collider so organisms can swim through the opening.
  const caveCount = width >= 70 ? (depth <= 60 ? 2 : 1) : 1;
  for (let c = 0; c < caveCount; c++) {
    const cxPos = (c === 0 ? -1 : 1) * width * rng.range(0.18, 0.3);
    const cz = c === 0 ? rng.range(-length * 0.24, -length * 0.1) : rng.range(length * 0.08, length * 0.28);
    const rotY = rng.range(-0.7, 0.7) + (c === 0 ? 0 : Math.PI);
    const R = Math.min(width, length) * rng.range(0.075, 0.1);
    const fy = floorHeight(partial, cxPos, cz);
    partial.caves.push({ x: cxPos, y: fy, z: cz, rotY, radius: R });
    const rocksInArch = 11;
    for (let i = 0; i < rocksInArch; i++) {
      const a = (i / (rocksInArch - 1)) * Math.PI;
      const lx = Math.cos(a) * R * 1.28;
      const ly = Math.sin(a) * R * 0.98;
      const wx = cxPos + lx * Math.cos(rotY);
      const wz = cz - lx * Math.sin(rotY);
      const wobble = rng.range(0.9, 1.12);
      const sx = R * rng.range(0.38, 0.52) * wobble;
      const sy = R * rng.range(0.34, 0.48) * wobble;
      const sz = R * rng.range(0.62, 0.86);
      partial.rocks.push({
        x: wx,
        y: fy + ly + sy * 0.18,
        z: wz,
        sx,
        sy,
        sz,
        rotY: rotY + rng.range(-0.25, 0.25),
        rotX: rng.range(-0.2, 0.2),
        rotZ: -Math.cos(a) * 0.45,
        colorIdx: rng.int(0, 3),
        shape: 0,
      });
      // The arch opening stays clear; only lower side rocks are colliders.
      const isUpperLintel = i >= 3 && i <= rocksInArch - 4 && ly > R * 0.72;
      if (!isUpperLintel) {
        addObstacle(wx, fy + ly * 0.72, wz, R * 0.26, 'rock');
      }
    }
  }

  // Scattered boulders and rock outcrops.
  const rockCount = Math.round((38 + cx * 36) * (width * length) / 10000);
  for (let i = 0; i < rockCount; i++) {
    const x = rng.range(-width * 0.47, width * 0.47);
    const z = rng.range(-length * 0.47, length * 0.47);
    const edgeBias = Math.min(1, (Math.abs(x) / (width * 0.5)) ** 2 + (Math.abs(z) / (length * 0.5)) ** 2);
    const big = rng.chance(0.3) && edgeBias < 1.25;
    const base = big ? rng.range(1.4, 3.2) : rng.range(0.35, 1.25);
    const shape = rng.pick([0, 0, 0, 1, 2] as const);
    const sx = base * rng.range(0.8, 1.25);
    const sy = base * (shape === 1 ? rng.range(0.35, 0.6) : rng.range(0.65, 1.05));
    const sz = base * rng.range(0.75, 1.2);
    const fy = floorHeight(partial, x, z);
    const y = fy + sy * 0.18;
    partial.rocks.push({
      x,
      y,
      z,
      sx,
      sy,
      sz,
      rotY: rng.range(0, TAU),
      rotX: rng.range(-0.2, 0.2),
      rotZ: rng.range(-0.2, 0.2),
      colorIdx: rng.int(0, 3),
      shape,
    });
    if (base > 1.25) addObstacle(x, y, z, Math.min(sx, sz) * 0.78, 'rock');
  }

  // Corals: branching, sea-fan, brain and table forms clustered around reef sites.
  const coralCount = Math.round((26 + cx * 26) * (width * length) / 10000);
  for (let i = 0; i < coralCount; i++) {
    const site = rng.chance(0.78) ? rng.pick(partial.reefSites) : null;
    let x: number;
    let z: number;
    if (site) {
      const a = rng.range(0, TAU);
      const r = Math.sqrt(rng.next()) * site.radius;
      x = site.x + Math.cos(a) * r;
      z = site.z + Math.sin(a) * r;
    } else {
      x = rng.range(-width * 0.45, width * 0.45);
      z = rng.range(-length * 0.45, length * 0.45);
    }
    x = Math.max(-width * 0.47, Math.min(width * 0.47, x));
    z = Math.max(-length * 0.47, Math.min(length * 0.47, z));
    const type = rng.pick([0, 0, 0, 1, 1, 2, 2, 3] as const);
    const scale = rng.range(0.75, 1.35);
    const fy = floorHeight(partial, x, z);
    partial.corals.push({
      x,
      y: fy + (type === 3 ? scale * 0.65 : 0),
      z,
      scale,
      rotY: rng.range(0, TAU),
      tilt: rng.range(-0.12, 0.12),
      type,
      colorIdx: rng.int(0, 5),
    });
    if (type === 2 || type === 3) {
      addObstacle(x, fy + scale * 0.55, z, scale * (type === 2 ? 0.62 : 0.5), 'coral');
    }
  }

  // Kelp forests and seagrass meadows. Tall kelp is clustered into stands.
  const kelpStands = 4;
  const kelpScale = depth <= 60 ? 1 : 1.8;
  for (let k = 0; k < kelpStands; k++) {
    const stand = rng.pick(partial.reefSites);
    const sx = stand.x + rng.range(-width * 0.08, width * 0.08);
    const sz = stand.z + rng.range(-length * 0.08, length * 0.08);
    const strands = Math.round(5 + cx * 5);
    for (let i = 0; i < strands; i++) {
      const x = Math.max(-width * 0.46, Math.min(width * 0.46, sx + rng.gaussian(0, width * 0.035)));
      const z = Math.max(-length * 0.46, Math.min(length * 0.46, sz + rng.gaussian(0, length * 0.035)));
      partial.kelp.push({
        x,
        y: floorHeight(partial, x, z),
        z,
        height: rng.range(3.6, 7.8) * kelpScale,
        width: rng.range(0.35, 0.72) * kelpScale,
        phase: rng.range(0, TAU),
        colorIdx: rng.int(0, 3),
        kind: 'kelp',
        rotY: rng.range(0, TAU),
      });
    }
  }
  const grassCount = Math.round((42 + cx * 42) * (width * length) / 10000);
  for (let i = 0; i < grassCount; i++) {
    const site = rng.chance(0.6) ? rng.pick(partial.reefSites) : null;
    const a = rng.range(0, TAU);
    const r = site ? Math.sqrt(rng.next()) * site.radius * 1.5 : 0;
    const x = Math.max(-width * 0.46, Math.min(width * 0.46, (site ? site.x : 0) + Math.cos(a) * r + (site ? 0 : rng.range(-width * 0.44, width * 0.44))));
    const z = Math.max(-length * 0.46, Math.min(length * 0.46, (site ? site.z : 0) + Math.sin(a) * r + (site ? 0 : rng.range(-length * 0.44, length * 0.44))));
    partial.kelp.push({
      x,
      y: floorHeight(partial, x, z),
      z,
      height: rng.range(0.7, 2.0) * (depth <= 60 ? 1 : 1.4),
      width: rng.range(0.28, 0.55),
      phase: rng.range(0, TAU),
      colorIdx: rng.int(0, 3),
      kind: 'seagrass',
      rotY: rng.range(0, TAU),
    });
  }

  return partial;
}

/** Analytic seafloor height at world (x, z). Deterministic for a layout. */
export function floorHeight(layout: Pick<WorldLayout, 'floorBase' | 'floorAmp' | 'phases' | 'params'>, x: number, z: number): number {
  const [p1, p2, p3, p4] = layout.phases;
  const wave =
    0.55 * Math.sin(x * 0.055 + p1) * Math.cos(z * 0.047 + p2) +
    0.3 * Math.sin((x + z) * 0.032 + p3) +
    0.25 * Math.cos(x * 0.09 - z * 0.07 + p4);
  // A soft central shelf gives the reef somewhere level to grow.
  const cx = layout.params.width * 0.5;
  const cz = layout.params.length * 0.5;
  const shelf = Math.exp(-(((x + cx * 0.12) / (layout.params.width * 0.24)) ** 2 + ((z - cz * 0.05) / (layout.params.length * 0.24)) ** 2));
  const raw = layout.floorBase + layout.floorAmp * (wave * (1 - 0.35 * shelf) + 0.16 * shelf);
  const minFloor = -layout.params.depth + 1.2;
  const maxFloor = -layout.params.depth * 0.7;
  return Math.max(minFloor, Math.min(maxFloor, raw));
}

export function layoutFromWorldConfig(seed: number, world: WorldConfig): WorldLayout {
  return createLayout({
    seed,
    width: world.width,
    length: world.length,
    depth: world.depth,
    terrainComplexity: world.terrainComplexity,
  });
}

/** Which ocean zone does an absolute depth (metres below surface) fall in? */
export function depthZone(depthMetres: number): { name: string; range: string; index: number } {
  if (depthMetres < 200) return { name: 'Sunlit Zone', range: '0–200 m', index: 0 };
  if (depthMetres < 1000) return { name: 'Twilight Zone', range: '200–1,000 m', index: 1 };
  if (depthMetres < 4000) return { name: 'Midnight Zone', range: '1,000–4,000 m', index: 2 };
  if (depthMetres < 6000) return { name: 'Abyssal Zone', range: '4,000–6,000 m', index: 3 };
  return { name: 'Hadal Zone', range: '6,000–11,000 m', index: 4 };
}
