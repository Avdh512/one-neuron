import type { SimConfig } from '../core/config';
import { Genome } from '../ai/genome';
import { NeuralNetwork } from '../ai/neural';
import {
  JUVENILE_GROWTH,
  MorphologyDerived,
  deriveMorphologyFromParts,
  phenotypeGrowthFactor,
  scaleMorphology,
} from './Morphology';
import { createEmptyStats, OrganismStats } from './OrganismStats';
import type { FitnessBreakdown } from '../evolution/FitnessEvaluator';
import { evaluateFitness } from '../evolution/FitnessEvaluator';
import type { ActivityMode } from '../physics/flight';
import type { Vec3 } from '../physics/aerodynamics';
import type { ReplayFrame } from '../core/types';

/** Runtime-only rolling sample kept per organism so a new record can include its lead-up. */
export type ReplaySample = ReplayFrame & { tAbs: number };

export interface OrganismInit {
  id: string;
  name?: string;
  deme: number;
  generationBorn: number;
  genome: Genome;
  speciesId: number;
  parentIds: string[];
  origin: 'reproduction' | 'archive-introduction';
  cfg: SimConfig;
  x?: number;
  y?: number;
  z?: number;
}

export class Organism {
  readonly id: string;
  name: string;
  readonly deme: number;
  readonly generationBorn: number;
  readonly genome: Genome;
  speciesId: number;
  readonly speciesAtBirth: number;
  readonly parentIds: string[];
  readonly origin: 'reproduction' | 'archive-introduction';
  /** Phenotype morphology after lifetime growth (genome.morph is the adult genetic plan). */
  phenotypeMorph: ReturnType<typeof scaleMorphology>;
  /** Current phenotype-derived anatomy, mass, wing area, leg power, etc. */
  derived: MorphologyDerived;
  readonly net: NeuralNetwork;
  /** Structural growth in [JUVENILE_GROWTH, 1]. Grows with age when fed. */
  growth = JUVENILE_GROWTH;
  /** Linear body scale applied visually (growth × turgor). */
  bodyScale = JUVENILE_GROWTH;

  pos: Vec3;
  vel: Vec3 = { x: 0, y: 0, z: 0 };
  yaw: number;
  pitch = 0;
  roll = 0;
  yawRate = 0;
  pitchRate = 0;
  rollRate = 0;

  energy: number;
  maxEnergy: number;
  age = 0;
  alive = true;
  deathCause: string | null = null;
  deathTime: number | null = null;

  grounded = true;
  airborneTime = 0;
  timeSinceJump = 99;
  jumpCooldown = 0;
  collisionCooldown = 0;
  flapPhase = 0;
  flapDrive = 0;
  sweep = 0;
  wingAngleCmd = 0;
  activity: ActivityMode = 'grounded';
  lastAeroUpForce = 0;
  lastGlideLiftUp = 0;
  lastFlapLiftUp = 0;
  lastAirSpeed = 0;
  lastWingArea = 0;

  sensors: number[];
  outputs: number[];

  stats: OrganismStats = createEmptyStats();
  progressEMA = 0;
  prevFoodDist: number | null = null;
  ancestors: string[] = [];
  childrenIds: string[] = [];
  matingCount = 0;
  generationOfDeath: number | null = null;
  /** Runtime-only rolling trajectory buffer; never serialised for every organism. */
  replayBuffer: ReplaySample[] = [];

  constructor(init: OrganismInit) {
    this.id = init.id;
    this.name = init.name ?? init.id;
    this.deme = init.deme;
    this.generationBorn = init.generationBorn;
    this.genome = init.genome;
    this.speciesId = init.speciesId;
    this.speciesAtBirth = init.speciesId;
    this.parentIds = init.parentIds;
    this.origin = init.origin;
    this.maxEnergy = init.cfg.maxEnergy;
    this.energy = this.maxEnergy * init.cfg.initialEnergyFraction;
    this.growth = JUVENILE_GROWTH;
    this.bodyScale = phenotypeGrowthFactor(this.growth, this.energy / Math.max(1, this.maxEnergy));
    this.phenotypeMorph = scaleMorphology(init.genome.morph, this.bodyScale);
    this.derived = deriveMorphologyFromParts(this.phenotypeMorph);
    this.net = new NeuralNetwork(init.genome);
    this.pos = { x: init.x ?? 0, y: init.y ?? 0, z: init.z ?? 0 };
    // Spread founders around the origin with deterministic per-deme orientation.
    this.yaw = ((init.deme * 1.618 + (init.x ?? 0) * 0.31 + (init.z ?? 0) * 0.17) % (Math.PI * 2) + Math.PI * 2) % (Math.PI * 2);
    this.sensors = new Array(20).fill(0);
    this.outputs = new Array(7).fill(0);
  }

  distanceToNearestFoodApple(appleX: number, appleZ: number): number {
    const dx = appleX - this.pos.x;
    const dz = appleZ - this.pos.z;
    const dy = this.pos.y - this.pos.y; // horizontal proximity drives learned progress
    return Math.sqrt(dx * dx + dz * dz + dy * dy);
  }

  evaluateFitness(cfg: SimConfig): FitnessBreakdown {
    return evaluateFitness(this.stats, this.age, cfg, this.alive);
  }

  isLegged(): boolean {
    return this.derived.legPairs > 0;
  }
}
