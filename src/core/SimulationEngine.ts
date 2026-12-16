import { RNG } from './rng';
import {
  DEFAULT_CONFIG,
  SimConfig,
  SimMode,
  sanitizeConfig,
} from './config';
import {
  ACTUATOR_COUNT,
  ACTUATOR_INDEX,
  SENSOR_COUNT,
  SENSOR_INDEX,
  clamp,
} from '../ai/constants';
import {
  ConnectionGene,
  Genome,
  MAX_APPENDAGE_PAIRS,
  Morphology,
  cloneGenome,
  createFounderGenome,
  genomeIdFromSerial,
} from '../ai/genome';

import { InnovationRegistry } from '../ai/innovation';
import { mutateGenome, createAppendageBud } from '../ai/mutation';
import { crossoverGenomes } from '../ai/crossover';
import { NeuralNetwork, NeuralRuntimeState } from '../ai/neural';
import { Organism } from '../organisms/Organism';
import { organismNameFor } from '../organisms/names';
import { paletteColorName } from '../organisms/palette';
import { cloneStats, createEmptyStats, OrganismStats } from '../organisms/OrganismStats';
import {
  GROWTH_ENERGY_PER_UNIT,
  GROWTH_TIME_SECONDS,
  JUVENILE_GROWTH,
  MorphologyDerived,
  deriveMorphologyFromParts,
  phenotypeGrowthFactor,
  scaleMorphology,
} from '../organisms/Morphology';
import { jumpEnergyCost, fallImpactEnergyCost, metabolicRates } from '../organisms/Metabolism';
import { bodyBasis, computeAerodynamics, AeroResult, Vec3 } from '../physics/aerodynamics';
import {
  ActivityMode,
  qualifiesAsGlider,
  qualifiesAsPoweredFlyer,
} from '../physics/flight';
import { evaluateFitness } from '../evolution/FitnessEvaluator';
import { compatibilityDistance, speciesNameFor } from '../evolution/Speciation';
import { terrainHeight, PLAY_RADIUS } from './terrain';
import {
  AppleSlot,
  Collider,
  TIER_COPIES,
  TIER_HEIGHTS,
  TIER_MAX,
  WorldLayout,
  createWorldLayout,
  layoutColliders,
  tierForHeight,
  tierLabel,
} from '../environment/WorldLayout';
import {
  Apple,
  appleRadiusFor,
  defaultAppleEnergy,
  defaultAppleRegen,
} from '../environment/FoodSystem';
import type {
  AltitudeChampion,
  AppleSnapshot,
  ReplayFrame,
  CustomObstacle,
  EventType,
  GenerationRecord,
  HallOfFameMeta,
  LineageRelative,
  LiveSummary,
  OrganismArchiveRecord,
  OrganismSnapshot,
  OrganismSummary,
  PopulationSample,
  SelectedDetails,
  SimEvent,
  Snapshot,
  SpeciesHistoryPoint,
  SpeciesSnapshot,
  TierInfo,
} from './types';

export const FIXED_DT = 1 / 60;
const GRAVITY = 9.80665;
const GENOME_STATE_VERSION = 3;
const ARCHIVE_LIMIT = 4000;
const EVENT_LIMIT = 320;
const SAMPLE_INTERVAL = 2.5;
const SAMPLE_LIMIT = 700;
/** Altitude-champion replay recording: lead-up before the record, tail after it. */
const REPLAY_PRE_SECONDS = 8;
const REPLAY_POST_SECONDS = 3;
const REPLAY_KEEP_SECONDS = 12;
const REPLAY_SAMPLE_EVERY = 5; // ticks at 60 Hz = 12 samples per second

export type EngineCommand =
  | { type: 'select'; organismId?: string | null; appleId?: string | null }
  | { type: 'updateConfig'; patch: Partial<SimConfig> }
  | { type: 'reset'; seed?: number; config?: Partial<SimConfig>; name?: string }
  | { type: 'setTierActive'; tier: number; active: boolean }
  | { type: 'unlockNextTier' }
  | { type: 'addApple'; x: number; z: number; heightAGL: number; energy?: number; regenInterval?: number }
  | { type: 'removeApple'; id: string }
  | {
      type: 'updateApple';
      id: string;
      patch: { heightAGL?: number; energy?: number; regenInterval?: number; x?: number; z?: number };
    }
  | { type: 'addObstacle'; kind: 'rock' | 'tree'; x?: number; z?: number }
  | { type: 'removeObstacle'; id: string }
  | { type: 'clearObstacles' };

interface SpeciesData {
  id: number;
  name: string;
  parentSpeciesId: number | null;
  originGeneration: number;
  extinctionGeneration: number | null;
  colorHue: number;
  representativeGenome: Genome;
  lastEvalGen: number;
  lastPop: number;
  avgFitness: number;
  bestFitness: number;
  bestFitnessAllTime: number;
  avgNeurons: number;
  avgConnections: number;
  avgMass: number;
  avgAppendages: number;
  wingFraction: number;
  legFraction: number;
  avgAltitude: number;
  avgFoodHeight: number;
  history: SpeciesHistoryPoint[];
}

interface HallOfFameEntry {
  id: string;
  name: string;
  generation: number;
  speciesId: number;
  fitness: number;
  bestFoodHeight: number;
  maxAltitude: number;
  bestSustainedFlight: number;
  genome: Genome;
  stats: OrganismStats;
}

interface PendingChild {
  id: string;
  deme: number;
  genome: Genome;
  parentIds: string[];
  origin: 'reproduction' | 'archive-introduction';
  primaryParentSpeciesId: number | null;
  speciesId?: number;
}

interface EngineJSON {
  version: number;
  runId: number;
  seed: number;
  config: SimConfig;
  rngState: number;
  tick: number;
  simTime: number;
  generation: number;
  genStartTime: number;
  timeInGeneration: number;
  registry: ReturnType<InnovationRegistry['toJSON']>;
  organisms: Array<Record<string, unknown>>;
  apples: Apple[];
  tierUnlocked: boolean[];
  frontierTier: number;
  tierSuccessGens: number[];
  customObstacles: CustomObstacle[];
  species: SpeciesData[];
  archive: OrganismArchiveRecord[];
  hallOfFame: HallOfFameEntry[];
  history: GenerationRecord[];
  samples: PopulationSample[];
  events: SimEvent[];
  selectedOrganismId: string | null;
  selectedAppleId: string | null;
  counters: {
    nextOrganismSerial: number;
    nextGenomeSerial: number;
    nextAppleSerial: number;
    nextObstacleSerial: number;
    nextEventId: number;
    nextSpeciesId: number;
    totalBirths: number;
    totalDeaths: number;
    totalSpeciesExtinctions: number;
    reintroductionsTotal: number;
    foodReachesTotal: number;
    bestFoodHeightAllTime: number;
    bestAltitudeAllTime: number;
    bestSustainedFlightAllTime: number;
  };
  milestone: MilestoneFlags;
  lastSampleTime: number;
  lastSummary?: LiveSummary;
  altitudeChampion?: AltitudeChampion | null;
  championPendingOrgId?: string | null;
  championReplayEndsAt?: number;
}

interface MilestoneFlags {
  firstJump: boolean;
  firstControlled: boolean;
  firstGlide: boolean;
  firstPowered: boolean;
  firstFoodByTier: boolean[];
}

function wrapAngle(a: number): number {
  const two = Math.PI * 2;
  return ((a % two) + two) % two;
}

function mean(values: number[]): number {
  if (values.length === 0) return 0;
  let s = 0;
  for (const v of values) s += v;
  return s / values.length;
}

/**
 * The entire artificial-life simulation. It has no rendering dependencies and
 * is fully deterministic for a given seed, configuration and command history.
 */
export class SimulationEngine {
  runId = 0;
  seed = 1;
  config: SimConfig = { ...DEFAULT_CONFIG, mode: 'natural' as SimMode };
  rng = new RNG(1);
  registry = new InnovationRegistry();

  tick = 0;
  simTime = 0;
  generation = 1;
  genStartTime = 0;
  timeInGeneration = 0;

  organisms: Organism[] = [];
  apples: Apple[] = [];
  customObstacles: CustomObstacle[] = [];

  species = new Map<number, SpeciesData>();
  archive = new Map<string, OrganismArchiveRecord>();
  hallOfFame: HallOfFameEntry[] = [];
  history: GenerationRecord[] = [];
  samples: PopulationSample[] = [];
  events: SimEvent[] = [];

  selectedOrganismId: string | null = null;
  selectedAppleId: string | null = null;
  /** Preserved all-time altitude record holder, frozen at the moment of the record. */
  altitudeChampion: AltitudeChampion | null = null;
  /** Organism whose post-record tail is still being recorded into the champion replay. */
  private championPendingOrgId: string | null = null;
  private championReplayEndsAt = 0;

  layout!: WorldLayout;
  private baseColliders: Collider[] = [];
  private colliderGrid = new Map<string, Collider[]>();
  private tierUnlocked: boolean[] = new Array(TIER_MAX + 1).fill(false);
  private tierSuccessGens: number[] = new Array(TIER_MAX + 1).fill(0);
  frontierTier = 0;
  targetTier = TIER_MAX;

  private nextOrganismSerial = 1;
  private nextGenomeSerial = 1;
  private nextAppleSerial = 1;
  private nextObstacleSerial = 1;
  private nextEventId = 1;
  private nextSpeciesId = 1;
  private usedNames = new Set<string>();

  private totalBirths = 0;
  private totalDeaths = 0;
  private totalSpeciesExtinctions = 0;
  private reintroductionsTotal = 0;
  private foodReachesTotal = 0;
  private bestFoodHeightAllTime = 0;
  private bestAltitudeAllTime = 0;
  private bestSustainedFlightAllTime = 0;
  private lastSampleTime = 0;
  private lastSummary: LiveSummary | null = null;
  private milestone: MilestoneFlags = {
    firstJump: false,
    firstControlled: false,
    firstGlide: false,
    firstPowered: false,
    firstFoodByTier: new Array(TIER_MAX + 1).fill(false),
  };

  constructor() {
    // Call reset(seed, config) before simulating.
  }

  // ---------------------------------------------------------------------------
  // Initialisation & reset
  // ---------------------------------------------------------------------------

  reset(seed: number, configPatch?: Partial<SimConfig>): void {
    this.runId++;
    this.seed = (seed >>> 0) || 1;
    const base = configPatch ? sanitizeConfig({ ...this.config, ...configPatch }) : sanitizeConfig(this.config);
    this.config = base;
    this.rng = new RNG((this.seed ^ 0x9e3779b9) >>> 0);
    this.registry = new InnovationRegistry();

    this.tick = 0;
    this.simTime = 0;
    this.generation = 1;
    this.genStartTime = 0;
    this.timeInGeneration = 0;
    this.lastSampleTime = 0;

    this.organisms = [];
    this.apples = [];
    this.customObstacles = [];
    this.species.clear();
    this.archive.clear();
    this.hallOfFame = [];
    this.history = [];
    this.samples = [];
    this.events = [];
    this.selectedOrganismId = null;
    this.selectedAppleId = null;
    this.altitudeChampion = null;
    this.championPendingOrgId = null;
    this.championReplayEndsAt = 0;

    this.nextOrganismSerial = 1;
    this.nextGenomeSerial = 1;
    this.nextAppleSerial = 1;
    this.nextObstacleSerial = 1;
    this.nextEventId = 1;
    this.nextSpeciesId = 1;
    this.usedNames.clear();
    this.totalBirths = 0;
    this.totalDeaths = 0;
    this.totalSpeciesExtinctions = 0;
    this.reintroductionsTotal = 0;
    this.foodReachesTotal = 0;
    this.bestFoodHeightAllTime = 0;
    this.bestAltitudeAllTime = 0;
    this.bestSustainedFlightAllTime = 0;
    this.lastSummary = null;
    this.milestone = {
      firstJump: false,
      firstControlled: false,
      firstGlide: false,
      firstPowered: false,
      firstFoodByTier: new Array(TIER_MAX + 1).fill(false),
    };

    this.layout = createWorldLayout(this.seed);
    this.baseColliders = layoutColliders(this.layout);
    this.rebuildColliderGrid();

    const cfg = this.config;
    this.targetTier = cfg.mode === 'flight' ? tierForHeight(cfg.flightTargetHeight) : TIER_MAX;
    this.tierUnlocked = new Array(TIER_MAX + 1).fill(false);
    this.tierSuccessGens = new Array(TIER_MAX + 1).fill(0);
    const initialFrontier = clamp(cfg.initialFrontierTier, 0, this.targetTier);
    this.frontierTier = cfg.adaptiveChallenge ? initialFrontier : this.targetTier;
    const initialThrough = cfg.adaptiveChallenge ? initialFrontier : this.targetTier;
    for (let t = 0; t <= initialThrough; t++) {
      this.tierUnlocked[t] = true;
      this.addTemplateApples(t);
    }

    this.createFounders();
    this.samples.push({ t: 0, gen: 1, alive: this.aliveCount() });
    this.logEvent(
      'system',
      `Experiment seeded with ${cfg.populationSize} spherical founders in ${cfg.populationCount} demes · one neuron each`,
      2,
    );
    if (this.config.adaptiveChallenge) {
      this.logEvent('challenge', `Adaptive challenge armed · frontier food tier ${tierLabel(this.frontierTier)}`, 1);
    }
    this.lastSummary = this.buildSummary();
  }

  private createFounders(): void {
    const cfg = this.config;
    const demes = cfg.populationCount;
    const sizes = this.demeSizes();
    const golden = 2.39996323;
    for (let d = 0; d < demes; d++) {
      const centerAngle = (d / demes) * Math.PI * 2 + 0.35;
      const ring = 2.3 + (d % 4) * 1.5;
      const cx = Math.cos(centerAngle) * ring;
      const cz = Math.sin(centerAngle) * ring;
      if (sizes[d] <= 0) continue;

      // Each deme (initial evolutionary population) is founded by its own clonal
      // lineage: a single ancestral genome diversified by small constitutive
      // variations. All founders still have exactly one neuron and no limbs.
      const base = createFounderGenome(this.registry, this.rng, `base-${d}`);
      const sp = this.createSpecies(base, null, 1);
      sp.legFraction = 0;

      for (let k = 0; k < sizes[d]; k++) {
        const genomeSerial = this.nextGenomeSerial++;
        const genome = createFounderGenome(this.registry, this.rng, genomeIdFromSerial(genomeSerial));
        const serial = this.nextOrganismSerial++;
        const id = `O-${String(serial).padStart(5, '0')}`;
        // Name + colour family, e.g. "Yadear Blue".
        const name = `${this.allocateOrganismName(sp.id, serial)} ${paletteColorName(genome.morph.hue)}`;
        const r = 0.52 * Math.sqrt(k + 0.3);
        const a = k * golden + d * 0.77;
        let x = cx + Math.cos(a) * r;
        let z = cz + Math.sin(a) * r;
        if (Math.hypot(x, z) > PLAY_RADIUS - 4) {
          x *= 0.6;
          z *= 0.6;
        }
        // Try to start on clear ground, away from colliders.
        for (let attempt = 0; attempt < 6; attempt++) {
          const hit = this.nearestColliderTo(x, z);
          if (!hit || Math.hypot(hit.x - x, hit.z - z) > hit.radius + 0.5) break;
          x += Math.cos(a + attempt * 1.3) * (hit.radius + 0.8);
          z += Math.sin(a + attempt * 1.3) * (hit.radius + 0.8);
        }
        // Founders are juveniles (~0.55× of their adult genetic plan) and every
        // individual has its own random neural weights and body proportions.
        const founderScale = phenotypeGrowthFactor(JUVENILE_GROWTH, cfg.initialEnergyFraction);
        const y = terrainHeight(x, z, this.seed) + (genome.morph.height * founderScale) / 2 + 0.015;
        const org = new Organism({
          id,
          name,
          deme: d,
          generationBorn: 1,
          genome,
          speciesId: sp.id,
          parentIds: [],
          origin: 'reproduction',
          cfg,
          x,
          y,
          z,
        });
        org.yaw = wrapAngle(centerAngle + Math.PI + rngRangeSigned(this.rng, 0.9) + k * 0.61);
        this.organisms.push(org);
        this.totalBirths++;
      }
    }
  }

  /** Unique, deterministic individual name for a newly created organism. */
  private allocateOrganismName(speciesId: number, serial: number): string {
    for (let salt = 0; salt < 96; salt++) {
      const candidate = organismNameFor(serial, this.seed, speciesId, salt);
      if (!this.usedNames.has(candidate)) {
        this.usedNames.add(candidate);
        return candidate;
      }
    }
    const fallback = `${organismNameFor(serial, this.seed, speciesId, 7)}-${serial}`;
    this.usedNames.add(fallback);
    return fallback;
  }

  /** Small founder-specific variation around the deme's ancestral genome (no structural mutations). */
  private diversifyFounderGenome(g: Genome): void {
    for (const c of g.connections) {
      c.weight = clamp(c.weight + this.rng.gaussian(0, 0.28), -8, 8);
    }
    for (const n of g.neurons) {
      n.bias = clamp(n.bias + this.rng.gaussian(0, 0.12), -6, 6);
    }
    for (let i = 0; i < g.outputBias.length; i++) {
      g.outputBias[i] = clamp(g.outputBias[i] + this.rng.gaussian(0, 0.09), -4, 4);
    }
    g.morph.length = clamp(g.morph.length + this.rng.gaussian(0, 0.009), 0.12, 0.95);
    g.morph.width = clamp(g.morph.width + this.rng.gaussian(0, 0.008), 0.08, 0.62);
    g.morph.height = clamp(g.morph.height + this.rng.gaussian(0, 0.007), 0.06, 0.55);
    g.morph.density = clamp(g.morph.density + this.rng.gaussian(0, 4), 45, 300);
    g.morph.hue = ((g.morph.hue + this.rng.gaussian(0, 0.012)) % 1 + 1) % 1;
  }

  // ---------------------------------------------------------------------------
  // Food & challenge
  // ---------------------------------------------------------------------------

  private makeApple(id: string, x: number, z: number, heightAGL: number, energy: number, regenInterval: number, consumedCount = 0): Apple {
    const h = clamp(heightAGL, 0.1, 160);
    const cx = clamp(x, -30, 30);
    const cz = clamp(z, -30, 30);
    return {
      id,
      tier: tierForHeight(h),
      x: cx,
      z: cz,
      heightAGL: h,
      y: terrainHeight(cx, cz, this.seed) + h,
      radius: appleRadiusFor(h),
      energy: Math.max(5, Math.min(250, energy)),
      regenInterval: Math.max(1, Math.min(120, regenInterval)),
      available: true,
      regenTimer: 0,
      consumedCount,
      custom: !id.startsWith('A-T'),
    };
  }

  private addTemplateApples(tier: number): void {
    const slots: AppleSlot[] = this.layout.appleSlots.filter((s) => s.tier === tier);
    for (const slot of slots) {
      const id = `A-T${tier}-${slot.copy}`;
      if (this.apples.some((a) => a.id === id)) continue;
      this.apples.push(
        this.makeApple(
          id,
          slot.x,
          slot.z,
          TIER_HEIGHTS[tier],
          defaultAppleEnergy(tier),
          defaultAppleRegen(tier),
        ),
      );
    }
    // Restore template apples if none of this tier exist for another reason.
    if (slots.length > 0 && !this.apples.some((a) => a.tier === tier)) {
      // Slots might have been removed due to a collision when edited; do nothing here.
    }
  }

  private initialTemplateApple(tier: number, copy: number): Apple | null {
    const slot = this.layout.appleSlots.find((s) => s.tier === tier && s.copy === copy);
    if (!slot) return null;
    return this.makeApple(
      `A-T${tier}-${copy}`,
      slot.x,
      slot.z,
      TIER_HEIGHTS[tier],
      defaultAppleEnergy(tier),
      defaultAppleRegen(tier),
    );
  }

  private fruitsOfTier(tier: number): Apple[] {
    return this.apples.filter((a) => a.tier === tier);
  }

  setTierActive(tier: number, active: boolean): void {
    if (tier < 0 || tier > TIER_MAX) return;
    if (tier > this.targetTier) return;
    if (active) {
      if (this.config.adaptiveChallenge && tier > this.frontierTier) return;
      this.tierUnlocked[tier] = true;
      if (!this.config.adaptiveChallenge) this.frontierTier = Math.max(this.frontierTier, tier);
      const had = this.apples.some((a) => a.tier === tier);
      this.addTemplateApples(tier);
      if (!had) {
        this.logEvent('experiment', `Food tier ${tierLabel(tier)} activated by the experimenter`, 1);
      }
    } else {
      this.apples = this.apples.filter((a) => a.tier !== tier);
      this.logEvent('experiment', `Food tier ${tierLabel(tier)} deactivated by the experimenter`, 1);
    }
  }

  private unlockNextTier(announce = true): boolean {
    if (this.frontierTier >= this.targetTier) return false;
    this.frontierTier++;
    this.tierUnlocked[this.frontierTier] = true;
    this.tierSuccessGens[this.frontierTier] = 0;
    this.addTemplateApples(this.frontierTier);
    if (announce) {
      this.logEvent(
        'challenge',
        `Experimenter unlocked food tier ${tierLabel(this.frontierTier)}`,
        2,
      );
    }
    return true;
  }

  private addCustomApple(x: number, z: number, heightAGL: number, energy?: number, regenInterval?: number): Apple {
    const h = clamp(heightAGL, 0.1, 160);
    const tier = tierForHeight(h);
    const id = `A-C${this.nextAppleSerial++}`;
    const apple = this.makeApple(
      id,
      clamp(x, -PLAY_RADIUS + 1, PLAY_RADIUS - 1),
      clamp(z, -PLAY_RADIUS + 1, PLAY_RADIUS - 1),
      h,
      energy ?? defaultAppleEnergy(tier),
      regenInterval ?? defaultAppleRegen(tier),
    );
    apple.custom = true;
    this.apples.push(apple);
    // A manually placed apple above the current frontier unlocks that tier for bookkeeping.
    if (tier > this.frontierTier && tier <= this.targetTier) {
      this.frontierTier = tier;
      for (let t = 0; t <= tier; t++) {
        if (tier > this.frontierTier - 1) this.tierUnlocked[t] = true;
      }
    }
    this.tierUnlocked[tier] = true;
    this.logEvent('food', `Apple placed at ${h.toFixed(2)} m (${tierLabel(tier)} band) by the experimenter`, 1);
    return apple;
  }

  private removeApple(id: string): void {
    const a = this.apples.find((x) => x.id === id);
    if (!a) return;
    this.apples = this.apples.filter((x) => x.id !== id);
    if (this.selectedAppleId === id) this.selectedAppleId = null;
    this.logEvent('food', `Apple removed at ${a.heightAGL.toFixed(2)} m by the experimenter`, 1);
  }

  private updateApple(id: string, patch: { heightAGL?: number; energy?: number; regenInterval?: number; x?: number; z?: number }): void {
    const a = this.apples.find((x) => x.id === id);
    if (!a) return;
    if (typeof patch.x === 'number' && Number.isFinite(patch.x)) a.x = clamp(patch.x, -PLAY_RADIUS + 1, PLAY_RADIUS - 1);
    if (typeof patch.z === 'number' && Number.isFinite(patch.z)) a.z = clamp(patch.z, -PLAY_RADIUS + 1, PLAY_RADIUS - 1);
    if (typeof patch.heightAGL === 'number' && Number.isFinite(patch.heightAGL)) {
      a.heightAGL = clamp(patch.heightAGL, 0.1, 160);
      a.radius = appleRadiusFor(a.heightAGL);
      const newTier = tierForHeight(a.heightAGL);
      if (newTier !== a.tier) {
        a.tier = newTier;
        this.tierUnlocked[newTier] = true;
        if (newTier > this.frontierTier) this.frontierTier = newTier;
      }
    }
    if (typeof patch.energy === 'number' && Number.isFinite(patch.energy)) a.energy = clamp(patch.energy, 5, 250);
    if (typeof patch.regenInterval === 'number' && Number.isFinite(patch.regenInterval)) {
      a.regenInterval = clamp(patch.regenInterval, 1, 120);
    }
    a.y = terrainHeight(a.x, a.z, this.seed) + a.heightAGL;
  }

  // ---------------------------------------------------------------------------
  // Obstacles
  // ---------------------------------------------------------------------------

  private rebuildColliderGrid(): void {
    this.colliderGrid = new Map<string, Collider[]>();
    const add = (c: Collider) => {
      const cx = Math.floor(c.x / 6);
      const cz = Math.floor(c.z / 6);
      const key = `${cx},${cz}`;
      let arr = this.colliderGrid.get(key);
      if (!arr) {
        arr = [];
        this.colliderGrid.set(key, arr);
      }
      arr.push(c);
    };
    for (const c of this.baseColliders) add(c);
    for (const o of this.customObstacles) {
      add({ x: o.x, z: o.z, y: o.y, radius: o.radius, height: o.height });
    }
  }

  private nearbyColliders(x: number, z: number): Collider[] {
    const cx = Math.floor(x / 6);
    const cz = Math.floor(z / 6);
    const out: Collider[] = [];
    for (let ix = cx - 1; ix <= cx + 1; ix++) {
      for (let iz = cz - 1; iz <= cz + 1; iz++) {
        const arr = this.colliderGrid.get(`${ix},${iz}`);
        if (arr) {
          for (const c of arr) out.push(c);
        }
      }
    }
    return out;
  }

  private nearestColliderTo(x: number, z: number): Collider | null {
    const cands = this.nearbyColliders(x, z);
    let best: Collider | null = null;
    let bestD = Infinity;
    for (const c of cands) {
      const d = Math.hypot(c.x - x, c.z - z) - c.radius;
      if (d < bestD) {
        bestD = d;
        best = c;
      }
    }
    return best;
  }

  private addObstacle(kind: 'rock' | 'tree', x?: number, z?: number): void {
    const placeRng = new RNG((this.seed ^ 0x0b57ac1e ^ Math.imul(this.nextObstacleSerial + 1, 2654435761)) >>> 0);
    let px = x;
    let pz = z;
    if (px === undefined || pz === undefined) {
      let found = false;
      for (let attempt = 0; attempt < 60; attempt++) {
        const angle = placeRng.range(0, Math.PI * 2);
        const radius = placeRng.range(5.5, 28);
        const tx = Math.cos(angle) * radius;
        const tz = Math.sin(angle) * radius;
        let ok = true;
        for (const c of this.nearbyColliders(tx, tz)) {
          if (Math.hypot(c.x - tx, c.z - tz) < c.radius + 2.2) {
            ok = false;
            break;
          }
        }
        if (ok) {
          for (const a of this.apples) {
            if (Math.hypot(a.x - tx, a.z - tz) < 2.0) {
              ok = false;
              break;
            }
          }
        }
        if (ok) {
          px = tx;
          pz = tz;
          found = true;
          break;
        }
      }
      if (!found) return;
    }
    if (px === undefined || pz === undefined) return;
    px = clamp(px, -PLAY_RADIUS + 2, PLAY_RADIUS - 2);
    pz = clamp(pz, -PLAY_RADIUS + 2, PLAY_RADIUS - 2);
    if (px === undefined || pz === undefined) return;
    const ox: number = px;
    const oz: number = pz;
    const scale = kind === 'rock' ? placeRng.range(0.72, 1.12) : placeRng.range(1.05, 1.38);
    const obstacle: CustomObstacle = {
      id: `X-${this.nextObstacleSerial++}`,
      kind,
      x: ox,
      z: oz,
      y: terrainHeight(ox, oz, this.seed),
      radius: kind === 'rock' ? scale * 0.8 : scale * 0.42,
      height: kind === 'rock' ? scale * 1.1 : scale * 2.35,
      scale,
      rot: placeRng.range(0, Math.PI * 2),
      tone: placeRng.range(0.4, 0.62),
    };
    // Do not drop an obstacle directly on top of a living organism.
    for (const o of this.organisms) {
      if (o.alive && Math.hypot(o.pos.x - ox, o.pos.z - oz) < obstacle.radius + 0.7) {
        const dx = o.pos.x - ox || 0.01;
        const dz = o.pos.z - oz || 0.01;
        const len = Math.hypot(dx, dz);
        o.pos.x = ox + (dx / len) * (obstacle.radius + 0.9);
        o.pos.z = oz + (dz / len) * (obstacle.radius + 0.9);
      }
    }
    this.customObstacles.push(obstacle);
    this.rebuildColliderGrid();
    this.logEvent(
      'experiment',
      kind === 'rock'
        ? `Boulder introduced at ${ox.toFixed(1)}, ${oz.toFixed(1)} m`
        : `Tree introduced at ${ox.toFixed(1)}, ${oz.toFixed(1)} m`,
      1,
    );
  }

  // ---------------------------------------------------------------------------
  // Species
  // ---------------------------------------------------------------------------

  private speciesNameExists(name: string): boolean {
    for (const sp of this.species.values()) {
      if (sp.name === name) return true;
    }
    return false;
  }

  private createSpecies(genome: Genome, parentSpeciesId: number | null, generation: number): SpeciesData {
    const id = this.nextSpeciesId++;
    let name = speciesNameFor(id, this.seed);
    let tries = 1;
    while (this.speciesNameExists(name)) {
      name = speciesNameFor(id + tries, this.seed);
      tries++;
      if (tries > 64) {
        name = `${speciesNameFor(id, this.seed)} ${id}`;
        break;
      }
    }
    const sp: SpeciesData = {
      id,
      name,
      parentSpeciesId,
      originGeneration: generation,
      extinctionGeneration: null,
      colorHue: genome.morph.hue,
      representativeGenome: cloneGenome(genome),
      lastEvalGen: 0,
      lastPop: 0,
      avgFitness: 0,
      bestFitness: 0,
      bestFitnessAllTime: 0,
      avgNeurons: 0,
      avgConnections: 0,
      avgMass: 0,
      avgAppendages: 0,
      wingFraction: 0,
      legFraction: 0,
      avgAltitude: 0,
      avgFoodHeight: 0,
      history: [],
    };
    this.species.set(id, sp);
    return sp;
  }

  private classifyGenome(
    genome: Genome,
    parentSpeciesId: number | null,
    generation: number,
  ): { id: number; created: boolean } {
    const ids = Array.from(this.species.keys()).sort((a, b) => a - b);
    let best: SpeciesData | null = null;
    let bestDist = Infinity;
    for (const id of ids) {
      const sp = this.species.get(id)!;
      if (sp.extinctionGeneration !== null) continue;
      const d = compatibilityDistance(genome, sp.representativeGenome, this.config);
      if (d < bestDist) {
        bestDist = d;
        best = sp;
      }
    }
    if (best && bestDist <= this.config.compatibilityThreshold) {
      return { id: best.id, created: false };
    }
    const parentId =
      parentSpeciesId !== null && this.species.has(parentSpeciesId) ? parentSpeciesId : null;
    const sp = this.createSpecies(genome, parentId, generation);
    return { id: sp.id, created: true };
  }

  private speciesLabel(id: number): string {
    const sp = this.species.get(id);
    return sp ? `SP-${String(id).padStart(2, '0')} ${sp.name}` : `SP-${String(id).padStart(2, '0')}`;
  }

  private logEvent(type: EventType, message: string, importance = 1, gen = this.generation, t = this.simTime): void {
    this.events.push({ id: this.nextEventId++, t, gen, type, message, importance });
    if (this.events.length > EVENT_LIMIT) this.events.splice(0, this.events.length - EVENT_LIMIT);
  }

  // ---------------------------------------------------------------------------
  // Simulation step
  // ---------------------------------------------------------------------------

  runSteps(steps: number): void {
    const n = Math.max(0, Math.min(5000, Math.floor(steps)));
    for (let i = 0; i < n; i++) this.step();
  }

  step(): void {
    const dt = FIXED_DT;
    this.tick++;
    this.simTime += dt;
    this.timeInGeneration += dt;

    // Apples regrow over time.
    for (const a of this.apples) {
      if (!a.available) {
        a.regenTimer -= dt;
        if (a.regenTimer <= 0) {
          a.regenTimer = 0;
          a.available = true;
        }
      }
    }

    const orgs = this.organisms;
    for (let i = 0; i < orgs.length; i++) {
      const org = orgs[i];
      if (org.alive) this.updateOrganism(org, dt);
    }
    // Continue collecting the post-record tail for the altitude champion replay only.
    if (this.altitudeChampion && this.championPendingOrgId) this.collectChampionReplay();

    if (this.simTime - this.lastSampleTime >= SAMPLE_INTERVAL) {
      this.lastSampleTime = this.simTime;
      this.samples.push({ t: Number(this.simTime.toFixed(2)), gen: this.generation, alive: this.aliveCount() });
      if (this.samples.length > SAMPLE_LIMIT) this.samples.splice(0, this.samples.length - SAMPLE_LIMIT);
    }

    if (this.timeInGeneration >= this.config.generationDuration || this.aliveCount() === 0) {
      this.endGeneration();
    }
  }

  private aliveCount(): number {
    let n = 0;
    for (const o of this.organisms) if (o.alive) n++;
    return n;
  }

  private kill(org: Organism, cause: 'starvation' | 'age' | 'impact'): void {
    if (!org.alive) return;
    org.alive = false;
    org.energy = Math.max(0, org.energy);
    org.deathCause = cause;
    org.deathTime = this.timeInGeneration;
    org.stats.deathTime = this.timeInGeneration;
    org.generationOfDeath = this.generation;
    this.totalDeaths++;
  }

  /**
   * Preserve the current all-time altitude record holder: genome, effective
   * phenotype weights (including lifetime learning), inherited weights and stats
   * are frozen at the moment the record is set, so they can be exported and
   * reused later even after this organism dies.
   */
  private captureAltitudeChampion(org: Organism, altitudeAGL: number): void {
    const cfg = this.config;
    const capturedAt = this.simTime;
    // Make sure the record tick itself is represented, then prepare its lead-up.
    this.pushReplaySample(org);
    this.championPendingOrgId = org.id;
    this.championReplayEndsAt = capturedAt + REPLAY_POST_SECONDS;
    this.altitudeChampion = {
      organismId: org.id,
      name: org.name,
      generationBorn: org.generationBorn,
      generation: this.generation,
      speciesId: org.speciesId,
      speciesName: this.species.get(org.speciesId)?.name ?? 'unknown species',
      capturedAtSimTime: capturedAt,
      ageAtCapture: org.age,
      activityAtCapture: org.activity,
      maxAltitudeAGL: altitudeAGL,
      bestFoodHeight: org.stats.bestFoodHeight,
      foodConsumed: org.stats.foodConsumed,
      fitness: org.evaluateFitness(cfg).total,
      growthAtCapture: org.bodyScale,
      genome: cloneGenome(org.genome),
      effectiveWeights: Array.from(org.net.weights),
      inheritedWeights: Array.from(org.net.inheritedWeights),
      stats: cloneStats(org.stats),
      replay: this.replayWindow(org, capturedAt),
    };
  }

  /** Append/replace the current tick's visual sample for one organism and prune old frames. */
  private pushReplaySample(org: Organism): void {
    const d = org.derived;
    const ground = terrainHeight(org.pos.x, org.pos.z, this.seed);
    const support = this.supportExtent(d, org.yaw, org.pitch);
    const sample = {
      tAbs: this.simTime,
      t: 0,
      x: org.pos.x,
      y: org.pos.y,
      z: org.pos.z,
      yaw: org.yaw,
      pitch: org.pitch,
      roll: org.roll,
      growth: org.bodyScale,
      energy: org.energy,
      altitudeAGL: Math.max(0, org.pos.y - support - ground),
      flapDrive: org.flapDrive,
      flapPhase: org.flapPhase,
      sweep: org.sweep,
      wingAngleCmd: org.wingAngleCmd,
      activity: org.activity,
      onGround: org.grounded,
    };
    const buf = org.replayBuffer;
    const last = buf[buf.length - 1];
    if (last && Math.abs(last.tAbs - this.simTime) < 1e-9) buf[buf.length - 1] = sample;
    else buf.push(sample);
    const cutoff = this.simTime - REPLAY_KEEP_SECONDS;
    while (buf.length > 0 && buf[0].tAbs < cutoff) buf.shift();
  }

  /** Build the champion's relative-time trajectory window around its record instant. */
  private replayWindow(org: Organism, centerTime: number): ReplayFrame[] {
    const from = centerTime - REPLAY_PRE_SECONDS;
    const to = centerTime + REPLAY_POST_SECONDS;
    const out: ReplayFrame[] = [];
    for (const f of org.replayBuffer) {
      if (f.tAbs < from - 1e-9 || f.tAbs > to + 1e-9) continue;
      out.push({
        t: Number((f.tAbs - centerTime).toFixed(4)),
        x: f.x,
        y: f.y,
        z: f.z,
        yaw: f.yaw,
        pitch: f.pitch,
        roll: f.roll,
        growth: f.growth,
        energy: f.energy,
        altitudeAGL: f.altitudeAGL,
        flapDrive: f.flapDrive,
        flapPhase: f.flapPhase,
        sweep: f.sweep,
        wingAngleCmd: f.wingAngleCmd,
        activity: f.activity,
        onGround: f.onGround,
      });
    }
    out.sort((a, b) => a.t - b.t);
    return out;
  }

  private collectChampionReplay(): void {
    const champ = this.altitudeChampion;
    const orgId = this.championPendingOrgId;
    if (!champ || !orgId) return;
    const org = this.organisms.find((o) => o.id === orgId);
    if (!org || !org.alive) {
      this.championPendingOrgId = null;
      return;
    }
    if (this.simTime > this.championReplayEndsAt + 0.06) {
      this.championPendingOrgId = null;
      return;
    }
    champ.replay = this.replayWindow(org, champ.capturedAtSimTime);
  }

  private supportExtent(d: MorphologyDerived, yaw: number, pitch: number): number {
    const b = bodyBasis(yaw, pitch);
    const a = (d.length * 0.5) * b.forward.y;
    const c = (d.height * 0.5) * b.up.y;
    const e = (d.width * 0.5) * b.right.y;
    return Math.sqrt(a * a + c * c + e * e);
  }

  private findNearestApple(pos: Vec3): { apple: Apple; dx: number; dz: number; dy: number; horizDist: number; dist: number } | null {
    let best: { apple: Apple; dx: number; dz: number; dy: number; horizDist: number; dist: number } | null = null;
    let bestD = Infinity;
    for (const a of this.apples) {
      if (!a.available) continue;
      const dx = a.x - pos.x;
      const dz = a.z - pos.z;
      const dy = a.y - pos.y;
      const d = dx * dx + dy * dy + dz * dz;
      if (d < bestD) {
        bestD = d;
        best = { apple: a, dx, dz, dy, horizDist: Math.hypot(dx, dz), dist: Math.sqrt(d) };
      }
    }
    return best;
  }

  private nearestObstacle(org: Organism): { dx: number; dz: number; surfaceDist: number } | null {
    const cands = this.nearbyColliders(org.pos.x, org.pos.z);
    let best: { dx: number; dz: number; surfaceDist: number } | null = null;
    let bestD = Infinity;
    for (const c of cands) {
      const dx = c.x - org.pos.x;
      const dz = c.z - org.pos.z;
      const horiz = Math.hypot(dx, dz);
      const radial = Math.max(0, horiz - c.radius);
      let vertical = 0;
      if (org.pos.y < c.y) vertical = c.y - org.pos.y;
      else if (org.pos.y > c.y + c.height) vertical = org.pos.y - (c.y + c.height);
      const d = Math.hypot(radial, vertical);
      if (d < bestD) {
        bestD = d;
        best = { dx, dz, surfaceDist: d };
      }
    }
    return best;
  }

  private buildSensors(org: Organism, d: MorphologyDerived, yaw: number, altAGL: number, nearest: ReturnType<SimulationEngine['findNearestApple']>, obs: ReturnType<SimulationEngine['nearestObstacle']>, cfg: SimConfig, out: number[]): number[] {
    const s = out;
    if (s.length < SENSOR_COUNT) s.length = SENSOR_COUNT;
    s.fill(0);
    const groundY = terrainHeight(org.pos.x, org.pos.z, this.seed);
    const support = this.supportExtent(d, org.yaw, org.pitch);
    const alt = Math.max(0, org.pos.y - support - groundY);
    const sinY = Math.sin(yaw);
    const cosY = Math.cos(yaw);
    const energyN = clamp(org.energy / Math.max(1, org.maxEnergy), 0, 1.1);

    s[SENSOR_INDEX.energy] = energyN;
    s[SENSOR_INDEX.hunger] = 1 - clamp(energyN, 0, 1);
    s[SENSOR_INDEX.groundContact] = org.grounded ? 1 : 0;
    s[SENSOR_INDEX.altitude] = clamp(Math.log10(1 + Math.max(0, alt)) / 2, 0, 1.25);
    s[SENSOR_INDEX.verticalVelocity] = clamp(org.vel.y / 8, -1.5, 1.5);
    const vx = org.vel.x;
    const vy = org.vel.y;
    const vz = org.vel.z;
    const basis = bodyBasis(yaw, org.pitch);
    s[SENSOR_INDEX.speedForward] = clamp((vx * basis.forward.x + vy * basis.forward.y + vz * basis.forward.z) / 10, -2, 2);
    s[SENSOR_INDEX.speedLateral] = clamp((vx * basis.right.x + vz * basis.right.z) / 10, -2, 2);
    s[SENSOR_INDEX.horizontalSpeed] = clamp(Math.hypot(vx, vz) / 10, 0, 2.2);
    s[SENSOR_INDEX.airspeed] = clamp(Math.hypot(vx - cfg.windX, vy, vz - cfg.windZ) / 12, 0, 2);
    s[SENSOR_INDEX.bodyPitch] = clamp(org.pitch / (Math.PI / 2), -1.2, 1.2);
    s[SENSOR_INDEX.bodyRoll] = clamp(org.roll / (Math.PI / 2), -1.2, 1.2);
    s[SENSOR_INDEX.windForward] = clamp((cfg.windX * sinY + cfg.windZ * cosY) / 10, -1.5, 1.5);
    s[SENSOR_INDEX.windSide] = clamp((cfg.windX * cosY - cfg.windZ * sinY) / 10, -1.5, 1.5);
    s[SENSOR_INDEX.progress] = clamp(org.progressEMA, -1, 1);

    if (nearest) {
      const { dx, dz, dy, horizDist } = nearest;
      const hd = Math.max(horizDist, 1e-5);
      const forwardComp = dx * sinY + dz * cosY;
      const rightComp = dx * cosY - dz * sinY;
      s[SENSOR_INDEX.foodProx] = clamp(1 - nearest.dist / 26, 0, 1);
      s[SENSOR_INDEX.foodBearingSin] = rightComp / hd;
      s[SENSOR_INDEX.foodBearingCos] = forwardComp / hd;
      s[SENSOR_INDEX.foodElev] = clamp(Math.atan2(dy, Math.max(horizDist, 0.6)) / (Math.PI / 2), -1, 1);
    }
    if (obs) {
      const hd = Math.max(Math.hypot(obs.dx, obs.dz), 1e-5);
      const rightComp = obs.dx * cosY - obs.dz * sinY;
      s[SENSOR_INDEX.obstacleProx] = clamp(1 - obs.surfaceDist / 5, 0, 1);
      s[SENSOR_INDEX.obstacleBearingSin] = clamp(rightComp / hd, -1, 1);
    }
    void altAGL;
    return s;
  }

  private updateOrganism(org: Organism, dt: number): void {
    const cfg = this.config;
    org.age += dt;
    if (org.age >= cfg.maxLifespan) {
      this.kill(org, 'age');
      return;
    }

    // Lifetime growth: juveniles grow toward their adult genetic body plan while
    // they have energy; recently eaten energy also adds turgor (visible plumpness).
    let growthCostRate = 0;
    if (org.growth < 1) {
      const condition = org.energy > org.maxEnergy * 0.12 ? 1 : 0.2;
      const dG = ((1 - JUVENILE_GROWTH) / GROWTH_TIME_SECONDS) * dt * condition;
      const nextGrowth = Math.min(1, org.growth + dG);
      const actualDG = nextGrowth - org.growth;
      org.growth = nextGrowth;
      growthCostRate = actualDG > 0 ? (actualDG / dt) * GROWTH_ENERGY_PER_UNIT : 0;
    }
    const nextScale = phenotypeGrowthFactor(org.growth, org.energy / Math.max(1, org.maxEnergy));
    if (Math.abs(nextScale - org.bodyScale) > 0.0008) {
      org.bodyScale = nextScale;
      org.phenotypeMorph = scaleMorphology(org.genome.morph, nextScale);
      org.derived = deriveMorphologyFromParts(org.phenotypeMorph);
    }
    const d = org.derived;
    org.jumpCooldown = Math.max(0, org.jumpCooldown - dt);
    org.collisionCooldown = Math.max(0, org.collisionCooldown - dt);

    const groundY0 = terrainHeight(org.pos.x, org.pos.z, this.seed);
    const support0 = this.supportExtent(d, org.yaw, org.pitch);
    const altBefore = Math.max(0, org.pos.y - support0 - groundY0);
    const basis0 = bodyBasis(org.yaw, org.pitch);
    const wind: Vec3 = { x: cfg.windX, y: 0, z: cfg.windZ };

    const nearestBefore = this.findNearestApple(org.pos);
    const obsBefore = this.nearestObstacle(org);
    const sensors = this.buildSensors(org, d, org.yaw, altBefore, nearestBefore, obsBefore, cfg, org.sensors);
    org.outputs = org.net.step(sensors);

    const FI = ACTUATOR_INDEX.flap;
    const SI = ACTUATOR_INDEX.sweep;
    const WI = ACTUATOR_INDEX.wingAngle;
    const FWD = ACTUATOR_INDEX.forward;
    const TURN = ACTUATOR_INDEX.turn;
    const JUMP = ACTUATOR_INDEX.jump;
    const POSTURE = ACTUATOR_INDEX.posture;

    org.flapDrive = clamp(org.outputs[FI], 0, 1);
    org.sweep = org.outputs[SI];
    org.wingAngleCmd = org.outputs[WI];
    if (org.flapDrive > 0.02 && d.wingArea > 0.001) {
      org.flapPhase = wrapAngle(org.flapPhase + 2 * Math.PI * Math.max(1.5, d.meanWingFreq) * dt);
    }

    const aero = computeAerodynamics({
      morph: d,
      yaw: org.yaw,
      pitch: org.pitch,
      velocity: org.vel,
      wind,
      airDensity: cfg.airDensity,
      flapDrive: org.flapDrive,
      flapPhase: org.flapPhase,
      wingAngleCmd: org.wingAngleCmd,
      sweepCmd: org.sweep,
    });
    org.lastAeroUpForce = aero.totalUpForce;
    org.lastGlideLiftUp = aero.glideLiftUp;
    org.lastFlapLiftUp = aero.flapLiftUp;
    org.lastAirSpeed = aero.airspeed;
    org.lastWingArea = aero.wingAreaEffective;

    const mass = d.mass;
    let ax = aero.force.x / mass;
    let ay = aero.force.y / mass - GRAVITY * cfg.gravityScale;
    let az = aero.force.z / mass;
    const wasGrounded = org.grounded;
    let jumped = false;
    const fwdHx = Math.sin(org.yaw);
    const fwdHz = Math.cos(org.yaw);

    if (wasGrounded) {
      const drive = org.outputs[FWD] * 7.2 * d.groundPower;
      ax += fwdHx * drive;
      az += fwdHz * drive;
      org.yawRate += org.outputs[TURN] * (2.1 + 2.5 * d.groundPower) * dt;
      org.pitchRate += (-org.pitch * 5.0 - org.pitchRate * 7.0 + org.outputs[POSTURE] * 0.35) * dt;

      if (org.outputs[JUMP] > 0.55 && org.jumpCooldown <= 0) {
        const strength = clamp((org.outputs[JUMP] - 0.35) / 0.65, 0, 1);
        let jv = d.jumpSpeedMax * strength;
        const fullCost = jumpEnergyCost(d.mass, jv);
        const afford = fullCost > 1e-6 ? clamp(org.energy / fullCost, 0, 1) : 1;
        if (afford > 0.12) {
          jv *= Math.sqrt(afford);
          const cost = jumpEnergyCost(d.mass, jv);
          org.energy = Math.max(0, org.energy - cost);
          org.stats.energySpent += cost;
          org.vel.y = Math.max(org.vel.y, 0) + jv;
          jumped = true;
          org.jumpCooldown = 0.55;
          org.timeSinceJump = 0;
          org.stats.jumps++;
          if (!this.milestone.firstJump) {
            this.milestone.firstJump = true;
            this.logEvent(
              'milestone',
              `First jump observed · ${org.id} (${this.speciesLabel(org.speciesId)}) generated ${jv.toFixed(2)} m/s of leg impulse`,
              2,
            );
          }
        }
      }
    } else {
      // Small body-undulation thrust in air; all meaningful lift comes from aerodynamics.
      const fwdB = basis0.forward;
      ax += fwdB.x * org.outputs[FWD] * 0.85;
      az += fwdB.z * org.outputs[FWD] * 0.85;
      org.yawRate += org.outputs[TURN] * 1.15 * dt;
      org.yawRate *= Math.exp(-1.8 * dt);
      org.pitchRate += (org.outputs[POSTURE] * 1.3 - org.pitch * 0.85 - org.pitchRate * 2.0) * dt;
    }
    if (wasGrounded) org.yawRate *= Math.exp(-2.4 * dt);

    org.vel.x += ax * dt;
    org.vel.y += ay * dt;
    org.vel.z += az * dt;
    if (wasGrounded && !jumped) {
      // Rolling resistance while still in contact (applied before take-off check).
      const fr = Math.exp(-2.0 * dt);
      org.vel.x *= fr;
      org.vel.z *= fr;
    }
    const speed3 = Math.hypot(org.vel.x, org.vel.y, org.vel.z);
    if (speed3 > 48) {
      const k = 48 / speed3;
      org.vel.x *= k;
      org.vel.y *= k;
      org.vel.z *= k;
    }

    org.yaw = wrapAngle(org.yaw + org.yawRate * dt);
    org.pitch = clamp(org.pitch + org.pitchRate * dt, -1.1, 1.1);
    if (org.pitch >= 1.1 || org.pitch <= -1.1) org.pitchRate = 0;
    const rollTarget = clamp(-org.outputs[TURN] * 0.32 * (wasGrounded ? 0.45 : 1), -0.55, 0.55);
    org.roll += (rollTarget - org.roll) * Math.min(1, 7 * dt);

    org.pos.x += org.vel.x * dt;
    org.pos.y += org.vel.y * dt;
    org.pos.z += org.vel.z * dt;
    this.applyBoundary(org);

    const groundNew = terrainHeight(org.pos.x, org.pos.z, this.seed);
    const supportNew = this.supportExtent(d, org.yaw, org.pitch);
    const bottom = org.pos.y - supportNew;
    let impactLanded = false;

    if (bottom <= groundNew + 0.006) {
      const impact = -org.vel.y;
      const arrivedFromAir = !wasGrounded || jumped;
      if (arrivedFromAir && org.airborneTime > 0.1 && impact > 1.0) {
        impactLanded = true;
        if (impact > 9.0) {
          org.stats.hardLandings++;
          const cost = fallImpactEnergyCost(d.mass, impact);
          org.energy -= cost;
          org.stats.energySpent += Math.max(0, cost);
          if (org.energy <= 0) {
            this.kill(org, 'impact');
            return;
          }
        }
        org.vel.y = impact > 2.2 ? impact * 0.07 : 0;
      } else if (org.vel.y < 0) {
        org.vel.y = 0;
      }
      org.pos.y = groundNew + supportNew;
      org.grounded = true;
      org.airborneTime = 0;
      if (!jumped) {
        const fr = Math.exp(-2.2 * dt);
        org.vel.x *= fr;
        org.vel.z *= fr;
      }
    } else {
      if (wasGrounded) {
        // Take-off (jump or aerodynamic lift).
        org.grounded = false;
        org.airborneTime = 0;
        if (!jumped) org.timeSinceJump = 99;
      } else {
        org.grounded = false;
        org.airborneTime += dt;
        if (!jumped) org.timeSinceJump += dt;
      }
      if (jumped) org.airborneTime = 0;
      org.stats.airborneTime += dt;
    }
    void impactLanded;

    // Obstacle collisions.
    const collided = this.resolveObstacleCollisions(org, dt);
    if (collided) {
      // A collision may have pushed the body below/above the terrain; resolve vertical support again.
      const g = terrainHeight(org.pos.x, org.pos.z, this.seed);
      const s = this.supportExtent(d, org.yaw, org.pitch);
      if (org.pos.y - s < g) {
        org.pos.y = g + s;
      }
    }

    const groundNow = terrainHeight(org.pos.x, org.pos.z, this.seed);
    const supportNow = this.supportExtent(d, org.yaw, org.pitch);
    const altitudeAGL = Math.max(0, org.pos.y - supportNow - groundNow);
    if (altitudeAGL > org.stats.maxAltitudeAGL) org.stats.maxAltitudeAGL = altitudeAGL;
    if (altitudeAGL > this.bestAltitudeAllTime) {
      this.bestAltitudeAllTime = altitudeAGL;
      this.captureAltitudeChampion(org, altitudeAGL);
    }

    const eaten = this.tryConsumeFood(org, d);
    const nearestAfter = this.findNearestApple(org.pos);
    const prevDist = org.prevFoodDist ?? (nearestBefore ? nearestBefore.dist : null);
    const newDist = nearestAfter ? nearestAfter.dist : null;
    const progressRate =
      prevDist !== null && newDist !== null
        ? clamp((prevDist - newDist) / dt / 2.0, -1, 1)
        : 0;
    org.progressEMA = clamp(org.progressEMA * 0.97 + progressRate * 0.03, -1, 1);

    // Flight classification & statistics.
    const horizSpeed = Math.hypot(org.vel.x, org.vel.z);
    const supportAero = aero.poweredActive || aero.glidingActive;
    const controlled =
      !org.grounded &&
      org.airborneTime > 0.6 &&
      supportAero &&
      horizSpeed > 0.8 &&
      altitudeAGL > 0.3 &&
      org.vel.y > -6.0;
    let activity: ActivityMode;
    if (org.grounded) activity = 'grounded';
    else if (controlled) activity = aero.poweredActive ? 'powered' : 'gliding';
    else if (org.timeSinceJump < 3.5) activity = 'ballistic';
    else activity = 'falling';
    org.activity = activity;
    this.updateFlightStats(org, dt, aero, controlled, altitudeAGL, horizSpeed);

    // Metabolism.
    const rates = metabolicRates(
      d.mass,
      org.genome.neurons.length,
      org.genome.connections.length,
      Math.hypot(org.vel.x, org.vel.y, org.vel.z),
      org.grounded,
      cfg.learningEnabled,
      cfg.learningRate,
      aero.flapEnergyRate,
    );
    const cost = rates.total * dt + growthCostRate * dt;
    org.energy -= cost;
    org.stats.energySpent += cost;

    // Lifetime learning: reward-modulated plasticity on this phenotype only.
    if (cfg.learningEnabled && cfg.learningRate > 0) {
      const reward = clamp(
        progressRate * 0.25 + eaten.gained * 0.045 + (collided ? -0.45 : 0) - 0.012,
        -1,
        1,
      );
      org.net.learn(reward, cfg.learningRate);
    }
    org.prevFoodDist = newDist;

    if (org.energy <= 0) {
      org.energy = 0;
      this.kill(org, 'starvation');
      return;
    }
    // Runtime-only rolling trajectory (12 Hz). Only the altitude champion's
    // replay is ever copied into saved state or exported.
    if (this.tick % REPLAY_SAMPLE_EVERY === 0) this.pushReplaySample(org);
  }

  private applyBoundary(org: Organism): void {
    const r = Math.hypot(org.pos.x, org.pos.z);
    if (r <= PLAY_RADIUS) return;
    const nx = org.pos.x / r;
    const nz = org.pos.z / r;
    org.pos.x = nx * PLAY_RADIUS;
    org.pos.z = nz * PLAY_RADIUS;
    const outward = org.vel.x * nx + org.vel.z * nz;
    if (outward > 0) {
      org.vel.x -= nx * outward * 1.15;
      org.vel.z -= nz * outward * 1.15;
    }
  }

  private resolveObstacleCollisions(org: Organism, _dt: number): boolean {
    const d = org.derived;
    const support = this.supportExtent(d, org.yaw, org.pitch);
    const bodyR = Math.max(d.width, d.length) * 0.3;
    const bottom = org.pos.y - support;
    const top = org.pos.y + support;
    const cands = this.nearbyColliders(org.pos.x, org.pos.z);
    let hitAny = false;
    for (const c of cands) {
      if (bottom > c.y + c.height) continue;
      if (top < c.y - 0.15) continue;
      const dx = org.pos.x - c.x;
      const dz = org.pos.z - c.z;
      const dist = Math.hypot(dx, dz);
      const minDist = c.radius + bodyR;
      if (dist >= minDist) continue;
      const nx = dist > 1e-6 ? dx / dist : 1;
      const nz = dist > 1e-6 ? dz / dist : 0;
      const overlap = minDist - dist;
      org.pos.x += nx * overlap;
      org.pos.z += nz * overlap;
      const vn = org.vel.x * nx + org.vel.z * nz;
      if (vn < 0) {
        org.vel.x -= nx * vn * 1.12;
        org.vel.z -= nz * vn * 1.12;
      }
      if (org.collisionCooldown <= 0) {
        org.stats.collisions++;
        org.collisionCooldown = 0.45;
      }
      hitAny = true;
    }
    return hitAny;
  }

  private tryConsumeFood(org: Organism, d: MorphologyDerived): { gained: number; apple: Apple | null } {
    if (org.energy >= org.maxEnergy - 1.0) return { gained: 0, apple: null };
    const basis = bodyBasis(org.yaw, org.pitch);
    const mouthX = org.pos.x + basis.forward.x * (d.length * 0.32);
    const mouthY = org.pos.y + basis.forward.y * (d.length * 0.32) + basis.up.y * (d.height * 0.05);
    const mouthZ = org.pos.z + basis.forward.z * (d.length * 0.32);
    for (const apple of this.apples) {
      if (!apple.available) continue;
      // Ground apples are grazed easily; elevated apples demand reaching upward.
      const reach =
        apple.radius +
        (apple.heightAGL <= 0.3 ? 0.2 : 0.1 + Math.min(0.8, 0.03 * apple.heightAGL)) +
        d.length * 0.06;
      const mouthDist = Math.hypot(mouthX - apple.x, mouthY - apple.y, mouthZ - apple.z);
      const centerDist = Math.hypot(org.pos.x - apple.x, org.pos.y - apple.y, org.pos.z - apple.z);
      if (mouthDist > reach && centerDist > reach * 0.86) continue;
      if (org.energy >= org.maxEnergy - 1.0) continue;
      apple.available = false;
      apple.regenTimer = apple.regenInterval;
      apple.consumedCount++;
      const gained = Math.min(apple.energy, org.maxEnergy - org.energy);
      org.energy += gained;
      org.stats.foodConsumed++;
      org.stats.energyGained += gained;
      const band = tierForHeight(apple.heightAGL);
      org.stats.tierConsumed[band] = (org.stats.tierConsumed[band] ?? 0) + 1;
      if (org.stats.tierConsumed[band] === 1) org.stats.bestTier = Math.max(org.stats.bestTier, band);
      if (apple.heightAGL > org.stats.bestFoodHeight) org.stats.bestFoodHeight = apple.heightAGL;
      if (apple.heightAGL > this.bestFoodHeightAllTime) this.bestFoodHeightAllTime = apple.heightAGL;
      this.foodReachesTotal++;
      if (!this.milestone.firstFoodByTier[band]) {
        this.milestone.firstFoodByTier[band] = true;
        this.logEvent(
          'food',
          `First ${apple.heightAGL.toFixed(apple.heightAGL < 2 ? 2 : 1)} m apple eaten · ${org.id} (${this.speciesLabel(org.speciesId)})`,
          2,
        );
      }
      return { gained, apple };
    }
    return { gained: 0, apple: null };
  }

  private updateFlightStats(
    org: Organism,
    dt: number,
    aero: AeroResult,
    controlled: boolean,
    altitudeAGL: number,
    horizSpeed: number,
  ): void {
    const s = org.stats;
    if (!controlled) {
      s.currentControlledRun = 0;
      s.currentControlledDistance = 0;
      s.currentPoweredRun = 0;
      s.currentPoweredDistance = 0;
      s.currentGlideRun = 0;
      s.currentGlideDistance = 0;
      return;
    }
    if (s.currentControlledRun <= 1e-9) {
      s.currentControlledStartAlt = altitudeAGL;
      s.currentControlledRun = 0;
      s.currentControlledDistance = 0;
    }
    s.controlledFlightTime += dt;
    s.currentControlledRun += dt;
    s.currentControlledDistance += horizSpeed * dt;
    s.flightDistance += horizSpeed * dt;
    if (s.currentControlledRun > s.maxSustainedFlightTime) s.maxSustainedFlightTime = s.currentControlledRun;
    if (altitudeAGL > s.maxFlightAltitude) s.maxFlightAltitude = altitudeAGL;

    let efficiency: number;
    if (aero.poweredActive) {
      s.poweredFlightTime += dt;
      s.poweredDistanceTotal += horizSpeed * dt;
      if (s.currentPoweredRun <= 1e-9) {
        s.currentPoweredStartAlt = altitudeAGL;
        s.currentPoweredRun = 0;
        s.currentPoweredDistance = 0;
      }
      s.currentPoweredRun += dt;
      s.currentPoweredDistance += horizSpeed * dt;
      if (s.currentPoweredRun >= s.bestPoweredRun) {
        s.bestPoweredRun = s.currentPoweredRun;
        s.bestPoweredRunGain = Math.max(0, altitudeAGL - s.currentPoweredStartAlt);
        s.bestPoweredRunDistance = s.currentPoweredDistance;
      }
      s.currentGlideRun = 0;
      s.currentGlideDistance = 0;
      efficiency = clamp((Math.max(org.vel.y, 0) + 0.3 * horizSpeed) / Math.max(aero.strokeSpeed, 0.5), 0, 1);
    } else {
      s.glideTime += dt;
      s.glideDistanceTotal += horizSpeed * dt;
      if (s.currentGlideRun <= 1e-9) {
        s.currentGlideStartAlt = altitudeAGL;
        s.currentGlideRun = 0;
        s.currentGlideDistance = 0;
      }
      s.currentGlideRun += dt;
      s.currentGlideDistance += horizSpeed * dt;
      if (s.currentGlideRun >= s.bestGlideRun) {
        s.bestGlideRun = s.currentGlideRun;
        s.bestGlideRunDistance = s.currentGlideDistance;
      }
      s.currentPoweredRun = 0;
      s.currentPoweredDistance = 0;
      efficiency = clamp(horizSpeed / Math.max(-org.vel.y, 0.3) / 6, 0, 1);
    }
    s.flightEfficiencySum += efficiency * dt;
    s.flightEfficiencyTime += dt;

    if (!this.milestone.firstControlled && s.controlledFlightTime >= 1.0) {
      this.milestone.firstControlled = true;
      this.logEvent(
        'milestone',
        `First sustained controlled flight · ${org.id} (${this.speciesLabel(org.speciesId)}) held supported flight for 1.0 s`,
        2,
      );
    }
    if (!this.milestone.firstGlide && qualifiesAsGlider(s)) {
      this.milestone.firstGlide = true;
      this.logEvent(
        'milestone',
        `First glide achieved · ${org.id} (${this.speciesLabel(org.speciesId)}) sustained a controlled glide for ${s.bestGlideRun.toFixed(1)} s`,
        3,
      );
    }
    if (!this.milestone.firstPowered && qualifiesAsPoweredFlyer(s)) {
      this.milestone.firstPowered = true;
      this.logEvent(
        'milestone',
        `First powered flight achieved · ${org.id} (${this.speciesLabel(org.speciesId)}) sustained flapping ascent and horizontal motion for ${s.bestPoweredRun.toFixed(1)} s`,
        3,
      );
    }
    if (s.maxSustainedFlightTime > this.bestSustainedFlightAllTime) {
      this.bestSustainedFlightAllTime = s.maxSustainedFlightTime;
    }
  }

  // ---------------------------------------------------------------------------
  // Generations, selection and reproduction
  // ---------------------------------------------------------------------------

  private demeSizes(): number[] {
    const D = this.config.populationCount;
    const P = this.config.populationSize;
    const base = Math.floor(P / D);
    const rem = P % D;
    const sizes: number[] = [];
    for (let d = 0; d < D; d++) sizes.push(base + (d < rem ? 1 : 0));
    return sizes;
  }

  private nextGenomeId(): string {
    return genomeIdFromSerial(this.nextGenomeSerial++);
  }

  private nextOrganismId(): string {
    return `O-${String(this.nextOrganismSerial++).padStart(5, '0')}`;
  }

  private isEligible(org: Organism): boolean {
    return (
      org.alive &&
      org.age >= this.config.minReproAge &&
      org.energy >= this.config.reproductionThreshold * org.maxEnergy
    );
  }

  private tournament(pool: Organism[], rng: RNG): Organism {
    if (pool.length === 1) return pool[0];
    let best: Organism | null = null;
    let bestF = -Infinity;
    for (let k = 0; k < 2; k++) {
      const c = pool[rng.int(0, pool.length - 1)];
      const f = c.evaluateFitness(this.config).total;
      if (f > bestF) {
        bestF = f;
        best = c;
      }
    }
    return best ?? pool[0];
  }

  private chooseSecond(pool: Organism[], first: Organism, rng: RNG): Organism | null {
    if (pool.length <= 1) return null;
    const others = pool.filter((o) => o !== first);
    if (others.length === 0) return null;
    return this.tournament(others, rng);
  }

  /** Parent genome, optionally carrying a fraction of lifetime-learned weights (explicit cultural toggle). */
  private gameteGenome(parent: Organism): Genome {
    const g = cloneGenome(parent.genome);
    if (this.config.inheritLearnedTraits && this.config.learnedInheritanceRate > 0) {
      const rate = clamp(this.config.learnedInheritanceRate, 0, 1);
      for (let i = 0; i < g.connections.length && i < parent.net.weights.length; i++) {
        const inherited = parent.net.inheritedWeights[i];
        const learned = parent.net.weights[i];
        g.connections[i].weight = clamp(inherited + rate * (learned - inherited), -8, 8);
      }
    }
    return g;
  }

  private makeChildGenome(p1: Organism, p2: Organism | null, rng: RNG): Genome {
    const cfg = this.config;
    let child: Genome;
    if (p2 && rng.chance(cfg.crossoverRate)) {
      const g1 = this.gameteGenome(p1);
      const g2 = this.gameteGenome(p2);
      child = crossoverGenomes(g1, g2, p1.evaluateFitness(cfg).total, p2.evaluateFitness(cfg).total, rng, this.registry, cfg);
    } else {
      child = cloneGenome(this.gameteGenome(p1));
    }
    child.id = this.nextGenomeId();
    mutateGenome(child, this.registry, rng, cfg);
    return child;
  }

  private endGeneration(): void {
    const cfg = this.config;
    const lastGen = this.generation;
    const nextGen = lastGen + 1;
    const finishing = this.organisms.slice();
    const endTime = this.simTime;
    const startTime = this.genStartTime;
    const prevAvgFitness = this.history.length > 0 ? this.history[this.history.length - 1].avgFitness : 0;

    // Finalise fitness for every organism.
    const finals = finishing.map((o) => ({ org: o, fit: o.evaluateFitness(cfg) }));
    const alive = finishing.filter((o) => o.alive);
    const eligibleAll = finishing.filter((o) => this.isEligible(o));

    const geneCounts = finishing.map((o) => o.genome.neurons.length);
    const connCounts = finishing.map((o) => o.genome.connections.length);
    const maxAltitudes = finishing.map((o) => o.stats.maxAltitudeAGL);
    const sustained = finishing.map((o) => o.stats.controlledFlightTime);
    const fitnesses = finals.map((f) => f.fit.total);
    const tierHits = new Array<number>(TIER_MAX + 1).fill(0);
    const tierConsumers = new Array<number>(TIER_MAX + 1).fill(0);
    for (const o of finishing) {
      for (let t = 0; t <= TIER_MAX; t++) {
        if (o.stats.tierConsumed[t] > 0) {
          tierConsumers[t]++;
          tierHits[t] += o.stats.tierConsumed[t];
        }
      }
    }

    const effSamples: number[] = [];
    for (const o of finishing) {
      if (o.stats.flightEfficiencyTime > 0) effSamples.push(o.stats.flightEfficiencySum / o.stats.flightEfficiencyTime);
    }
    const poweredFlyers = finishing.filter((o) => qualifiesAsPoweredFlyer(o.stats)).length;
    const gliders = finishing.filter((o) => qualifiesAsGlider(o.stats)).length;
    const jumpers = finishing.filter((o) => o.stats.jumps > 0).length;

    const speciesActiveAtEnd = Array.from(this.species.values()).filter((sp) => sp.extinctionGeneration === null).length;

    // Genetic diversity: mean pairwise compatibility distance of a deterministic sample.
    const divPool = (alive.length >= 2 ? alive : finishing).slice().sort((a, b) => (a.id < b.id ? -1 : 1));
    const divSample: Genome[] = [];
    const divN = Math.min(10, divPool.length);
    for (let k = 0; k < divN; k++) {
      const idx = divN <= 1 ? 0 : Math.floor((k * (divPool.length - 1)) / (divN - 1));
      divSample.push(divPool[idx].genome);
    }
    let diversitySum = 0;
    let diversityPairs = 0;
    for (let i = 0; i < divSample.length; i++) {
      for (let j = i + 1; j < divSample.length; j++) {
        diversitySum += compatibilityDistance(divSample[i], divSample[j], cfg);
        diversityPairs++;
      }
    }
    const geneticDiversity = diversityPairs > 0 ? diversitySum / diversityPairs : 0;

    const successfulMutations = fitnesses.filter((f) => f > prevAvgFitness).length;
    const mutationSuccessRate = finishing.length > 0 ? successfulMutations / finishing.length : 0;

    // ---------------------------------------------------------------------
    // Update species with evaluated members of the finishing generation.
    // ---------------------------------------------------------------------
    for (const sp of this.species.values()) {
      if (sp.extinctionGeneration !== null) continue;
      const members = finishing.filter((o) => o.speciesId === sp.id);
      if (members.length === 0) continue;
      const n = members.length;
      const fits = members.map((o) => o.evaluateFitness(cfg).total);
      const avgF = fits.reduce((a, b) => a + b, 0) / n;
      let bestIdx = 0;
      for (let i = 1; i < n; i++) if (fits[i] > fits[bestIdx]) bestIdx = i;
      const bestF = fits[bestIdx];
      sp.lastEvalGen = lastGen;
      sp.lastPop = n;
      sp.avgFitness = avgF;
      sp.bestFitness = bestF;
      sp.bestFitnessAllTime = Math.max(sp.bestFitnessAllTime, bestF);
      // Keep the species' morphological/neural identity anchored to a current member.
      sp.representativeGenome = cloneGenome(members[bestIdx].genome);
      sp.avgNeurons = members.reduce((a, o) => a + o.genome.neurons.length, 0) / n;
      sp.avgConnections = members.reduce((a, o) => a + o.genome.connections.length, 0) / n;
      sp.avgMass = members.reduce((a, o) => a + o.derived.mass, 0) / n;
      sp.avgAppendages = members.reduce((a, o) => a + o.derived.appendageCount, 0) / n;
      sp.wingFraction = members.filter((o) => o.derived.wingArea >= 0.03).length / n;
      sp.legFraction = members.filter((o) => o.derived.legPairs > 0).length / n;
      sp.avgAltitude = members.reduce((a, o) => a + o.stats.maxAltitudeAGL, 0) / n;
      sp.avgFoodHeight = members.reduce((a, o) => a + o.stats.bestFoodHeight, 0) / n;
      sp.history.push({
        gen: lastGen,
        pop: n,
        avgFitness: avgF,
        bestFitness: bestF,
        avgNeurons: sp.avgNeurons,
        avgAltitude: sp.avgAltitude,
        avgFoodHeight: sp.avgFoodHeight,
      });
      if (sp.history.length > 400) sp.history.splice(0, sp.history.length - 400);
    }

    // ---------------------------------------------------------------------
    // Hall of fame (genomes archived for analysis, never used as fitness).
    // ---------------------------------------------------------------------
    const genTop = finals
      .slice()
      .sort((a, b) => b.fit.total - a.fit.total || (a.org.id < b.org.id ? -1 : 1))
      .slice(0, 3);
    for (const { org } of genTop) {
      if (org.evaluateFitness(cfg).total <= 0) continue;
      if (this.hallOfFame.some((h) => h.genome.id === org.genome.id)) continue;
      this.hallOfFame.push({
        id: org.id,
        name: org.name,
        generation: lastGen,
        speciesId: org.speciesId,
        fitness: org.evaluateFitness(cfg).total,
        bestFoodHeight: org.stats.bestFoodHeight,
        maxAltitude: org.stats.maxAltitudeAGL,
        bestSustainedFlight: org.stats.maxSustainedFlightTime,
        genome: cloneGenome(org.genome),
        stats: cloneStats(org.stats),
      });
    }
    this.hallOfFame.sort((a, b) => b.fitness - a.fitness || b.generation - a.generation);
    if (this.hallOfFame.length > 12) this.hallOfFame.length = 12;

    // ---------------------------------------------------------------------
    // Build the next generation: selection, crossover, mutation.
    // ---------------------------------------------------------------------
    const sizes = this.demeSizes();
    const rng = this.rng;
    const lists: PendingChild[][] = sizes.map(() => []);
    let reintroduced = 0;
    let borrowedChildren = 0;
    const rescued = eligibleAll.length === 0;

    if (rescued) {
      this.reintroductionsTotal++;
      this.logEvent(
        'extinction',
        `Generation ${lastGen} ended with no viable reproducers · genetic archive reintroduced ${cfg.populationSize} juveniles`,
        3,
        lastGen,
        endTime,
      );
      const hallPool: HallOfFameEntry[] = this.hallOfFame.length > 0 ? this.hallOfFame.slice(0, 6) : [];
      if (hallPool.length === 0) {
        // Fallback to the best of the current generation's genomes (never counted as their reproduction).
        const topGen = finishing
          .slice()
          .sort((a, b) => b.evaluateFitness(cfg).total - a.evaluateFitness(cfg).total || (a.id < b.id ? -1 : 1))
          .slice(0, 4);
        for (const o of topGen) {
          hallPool.push({
            id: o.id,
            name: o.name,
            generation: lastGen,
            speciesId: o.speciesId,
            fitness: o.evaluateFitness(cfg).total,
            bestFoodHeight: o.stats.bestFoodHeight,
            maxAltitude: o.stats.maxAltitudeAGL,
            bestSustainedFlight: o.stats.maxSustainedFlightTime,
            genome: cloneGenome(o.genome),
            stats: cloneStats(o.stats),
          });
        }
      }
      for (let d = 0; d < sizes.length; d++) {
        for (let k = 0; k < sizes[d]; k++) {
          const src = hallPool.length > 0 ? rng.pick(hallPool) : null;
          if (!src) continue;
          const genome = cloneGenome(src.genome);
          genome.id = this.nextGenomeId();
          // Reintroduced genomes are mutated by the normal mutation operator.
          mutateGenome(genome, this.registry, rng, cfg);
          const child: PendingChild = {
            id: this.nextOrganismId(),
            deme: d,
            genome,
            parentIds: [],
            origin: 'archive-introduction',
            primaryParentSpeciesId: src.speciesId,
          };
          lists[d].push(child);
          reintroduced++;
        }
      }
    } else {
      for (let d = 0; d < sizes.length; d++) {
        const slots = sizes[d];
        const members = finishing.filter((o) => o.deme === d);
        let pool = members.filter((o) => this.isEligible(o));
        let borrowed = false;
        if (pool.length === 0) {
          pool = eligibleAll;
          borrowed = true;
        }
        // Protected slots: one child for the best eligible organism of each species in the pool.
        const bySpecies = new Map<number, Organism>();
        for (const o of pool) {
          const prev = bySpecies.get(o.speciesId);
          if (!prev || o.evaluateFitness(cfg).total > prev.evaluateFitness(cfg).total) bySpecies.set(o.speciesId, o);
        }
        const protectedParents = Array.from(bySpecies.values()).sort(
          (a, b) => b.evaluateFitness(cfg).total - a.evaluateFitness(cfg).total || (a.id < b.id ? -1 : 1),
        );

        for (let k = 0; k < slots; k++) {
          let p1: Organism;
          let p2: Organism | null;
          if (k < protectedParents.length) {
            p1 = protectedParents[k];
            p2 = this.chooseSecond(pool, p1, rng);
          } else {
            p1 = this.tournament(pool, rng);
            p2 = this.chooseSecond(pool, p1, rng);
            if (p2 && rng.chance(0.35)) p2 = null;
          }
          const genome = this.makeChildGenome(p1, p2, rng);
          const childId = this.nextOrganismId();
          const parentIds = p2 ? [p1.id, p2.id] : [p1.id];
          p1.childrenIds.push(childId);
          p1.matingCount++;
          if (p2) {
            p2.childrenIds.push(childId);
            p2.matingCount++;
          }
          lists[d].push({
            id: childId,
            deme: d,
            genome,
            parentIds,
            origin: 'reproduction',
            primaryParentSpeciesId: p1.speciesId,
          });
          if (borrowed) borrowedChildren++;
        }
      }
    }

    // Periodic juvenile migration between neighbouring demes.
    let migrated = borrowedChildren;
    const D = sizes.length;
    if (cfg.migrationInterval > 0 && D > 1 && nextGen % cfg.migrationInterval === 0) {
      let swaps = 0;
      for (let d = 0; d + 1 < D; d += 2) {
        const a = lists[d];
        const b = lists[d + 1];
        if (a.length === 0 || b.length === 0) continue;
        const ia = (nextGen * 7 + d * 3) % a.length;
        const ib = (nextGen * 5 + d * 2 + 1) % b.length;
        if (rescued) continue;
        const tmp = a[ia];
        a[ia] = b[ib];
        b[ib] = tmp;
        a[ia].deme = d;
        b[ib].deme = d + 1;
        swaps++;
        migrated += 2;
      }
      if (swaps > 0) {
        this.logEvent(
          'migration',
          `Gene flow · ${swaps * 2} juveniles migrated between ${swaps * 2 > 2 ? 'neighbouring demes' : 'two demes'}`,
          1,
          nextGen,
          endTime,
        );
      }
    }

    // ---------------------------------------------------------------------
    // Speciate children; mark species without descendants as extinct.
    // ---------------------------------------------------------------------
    let newSpeciesCount = 0;
    const usedSpecies = new Set<number>();
    const pending: PendingChild[] = [];
    for (let d = 0; d < D; d++) {
      for (const child of lists[d]) {
        if (child.origin === 'archive-introduction' && child.primaryParentSpeciesId !== null) {
          const srcSp = this.species.get(child.primaryParentSpeciesId);
          if (srcSp && srcSp.extinctionGeneration === null) {
            child.speciesId = srcSp.id;
            usedSpecies.add(srcSp.id);
            pending.push(child);
            continue;
          }
        }
        const cls = this.classifyGenome(child.genome, child.primaryParentSpeciesId, nextGen);
        child.speciesId = cls.id;
        usedSpecies.add(cls.id);
        if (cls.created) newSpeciesCount++;
        pending.push(child);
      }
    }
    let extinctionsThisGen = 0;
    for (const sp of Array.from(this.species.values()).sort((a, b) => a.id - b.id)) {
      if (sp.extinctionGeneration !== null) continue;
      if (!usedSpecies.has(sp.id)) {
        sp.extinctionGeneration = lastGen;
        this.totalSpeciesExtinctions++;
        extinctionsThisGen++;
        this.logEvent(
          'extinction',
          `Species ${sp.name} (SP-${String(sp.id).padStart(2, '0')}) went extinct at generation ${lastGen} after ${Math.max(1, lastGen - sp.originGeneration + 1)} generations`,
          2,
          lastGen,
          endTime,
        );
      }
    }
    void speciesActiveAtEnd;

    // ---------------------------------------------------------------------
    // Archive the finishing generation.
    // ---------------------------------------------------------------------
    for (const o of finishing) {
      const fit = o.evaluateFitness(cfg).total;
      this.archive.set(o.id, {
        id: o.id,
        name: o.name,
        generation: lastGen,
        speciesId: o.speciesId,
        deme: o.deme,
        fitness: fit,
        bestFoodHeight: o.stats.bestFoodHeight,
        maxAltitude: o.stats.maxAltitudeAGL,
        bestSustainedFlight: o.stats.maxSustainedFlightTime,
        parentIds: o.parentIds.slice(),
        childrenIds: o.childrenIds.slice(),
        genomeId: o.genome.id,
        origin: o.origin,
        aliveAtEnd: o.alive,
        starved: o.deathCause === 'starvation',
      });
    }
    while (this.archive.size > ARCHIVE_LIMIT) {
      const first = this.archive.keys().next().value as string | undefined;
      if (first === undefined) break;
      this.archive.delete(first);
    }

    // Create next-generation organisms.
    const nextOrgs: Organism[] = [];
    for (const child of pending) {
      const serialMatch = /^O-(\d+)$/.exec(child.id);
      const serial = serialMatch ? Number(serialMatch[1]) : nextOrgs.length + 1;
      const childSpecies = child.speciesId ?? 1;
      const name = `${this.allocateOrganismName(childSpecies, serial)} ${paletteColorName(child.genome.morph.hue)}`;
      const org = new Organism({
        id: child.id,
        name,
        deme: child.deme,
        generationBorn: nextGen,
        genome: child.genome,
        speciesId: childSpecies,
        parentIds: child.parentIds,
        origin: child.origin,
        cfg,
        x: 0,
        y: 0,
        z: 0,
      });
      this.spawnNextOrganism(org, child.deme, nextOrgs.length, rng);
      nextOrgs.push(org);
    }
    this.totalBirths += nextOrgs.length;

    // Record.
    const record: GenerationRecord = {
      gen: lastGen,
      startTime,
      endTime,
      duration: endTime - startTime,
      population: finishing.length,
      births: nextOrgs.length,
      survivors: alive.length,
      eligible: eligibleAll.length,
      starvations: finishing.filter((o) => o.deathCause === 'starvation').length,
      ageDeaths: finishing.filter((o) => o.deathCause === 'age').length,
      impactDeaths: finishing.filter((o) => o.deathCause === 'impact').length,
      speciesActive: speciesActiveAtEnd,
      speciesNew: newSpeciesCount,
      extinctions: extinctionsThisGen,
      avgNeurons: mean(geneCounts),
      maxNeurons: geneCounts.length ? Math.max(...geneCounts) : 0,
      avgConnections: mean(connCounts),
      maxConnections: connCounts.length ? Math.max(...connCounts) : 0,
      avgMass: mean(finishing.map((o) => o.derived.mass)),
      avgAppendages: mean(finishing.map((o) => o.derived.appendageCount)),
      wingFraction: finishing.length ? finishing.filter((o) => o.derived.wingArea >= 0.03).length / finishing.length : 0,
      maxAltitude: maxAltitudes.length ? Math.max(...maxAltitudes) : 0,
      avgMaxAltitude: mean(maxAltitudes),
      maxFlightAltitude: finishing.length ? Math.max(...finishing.map((o) => o.stats.maxFlightAltitude)) : 0,
      avgSustainedFlight: mean(finishing.map((o) => o.stats.controlledFlightTime)),
      maxSustainedFlight: finishing.length ? Math.max(...finishing.map((o) => o.stats.maxSustainedFlightTime)) : 0,
      avgFlightEfficiency: mean(effSamples),
      poweredFlyers,
      gliders,
      jumpers,
      foodReaches: finishing.reduce((a, o) => a + o.stats.foodConsumed, 0),
      bestFoodHeight: finishing.length ? Math.max(...finishing.map((o) => o.stats.bestFoodHeight)) : 0,
      tierHits,
      tierConsumers,
      bestFitness: fitnesses.length ? Math.max(...fitnesses) : 0,
      avgFitness: mean(fitnesses),
      geneticDiversity,
      mutationSuccessRate,
      avgEnergy: mean(finishing.map((o) => o.energy)),
      reintroduced,
      migrated,
      challengeUnlock: null,
    };
    void sustained;

    // Swap in the new generation.
    this.organisms = nextOrgs;
    this.generation = nextGen;
    this.genStartTime = this.simTime;
    this.timeInGeneration = 0;

    // Adaptive challenge: only measured success at the current frontier unlocks the next tier.
    let unlockedTier: number | null = null;
    if (cfg.adaptiveChallenge && this.frontierTier < this.targetTier) {
      const f = this.frontierTier;
      if (tierConsumers[f] >= cfg.minFrontierConsumers) {
        this.tierSuccessGens[f] = (this.tierSuccessGens[f] ?? 0) + 1;
        if (this.tierSuccessGens[f] >= cfg.unlockGenerations) {
          if (this.unlockNextTier(false)) {
            unlockedTier = this.frontierTier;
            record.challengeUnlock = unlockedTier;
          }
        }
      } else {
        this.tierSuccessGens[f] = 0;
      }
    }

    this.history.push(record);
    this.samples.push({ t: Number(this.simTime.toFixed(2)), gen: nextGen, alive: this.aliveCount() });
    if (this.samples.length > SAMPLE_LIMIT) this.samples.splice(0, this.samples.length - SAMPLE_LIMIT);

    this.logEvent(
      'generation',
      `Generation ${lastGen} complete · ${alive.length} alive · ${eligibleAll.length} viable reproducers · ${nextOrgs.length} born${rescued ? ' (archive)' : ''}`,
      1,
      lastGen,
      endTime,
    );
    if (unlockedTier !== null) {
      this.logEvent(
        'challenge',
        `Challenge advanced · food tier ${tierLabel(unlockedTier)} unlocked after ${cfg.unlockGenerations} consecutive successful generations at ${tierLabel(unlockedTier - 1)}`,
        3,
        lastGen,
        endTime,
      );
    }
    if (newSpeciesCount > 0) {
      const newOnes = Array.from(this.species.values())
        .filter((sp) => sp.originGeneration === nextGen && sp.extinctionGeneration === null)
        .map((sp) => `SP-${String(sp.id).padStart(2, '0')} ${sp.name}`);
      if (newOnes.length > 0) {
        this.logEvent('species', `Speciation · ${newOnes.join(', ')}`, 1, nextGen, endTime);
      }
    }
    this.lastSummary = this.buildSummary();
  }

  private spawnNextOrganism(org: Organism, deme: number, indexInGeneration: number, rng: RNG): void {
    const D = Math.max(1, this.config.populationCount);
    // Deterministic scatter around the arena, avoiding colliders.
    let placed = false;
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = rng.range(0, Math.PI * 2);
      const radius = rng.range(2.5, 19);
      const x = Math.cos(angle) * radius;
      const z = Math.sin(angle) * radius;
      const hit = this.nearestColliderTo(x, z);
      if (hit && Math.hypot(hit.x - x, hit.z - z) < hit.radius + 0.9) continue;
      if (Math.hypot(x, z) < 2.0) continue;
      org.pos.x = x;
      org.pos.z = z;
      placed = true;
      break;
    }
    if (!placed) {
      const angle = (indexInGeneration / Math.max(1, this.config.populationSize)) * Math.PI * 2;
      org.pos.x = Math.cos(angle) * 5;
      org.pos.z = Math.sin(angle) * 5;
    }
    org.pos.y = terrainHeight(org.pos.x, org.pos.z, this.seed) + this.supportExtent(org.derived, org.yaw, 0) + 0.015;
    org.yaw = wrapAngle(rng.range(0, Math.PI * 2) + deme / D);
    org.age = 0;
    org.grounded = true;
    void indexInGeneration;
  }

  // ---------------------------------------------------------------------------
  // Commands
  // ---------------------------------------------------------------------------

  applyCommand(cmd: EngineCommand): void {
    switch (cmd.type) {
      case 'select': {
        if (cmd.organismId !== undefined) {
          if (cmd.organismId && this.organisms.some((o) => o.id === cmd.organismId && o.alive)) {
            this.selectedOrganismId = cmd.organismId;
            this.selectedAppleId = null;
          } else if (cmd.organismId === null) {
            this.selectedOrganismId = null;
          }
        }
        if (cmd.appleId !== undefined) {
          if (cmd.appleId && this.apples.some((a) => a.id === cmd.appleId)) {
            this.selectedAppleId = cmd.appleId;
            this.selectedOrganismId = null;
          } else if (cmd.appleId === null) {
            this.selectedAppleId = null;
          }
        }
        if (cmd.organismId === null && cmd.appleId === null) {
          this.selectedOrganismId = null;
          this.selectedAppleId = null;
        }
        break;
      }
      case 'updateConfig': {
        const patch = cmd.patch ?? {};
        const structuralChanged =
          (patch.populationSize !== undefined && patch.populationSize !== this.config.populationSize) ||
          (patch.populationCount !== undefined && patch.populationCount !== this.config.populationCount);
        this.config = sanitizeConfig({ ...this.config, ...patch });
        if (structuralChanged) {
          // Population shape changes only take effect on reset. Keep demes consistent for any next reset.
          this.config.populationCount = Math.min(this.config.populationCount, this.config.populationSize);
        }
        if (patch.maxEnergy !== undefined) {
          for (const o of this.organisms) {
            o.maxEnergy = this.config.maxEnergy;
            o.energy = clamp(o.energy, 0, o.maxEnergy);
          }
        }
        break;
      }
      case 'reset': {
        const nextSeed = cmd.seed !== undefined ? cmd.seed >>> 0 : this.seed;
        const nextConfig = cmd.config ? { ...this.config, ...cmd.config } : this.config;
        this.reset(nextSeed, nextConfig);
        break;
      }
      case 'setTierActive': {
        this.setTierActive(Math.floor(cmd.tier), !!cmd.active);
        break;
      }
      case 'unlockNextTier': {
        this.unlockNextTier(true);
        break;
      }
      case 'addApple': {
        this.addCustomApple(cmd.x, cmd.z, cmd.heightAGL, cmd.energy, cmd.regenInterval);
        break;
      }
      case 'removeApple': {
        this.removeApple(cmd.id);
        break;
      }
      case 'updateApple': {
        this.updateApple(cmd.id, cmd.patch ?? {});
        break;
      }
      case 'addObstacle': {
        this.addObstacle(cmd.kind === 'tree' ? 'tree' : 'rock', cmd.x, cmd.z);
        break;
      }
      case 'removeObstacle': {
        const before = this.customObstacles.length;
        this.customObstacles = this.customObstacles.filter((o) => o.id !== cmd.id);
        if (this.customObstacles.length !== before) {
          this.rebuildColliderGrid();
          this.logEvent('experiment', `Obstacle ${cmd.id} removed by the experimenter`, 1);
        }
        break;
      }
      case 'clearObstacles': {
        if (this.customObstacles.length > 0) {
          this.customObstacles = [];
          this.rebuildColliderGrid();
          this.logEvent('experiment', 'All experimenter-added obstacles cleared', 1);
        }
        break;
      }
    }
  }

  // ---------------------------------------------------------------------------
  // Snapshots
  // ---------------------------------------------------------------------------

  private buildSummary(): LiveSummary {
    const alive = this.organisms.filter((o) => o.alive);
    const pool = alive.length > 0 ? alive : this.organisms;
    const alt = pool.map((o) => o.stats.maxAltitudeAGL);
    const sustained = pool.map((o) => o.stats.controlledFlightTime);
    const eff: number[] = [];
    for (const o of pool) {
      if (o.stats.flightEfficiencyTime > 0) eff.push(o.stats.flightEfficiencySum / o.stats.flightEfficiencyTime);
    }
    const fits = pool.map((o) => o.evaluateFitness(this.config).total);
    const speciesTotal = this.species.size;
    const speciesActive = alive.length > 0
      ? new Set(alive.map((o) => o.speciesId)).size
      : 0;
    return {
      tick: this.tick,
      simTime: this.simTime,
      generation: this.generation,
      generationProgress: clamp(this.timeInGeneration / Math.max(0.001, this.config.generationDuration), 0, 1),
      timeInGeneration: this.timeInGeneration,
      alive: alive.length,
      population: this.config.populationSize,
      speciesActive,
      speciesTotal,
      birthsTotal: this.totalBirths,
      deathsTotal: this.totalDeaths,
      extinctionEvents: this.totalSpeciesExtinctions,
      reintroductionsTotal: this.reintroductionsTotal,
      avgNeurons: mean(pool.map((o) => o.genome.neurons.length)),
      maxNeurons: pool.length ? Math.max(...pool.map((o) => o.genome.neurons.length)) : 0,
      avgConnections: mean(pool.map((o) => o.genome.connections.length)),
      maxConnections: pool.length ? Math.max(...pool.map((o) => o.genome.connections.length)) : 0,
      maxAltitude: alt.length ? Math.max(...alt) : 0,
      avgAltitude: mean(alt),
      maxSustainedFlight: sustained.length ? Math.max(...sustained) : 0,
      avgSustainedFlight: mean(sustained),
      avgFlightEfficiency: mean(eff),
      poweredFlyers: pool.filter((o) => qualifiesAsPoweredFlyer(o.stats)).length,
      gliders: pool.filter((o) => qualifiesAsGlider(o.stats)).length,
      avgEnergy: mean(pool.map((o) => o.energy)),
      bestFitnessCurrent: fits.length ? Math.max(...fits) : 0,
      bestFoodHeightAllTime: this.bestFoodHeightAllTime,
      foodReachesTotal: this.foodReachesTotal,
      frontierTier: this.frontierTier,
      targetTier: this.targetTier,
      adaptive: this.config.adaptiveChallenge,
      bestAltitudeAllTime: this.bestAltitudeAllTime,
      bestSustainedFlightAllTime: this.bestSustainedFlightAllTime,
    };
  }

  getSummary(): LiveSummary {
    return this.buildSummary();
  }

  private buildAppleSnapshots(): AppleSnapshot[] {
    const sorted = this.apples.slice().sort((a, b) => a.tier - b.tier || (a.id < b.id ? -1 : 1));
    return sorted.map((a) => ({
      id: a.id,
      tier: a.tier,
      x: a.x,
      y: a.y,
      z: a.z,
      heightAGL: a.heightAGL,
      radius: a.radius,
      energy: a.energy,
      regenInterval: a.regenInterval,
      available: a.available,
      regenTimer: a.regenTimer,
      consumedCount: a.consumedCount,
    }));
  }

  private buildTierInfos(): TierInfo[] {
    const out: TierInfo[] = [];
    for (let t = 0; t <= TIER_MAX; t++) {
      const apples = this.apples.filter((a) => a.tier === t).length;
      const beyondTarget = t > this.targetTier;
      const locked = beyondTarget || (this.config.adaptiveChallenge && t > this.frontierTier);
      out.push({
        tier: t,
        height: TIER_HEIGHTS[t],
        active: apples > 0,
        unlocked: this.tierUnlocked[t] && !beyondTarget,
        locked,
        apples,
        successGens: this.config.adaptiveChallenge ? this.tierSuccessGens[t] ?? 0 : 0,
        requiredGens: this.config.unlockGenerations,
        isFrontier: t === this.frontierTier,
      });
    }
    return out;
  }

  private buildOrganismSnapshot(org: Organism): OrganismSnapshot {
    const fit = org.evaluateFitness(this.config);
    const support = this.supportExtent(org.derived, org.yaw, org.pitch);
    const ground = terrainHeight(org.pos.x, org.pos.z, this.seed);
    const summary: OrganismSummary = {
      fitness: fit.total,
      neurons: org.genome.neurons.length,
      connections: org.genome.connections.length,
      foodConsumed: org.stats.foodConsumed,
      bestFoodHeight: org.stats.bestFoodHeight,
      maxAltitude: org.stats.maxAltitudeAGL,
      sustainedFlight: org.stats.controlledFlightTime,
      powered: qualifiesAsPoweredFlyer(org.stats),
      glider: qualifiesAsGlider(org.stats),
      bestTier: org.stats.bestTier,
      distanceTraveled: org.stats.distanceTraveled,
    };
    return {
      id: org.id,
      name: org.name,
      deme: org.deme,
      generationBorn: org.generationBorn,
      speciesId: org.speciesId,
      age: org.age,
      pos: { x: org.pos.x, y: org.pos.y, z: org.pos.z },
      vel: { x: org.vel.x, y: org.vel.y, z: org.vel.z },
      yaw: org.yaw,
      pitch: org.pitch,
      roll: org.roll,
      energy: org.energy,
      maxEnergy: org.maxEnergy,
      mass: org.derived.mass,
      morph: org.genome.morph,
      growth: org.bodyScale,
      activity: org.activity,
      altitude: Math.max(0, org.pos.y - support - ground),
      flapDrive: org.flapDrive,
      flapPhase: org.flapPhase,
      sweep: org.sweep,
      wingAngleCmd: org.wingAngleCmd,
      outputs: org.outputs.slice(),
      summary,
    };
  }

  private buildSpeciesSnapshots(): SpeciesSnapshot[] {
    const liveBySpecies = new Map<number, Organism[]>();
    for (const o of this.organisms) {
      if (!o.alive) continue;
      let arr = liveBySpecies.get(o.speciesId);
      if (!arr) {
        arr = [];
        liveBySpecies.set(o.speciesId, arr);
      }
      arr.push(o);
    }
    const nameById = new Map<number, string>();
    for (const sp of this.species.values()) nameById.set(sp.id, sp.name);
    const out: SpeciesSnapshot[] = [];
    for (const sp of this.species.values()) {
      const live = liveBySpecies.get(sp.id) ?? [];
      const n = live.length;
      const fits = live.map((o) => o.evaluateFitness(this.config).total);
      let rep: Organism | null = null;
      for (const o of live) {
        if (!rep || o.evaluateFitness(this.config).total > rep.evaluateFitness(this.config).total) rep = o;
      }
      const active = sp.extinctionGeneration === null && n > 0;
      out.push({
        id: sp.id,
        name: sp.name,
        parentSpeciesId: sp.parentSpeciesId,
        ancestorSpeciesName: sp.parentSpeciesId !== null ? nameById.get(sp.parentSpeciesId) ?? null : null,
        originGeneration: sp.originGeneration,
        age: Math.max(1, (sp.extinctionGeneration ?? this.generation) - sp.originGeneration + 1),
        status: sp.extinctionGeneration === null && (n > 0 || this.generation === sp.originGeneration) ? 'active' : sp.extinctionGeneration === null && n === 0 ? 'extinct' : 'extinct',
        extinctionGeneration: sp.extinctionGeneration,
        population: n,
        avgFitness: sp.lastEvalGen > 0 ? sp.avgFitness : mean(fits),
        bestFitness: Math.max(sp.bestFitness, fits.length ? Math.max(...fits) : 0),
        bestFitnessAllTime: sp.bestFitnessAllTime,
        avgNeurons: n > 0 ? mean(live.map((o) => o.genome.neurons.length)) : sp.avgNeurons,
        avgConnections: n > 0 ? mean(live.map((o) => o.genome.connections.length)) : sp.avgConnections,
        avgMass: n > 0 ? mean(live.map((o) => o.derived.mass)) : sp.avgMass,
        avgAppendages: n > 0 ? mean(live.map((o) => o.derived.appendageCount)) : sp.avgAppendages,
        wingFraction: n > 0 ? live.filter((o) => o.derived.wingArea >= 0.03).length / n : sp.wingFraction,
        legFraction: n > 0 ? live.filter((o) => o.derived.legPairs > 0).length / n : sp.legFraction,
        avgAltitude: n > 0 ? mean(live.map((o) => o.stats.maxAltitudeAGL)) : sp.avgAltitude,
        avgFoodHeight: n > 0 ? mean(live.map((o) => o.stats.bestFoodHeight)) : sp.avgFoodHeight,
        representativeOrganismId: rep ? rep.id : null,
        colorHue: sp.colorHue,
        history: sp.history,
      });
    }
    out.sort((a, b) => {
      if (a.status !== b.status) return a.status === 'active' ? -1 : 1;
      if (b.population !== a.population) return b.population - a.population;
      return a.id - b.id;
    });
    return out;
  }

  private lineageInfo(id: string): LineageRelative {
    const rec = this.archive.get(id);
    if (!rec) return { id, name: null, generation: null, speciesId: null, fitness: null, bestFoodHeight: null, alive: null };
    return {
      id: rec.id,
      name: rec.name ?? null,
      generation: rec.generation,
      speciesId: rec.speciesId,
      fitness: rec.fitness,
      bestFoodHeight: rec.bestFoodHeight,
      alive: rec.aliveAtEnd,
    };
  }

  private buildSelectedDetails(org: Organism): SelectedDetails {
    const fit = org.evaluateFitness(this.config);
    const d = org.derived;
    return {
      organismId: org.id,
      name: org.name,
      genome: cloneGenome(org.genome),
      effectiveWeights: Array.from(org.net.weights),
      learnedDeltas: org.net.learnedDeltas(),
      inheritedWeights: Array.from(org.net.inheritedWeights),
      activations: {
        sensors: Array.from(org.net.sensorValues),
        neurons: org.net.activations.slice(),
        actuators: org.outputs.slice(),
      },
      derived: {
        ...d,
        appendages: d.appendages.map((a) => ({ ...a })),
      },
      adultDerived: deriveMorphologyFromParts(org.genome.morph),
      growth: org.bodyScale,
      outputs: org.outputs.slice(),
      fitness: fit,
      stats: cloneStats(org.stats),
      parents: org.parentIds.map((id) => this.lineageInfo(id)),
      children: org.childrenIds.map((id) => this.lineageInfo(id)),
      origin: org.origin,
      speciesAtBirth: org.speciesAtBirth,
      generationBorn: org.generationBorn,
      debug: {
        weight: d.weight,
        aeroUpForce: org.lastAeroUpForce,
        glideLiftUp: org.lastGlideLiftUp,
        flapLiftUp: org.lastFlapLiftUp,
        airspeed: org.lastAirSpeed,
        wingArea: org.lastWingArea,
        groundPower: d.groundPower,
        jumpSpeedMax: d.jumpSpeedMax,
      },
    };
  }

  getSnapshot(): Snapshot {
    const summary = this.buildSummary();
    this.lastSummary = summary;
    const organisms = this.organisms.filter((o) => o.alive).map((o) => this.buildOrganismSnapshot(o));
    const apples = this.buildAppleSnapshots();
    let lostSelectedOrganismId: string | null = null;
    let selectedDetails: SelectedDetails | null = null;
    let selectedOrganismId: string | null = null;
    let selectedAppleId: string | null = null;

    if (this.selectedOrganismId) {
      const org = this.organisms.find((o) => o.id === this.selectedOrganismId && o.alive);
      if (org) {
        selectedOrganismId = org.id;
        selectedDetails = this.buildSelectedDetails(org);
      } else {
        lostSelectedOrganismId = this.selectedOrganismId;
      }
    }
    if (this.selectedAppleId) {
      if (this.apples.some((a) => a.id === this.selectedAppleId)) selectedAppleId = this.selectedAppleId;
      else this.selectedAppleId = null;
    }

    const hallOfFame: HallOfFameMeta[] = this.hallOfFame.map((h, i) => ({
      rank: i + 1,
      id: h.id,
      name: h.name,
      generation: h.generation,
      speciesId: h.speciesId,
      speciesName: this.species.get(h.speciesId)?.name ?? 'unknown',
      fitness: h.fitness,
      bestFoodHeight: h.bestFoodHeight,
      maxAltitude: h.maxAltitude,
      bestSustainedFlight: h.bestSustainedFlight,
      genomeId: h.genome.id,
    }));

    return {
      runId: this.runId,
      tick: this.tick,
      simTime: this.simTime,
      generation: this.generation,
      seed: this.seed,
      config: { ...this.config },
      summary,
      organisms,
      apples,
      tiers: this.buildTierInfos(),
      species: this.buildSpeciesSnapshots(),
      history: this.history,
      samples: this.samples,
      events: this.events.slice(-90),
      customObstacles: this.customObstacles.map((o) => ({ ...o })),
      selectedOrganismId,
      selectedAppleId,
      lostSelectedOrganismId,
      selectedDetails,
      hallOfFame,
      altitudeChampion: this.altitudeChampion,
    };
  }

  // ---------------------------------------------------------------------------
  // Persistence & exports
  // ---------------------------------------------------------------------------

  toJSON(): EngineJSON {
    return {
      version: GENOME_STATE_VERSION,
      runId: this.runId,
      seed: this.seed,
      config: { ...this.config },
      rngState: this.rng.getState(),
      tick: this.tick,
      simTime: this.simTime,
      generation: this.generation,
      genStartTime: this.genStartTime,
      timeInGeneration: this.timeInGeneration,
      registry: this.registry.toJSON(),
      organisms: this.organisms.map((o) => serializeOrganism(o)),
      apples: this.apples.map((a) => ({ ...a })),
      tierUnlocked: this.tierUnlocked.slice(),
      frontierTier: this.frontierTier,
      tierSuccessGens: this.tierSuccessGens.slice(),
      customObstacles: this.customObstacles.map((o) => ({ ...o })),
      species: Array.from(this.species.values()).map((sp) => ({
        ...sp,
        representativeGenome: cloneGenome(sp.representativeGenome),
        history: sp.history.map((h) => ({ ...h })),
      })),
      archive: Array.from(this.archive.values()).map((r) => ({
        ...r,
        parentIds: r.parentIds.slice(),
        childrenIds: r.childrenIds.slice(),
      })),
      hallOfFame: this.hallOfFame.map((h) => ({
        ...h,
        genome: cloneGenome(h.genome),
        stats: cloneStats(h.stats),
      })),
      history: this.history.map((h) => ({ ...h, tierHits: h.tierHits.slice(), tierConsumers: h.tierConsumers.slice() })),
      samples: this.samples.map((s) => ({ ...s })),
      events: this.events.map((e) => ({ ...e })),
      selectedOrganismId: this.selectedOrganismId,
      selectedAppleId: this.selectedAppleId,
      counters: {
        nextOrganismSerial: this.nextOrganismSerial,
        nextGenomeSerial: this.nextGenomeSerial,
        nextAppleSerial: this.nextAppleSerial,
        nextObstacleSerial: this.nextObstacleSerial,
        nextEventId: this.nextEventId,
        nextSpeciesId: this.nextSpeciesId,
        totalBirths: this.totalBirths,
        totalDeaths: this.totalDeaths,
        totalSpeciesExtinctions: this.totalSpeciesExtinctions,
        reintroductionsTotal: this.reintroductionsTotal,
        foodReachesTotal: this.foodReachesTotal,
        bestFoodHeightAllTime: this.bestFoodHeightAllTime,
        bestAltitudeAllTime: this.bestAltitudeAllTime,
        bestSustainedFlightAllTime: this.bestSustainedFlightAllTime,
      },
      milestone: {
        ...this.milestone,
        firstFoodByTier: this.milestone.firstFoodByTier.slice(),
      },
      lastSampleTime: this.lastSampleTime,
      lastSummary: this.lastSummary ? { ...this.lastSummary } : undefined,
      altitudeChampion: this.altitudeChampion,
      championPendingOrgId: this.championPendingOrgId,
      championReplayEndsAt: this.championReplayEndsAt,
    };
  }

  static fromJSON(raw: unknown): SimulationEngine {
    const data = raw as EngineJSON;
    if (!data || typeof data !== 'object' || typeof data.seed !== 'number') {
      throw new Error('Invalid experiment state');
    }
    const engine = new SimulationEngine();
    engine.runId = typeof data.runId === 'number' ? data.runId : 0;
    engine.seed = data.seed >>> 0;
    engine.config = sanitizeConfig(data.config);
    engine.rng = RNG.fromState(data.rngState);
    engine.tick = data.tick ?? 0;
    engine.simTime = data.simTime ?? 0;
    engine.generation = data.generation ?? 1;
    engine.genStartTime = data.genStartTime ?? 0;
    engine.timeInGeneration = data.timeInGeneration ?? 0;
    engine.registry = InnovationRegistry.fromJSON(data.registry);

    engine.layout = createWorldLayout(engine.seed);
    engine.baseColliders = layoutColliders(engine.layout);
    engine.apples = (data.apples ?? []).map((a) => ({ ...a }));
    engine.customObstacles = (data.customObstacles ?? []).map((o) => ({ ...o }));
    engine.rebuildColliderGrid();
    engine.tierUnlocked = (data.tierUnlocked ?? []).slice();
    engine.tierSuccessGens = (data.tierSuccessGens ?? []).slice();
    while (engine.tierUnlocked.length <= TIER_MAX) engine.tierUnlocked.push(false);
    while (engine.tierSuccessGens.length <= TIER_MAX) engine.tierSuccessGens.push(0);
    engine.frontierTier = data.frontierTier ?? 0;
    engine.targetTier = engine.config.mode === 'flight' ? tierForHeight(engine.config.flightTargetHeight) : TIER_MAX;

    engine.species.clear();
    for (const sp of data.species ?? []) {
      engine.species.set(sp.id, {
        ...sp,
        representativeGenome: cloneGenome(sp.representativeGenome),
        history: (sp.history ?? []).map((h) => ({ ...h })),
      });
    }
    engine.archive.clear();
    for (const r of data.archive ?? []) {
      engine.archive.set(r.id, { ...r, name: r.name ?? r.id, parentIds: r.parentIds.slice(), childrenIds: r.childrenIds.slice() });
    }
    engine.hallOfFame = (data.hallOfFame ?? []).map((h) => ({
      ...h,
      name: h.name ?? h.id,
      genome: cloneGenome(h.genome),
      stats: cloneStats(h.stats),
    }));
    engine.usedNames.clear();
    for (const r of engine.archive.values()) engine.usedNames.add(r.name);
    for (const h of engine.hallOfFame) engine.usedNames.add(h.name);
    for (const org of engine.organisms) {
      if (!org.name) {
        const m = /^O-(\d+)$/.exec(org.id);
        org.name = engine.allocateOrganismName(org.speciesId, m ? Number(m[1]) : 1);
      }
      engine.usedNames.add(org.name);
    }
    engine.history = (data.history ?? []).map((h) => ({
      ...h,
      tierHits: h.tierHits.slice(),
      tierConsumers: h.tierConsumers.slice(),
    }));
    engine.samples = (data.samples ?? []).map((s) => ({ ...s }));
    engine.events = (data.events ?? []).map((e) => ({ ...e }));
    engine.organisms = (data.organisms ?? []).map((o) => deserializeOrganism(o));
    engine.selectedOrganismId = data.selectedOrganismId ?? null;
    engine.selectedAppleId = data.selectedAppleId ?? null;

    const c = data.counters;
    engine.nextOrganismSerial = c.nextOrganismSerial;
    engine.nextGenomeSerial = c.nextGenomeSerial;
    engine.nextAppleSerial = c.nextAppleSerial;
    engine.nextObstacleSerial = c.nextObstacleSerial;
    engine.nextEventId = c.nextEventId;
    engine.nextSpeciesId = c.nextSpeciesId;
    engine.totalBirths = c.totalBirths;
    engine.totalDeaths = c.totalDeaths;
    engine.totalSpeciesExtinctions = c.totalSpeciesExtinctions;
    engine.reintroductionsTotal = c.reintroductionsTotal;
    engine.foodReachesTotal = c.foodReachesTotal;
    engine.bestFoodHeightAllTime = c.bestFoodHeightAllTime;
    engine.bestAltitudeAllTime = c.bestAltitudeAllTime;
    engine.bestSustainedFlightAllTime = c.bestSustainedFlightAllTime;
    engine.milestone = {
      ...data.milestone,
      firstFoodByTier: (data.milestone?.firstFoodByTier ?? []).slice(),
    };
    while (engine.milestone.firstFoodByTier.length <= TIER_MAX) engine.milestone.firstFoodByTier.push(false);
    engine.lastSampleTime = data.lastSampleTime ?? 0;
    engine.lastSummary = data.lastSummary ? { ...data.lastSummary } : null;
    engine.altitudeChampion = data.altitudeChampion
      ? {
          ...data.altitudeChampion,
          genome: cloneGenome(data.altitudeChampion.genome),
          effectiveWeights: data.altitudeChampion.effectiveWeights.slice(),
          inheritedWeights: data.altitudeChampion.inheritedWeights.slice(),
          stats: cloneStats(data.altitudeChampion.stats),
          replay: (data.altitudeChampion.replay ?? []).map((f) => ({ ...f })),
        }
      : null;
    engine.championPendingOrgId = data.championPendingOrgId ?? null;
    engine.championReplayEndsAt = data.championReplayEndsAt ?? 0;
    if (engine.championPendingOrgId && engine.altitudeChampion) {
      // Only the champion's pending tail is restored; other organisms' rolling
      // buffers stay runtime-only. Seeding the champion's buffer from its saved
      // replay makes continued post-record tail capture bit-identical.
      const pendingOrg = engine.organisms.find((o) => o.id === engine.championPendingOrgId);
      if (pendingOrg) {
        const c = engine.altitudeChampion;
        pendingOrg.replayBuffer = c.replay.map((f) => ({ ...f, tAbs: c.capturedAtSimTime + f.t }));
      } else {
        engine.championPendingOrgId = null;
      }
    }
    return engine;
  }

  exportCsv(): string {
    const cols: Array<keyof GenerationRecord> = [
      'gen',
      'startTime',
      'endTime',
      'duration',
      'population',
      'births',
      'survivors',
      'eligible',
      'starvations',
      'ageDeaths',
      'impactDeaths',
      'speciesActive',
      'speciesNew',
      'extinctions',
      'avgNeurons',
      'maxNeurons',
      'avgConnections',
      'maxConnections',
      'avgMass',
      'avgAppendages',
      'wingFraction',
      'maxAltitude',
      'avgMaxAltitude',
      'maxFlightAltitude',
      'avgSustainedFlight',
      'maxSustainedFlight',
      'avgFlightEfficiency',
      'poweredFlyers',
      'gliders',
      'jumpers',
      'foodReaches',
      'bestFoodHeight',
      'bestFitness',
      'avgFitness',
      'geneticDiversity',
      'mutationSuccessRate',
      'avgEnergy',
      'reintroduced',
      'migrated',
      'challengeUnlock',
    ];
    const lines: string[] = [];
    lines.push(cols.join(','));
    for (const r of this.history) {
      lines.push(
        cols
          .map((c) => {
            const v = r[c];
            if (v === null || v === undefined) return '';
            if (typeof v === 'number') return Number.isInteger(v) ? String(v) : v.toFixed(6);
            return `"${String(v).replace(/"/g, '""')}"`;
          })
          .join(','),
      );
    }
    return lines.join('\n');
  }

  exportGenomes(): unknown {
    return {
      exportedFrom: 'Evolution Lab',
      seed: this.seed,
      generation: this.generation,
      simTime: this.simTime,
      config: this.config,
      species: Array.from(this.species.values()).map((sp) => ({
        id: sp.id,
        name: sp.name,
        parentSpeciesId: sp.parentSpeciesId,
        originGeneration: sp.originGeneration,
        extinctionGeneration: sp.extinctionGeneration,
        representativeGenome: sp.representativeGenome,
      })),
      livingOrganisms: this.organisms
        .filter((o) => o.alive)
        .map((o) => ({
          id: o.id,
          name: o.name,
          generationBorn: o.generationBorn,
          speciesId: o.speciesId,
          genome: o.genome,
          inheritedWeights: Array.from(o.net.inheritedWeights),
          effectiveWeights: Array.from(o.net.weights),
          fitness: o.evaluateFitness(this.config),
        })),
      hallOfFame: this.hallOfFame.map((h) => ({
        id: h.id,
        name: h.name,
        generation: h.generation,
        speciesId: h.speciesId,
        fitness: h.fitness,
        stats: h.stats,
        genome: h.genome,
      })),
      altitudeChampion: this.altitudeChampion,
    };
  }

  /** Export the saved all-time altitude record holder (genome + weights + stats). */
  exportAltitudeChampion(): unknown {
    if (!this.altitudeChampion) {
      return { message: 'No altitude record has been set yet.' };
    }
    return {
      exportedFrom: 'Evolution Lab',
      kind: 'altitude-champion',
      seed: this.seed,
      currentGeneration: this.generation,
      ...this.altitudeChampion,
    };
  }

  exportBestOrganism(): unknown {
    const best = this.hallOfFame[0];
    if (!best) {
      return { message: 'No fitness record has been archived yet. Complete a generation first.' };
    }
    return {
      exportedFrom: 'Evolution Lab',
      seed: this.seed,
      generation: this.generation,
      organismId: best.id,
      name: best.name,
      generationBorn: best.generation,
      speciesId: best.speciesId,
      speciesName: this.species.get(best.speciesId)?.name ?? null,
      fitness: best.fitness,
      bestFoodHeight: best.bestFoodHeight,
      maxAltitude: best.maxAltitude,
      bestSustainedFlight: best.bestSustainedFlight,
      stats: best.stats,
      genome: best.genome,
    };
  }
}

function rngRangeSigned(rng: RNG, spread: number): number {
  return (rng.next() * 2 - 1) * spread;
}

function serializeOrganism(o: Organism): Record<string, unknown> {
  // derived anatomy is recomputed on load; the per-organism rolling replay is runtime-only.
  const { derived: _derived, net, replayBuffer: _replayBuffer, ...rest } = o;
  void _derived;
  void _replayBuffer;
  return { ...rest, netState: net.exportState() };
}

function deserializeOrganism(raw: Record<string, unknown>): Organism {
  const data = raw as Record<string, unknown> & {
    genome: Genome;
    netState: NeuralRuntimeState;
    stats: OrganismStats;
    pos: Vec3;
    vel: Vec3;
  };
  const { netState, ...rest } = data;
  const net = NeuralNetwork.fromState(data.genome, netState);
  const growthRaw = (rest as { growth?: unknown }).growth;
  const growth = typeof growthRaw === 'number' && Number.isFinite(growthRaw) ? Math.min(1, Math.max(JUVENILE_GROWTH, growthRaw)) : 1;
  const scaleRaw = (rest as { bodyScale?: unknown }).bodyScale;
  const bodyScale =
    typeof scaleRaw === 'number' && Number.isFinite(scaleRaw)
      ? Math.min(1.25, Math.max(0.25, scaleRaw))
      : phenotypeGrowthFactor(growth, 0.5);
  const storedPhenotype = (rest as { phenotypeMorph?: unknown }).phenotypeMorph as Morphology | undefined;
  const phenotypeMorph = storedPhenotype ?? scaleMorphology(data.genome.morph, bodyScale);
  const derived = deriveMorphologyFromParts(phenotypeMorph);
  const org = Object.assign(Object.create(Organism.prototype), rest, {
    growth,
    bodyScale,
    phenotypeMorph,
    derived,
    net,
    replayBuffer: [],
    stats: data.stats ? cloneStats(data.stats) : createEmptyStats(),
  }) as Organism;
  return org;
}




