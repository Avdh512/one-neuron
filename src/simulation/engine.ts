import {
  INITIAL_INNOVATION,
  applyLearnedOffsets,
  cloneGenome,
  compatibilityDistance,
  createInitialGenome,
  crossoverGenomes,
  morphologyDistance,
  mutateGenome,
} from '../ai/genome';
import type { InnovationPool } from '../ai/genome';
import {
  applyLearning,
  buildNetworkDetails,
  countGenomeStats,
  createRuntime,
  deliverReward,
  enabledSensorIndices,
  evaluateNetwork,
} from '../ai/neuralNetwork';
import { RNG, randomSeed } from '../core/rng';
import { FIXED_DT, buoyantAcceleration, currentAt, environmentalStress, stepLocomotion } from '../physics/aquaticPhysics';
import type { PhysicsContext } from '../physics/aquaticPhysics';
import {
  EVENT_BY_KIND,
  FOOD_KIND_INFO,
  cloneConfig,
  criticalWorldSignature,
  normalizeConfig,
} from './config';
import { computeFitness } from './fitness';
import {
  baseMorphology,
  bodyMass,
  bodyVolume,
  bodyWidth,
  clampNumber,
  maxLifespanFor,
  maxPressureDepth,
  predatorMorphology,
  tissueDensity,
} from './morphology';
import { speciesColor, speciesName } from './names';
import {
  CORE_SENSORS,
  NODE_ID,
  OPTIONAL_SENSORS,
  OUTPUTS,
  SENSORS,
  SENSOR_INDEX,
} from './sensors';
import type {
  ActiveEventSummary,
  AdaptiveState,
  AnalyticsBundle,
  AncestorSummary,
  ConnectionGene,
  DeathCause,
  EngineCounters,
  EnvironmentConfig,
  EnvironmentEffects,
  EnvironmentEventName,
  EventSeverity,
  ExperimentMode,
  FoodKind,
  FoodPatch,
  FoodRenderState,
  Genome,
  LineageRecord,
  LiveEnvironment,
  LiveSummary,
  Morphology,
  NetworkDetails,
  Organism,
  OrganismRenderState,
  SelectedBundle,
  SelectedDetails,
  SerializedSimulation,
  SimEvent,
  SimEventKind,
  SimulationConfig,
  Snapshot,
  SpeciesMetrics,
  SpeciesRecord,
  SpeciesSummary,
  StatsSample,
  TimedEnvironmentEvent,
} from './types';
import { createLayout, floorHeight } from './worldLayout';
import type { LayoutParams, WorldLayout } from './worldLayout';

const MAX_LINEAGE_RECORDS = 900;
const MAX_HISTORY_SAMPLES = 2400;
const MAX_EVENTS = 240;
const MAX_FOOD_PATCHES = 260;
const MAX_LIVING_SPECIES = 48;
const SNAPSHOT_VERSION = 1;
const SPECIES_SENSOR_LIMIT = 6;

const ACTIVE_LEARNED_LIMIT = 2.5;

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function dist3(ax: number, ay: number, az: number, bx: number, by: number, bz: number): number {
  return Math.hypot(ax - bx, ay - by, az - bz);
}

function requiredPressureTolerance(depth: number): number {
  // Inverse approximation of maxPressureDepth(t) = 100 + 2500t + 9000t^4.
  return clamp(0.24 + depth / 4500, 0.26, 0.96);
}

export interface SerializedExport {
  format: string;
  exportedAt: string;
  [key: string]: unknown;
}

/**
 * DEEP BLUE simulation engine.
 *
 * Pure TypeScript, no DOM, no Three.js. It owns all state transitions and uses
 * explicit seeded RNG streams for every stochastic event. It is designed to run
 * inside a Web Worker in the application and directly in Node during tests.
 */
export class SimulationEngine {
  config: SimulationConfig;
  readonly seed: number;
  rng: RNG;
  layout: WorldLayout;
  time = 0;
  tick = 0;
  generation = 0;
  maxGeneration = 0;

  organisms: Organism[] = [];
  foods: FoodPatch[] = [];
  species = new Map<number, SpeciesRecord>();
  lineages = new Map<number, LineageRecord>();
  lineageOrder: number[] = [];
  events: SimEvent[] = [];
  history: StatsSample[] = [];
  activeEvents: TimedEnvironmentEvent[] = [];
  counters: EngineCounters = this.freshCounters();
  adaptive: AdaptiveState = this.defaultAdaptive();

  selectedId: number | null = null;
  viewAncestorId: number | null = null;
  compareOrganismId: number | null = null;

  statsVersion = 0;
  eventVersion = 0;
  lastStats: StatsSample | null = null;

  private nextOrganismId = 1;
  private nextGenomeId = 1;
  private nextSpeciesId = 1;
  private nextFoodId = 1;
  private nextEventId = 1;
  private nextEventInstanceId = 1;
  private innovation: InnovationPool = { value: INITIAL_INNOVATION.poolStart, registry: {} };
  private lastSampleTime = 0;
  private speciesReps = new Map<number, Genome>();
  private speciesMetrics = new Map<number, SpeciesMetrics>();
  private speciesMedian = new Map<number, number>();
  private speciesTraitAvgs = new Map<number, Record<string, number>>();

  constructor(configInput: SimulationConfig, seed: number = randomSeed(), serialized?: SerializedSimulation) {
    this.seed = seed >>> 0;
    this.config = normalizeConfig(configInput);
    this.rng = new RNG(this.seed);
    this.layout = createLayout(this.worldLayoutParams());
    if (serialized) {
      this.hydrate(serialized);
    } else {
      this.seedWorld();
    }
  }

  static deserialize(data: SerializedSimulation): SimulationEngine {
    const normalized = normalizeConfig(data.config);
    return new SimulationEngine(normalized, data.seed, data);
  }

  // -------------------------------------------------------------------------
  // Setup
  // -------------------------------------------------------------------------

  private worldLayoutParams(): LayoutParams {
    return {
      seed: this.seed,
      width: this.config.world.width,
      length: this.config.world.length,
      depth: this.config.world.depth,
      terrainComplexity: this.config.world.terrainComplexity,
    };
  }

  private freshCounters(): EngineCounters {
    return {
      births: 0,
      deaths: 0,
      totalFoodConsumed: 0,
      totalFoodEnergyConsumed: 0,
      totalEnergySpent: 0,
      totalMutations: 0,
      totalDistance: 0,
      totalKills: 0,
      totalHuntAttempts: 0,
      totalEncounters: 0,
      totalEscapes: 0,
      speciations: 0,
      speciesEver: 0,
      extinctions: 0,
      predatorIntroductions: 0,
    };
  }

  private defaultAdaptive(): AdaptiveState {
    return {
      enabled: false,
      interval: 30,
      difficulty: 0,
      lastAssessmentTime: null,
      lastWindowFoodPerCapita: 0,
      lastWindowSurvival: 0,
      lastWindowMeanSpeed: 0,
      lastWindowMeanEnergy: 0,
      note: 'Adaptive mode is off. Environment changes only when you make them.',
    };
  }

  private seedWorld(): void {
    this.seedInitialFood();
    this.seedFounders();
    this.refreshSpeciesMetrics();
    this.ensureSelection();
    this.logEvent(
      'environment',
      'info',
      this.founderEventText(),
    );
    this.recordSample();
  }

  private founderEventText(): string {
    const n = this.organisms.length;
    switch (this.config.mode) {
      case 'predator-prey': {
        const preds = this.organisms.filter((o) => o.genome.morphology.predation >= 0.5).length;
        return `${n} founders introduced: ${n - preds} grazing and ${preds} predator-role organisms. Every founder begins with exactly one neuron.`;
      }
      case 'deep-ocean':
        return `${n} pressure-pretolerated founders introduced at ${this.config.world.depth} m. Each begins with exactly one neuron.`;
      case 'laboratory':
        return `${n} primitive founders introduced into the laboratory reef. Each begins with exactly one neuron.`;
      case 'natural':
      default:
        return `${n} primitive founders introduced to the reef. Each begins with exactly one neuron.`;
    }
  }

  private randomHabitatPoint(clearance = 1.2): [number, number, number] {
    const { width, length } = this.config.world;
    const bandTop = this.layout.habitat.maxSpawnY;
    for (let attempt = 0; attempt < 50; attempt++) {
      const x = this.rng.range(-width * 0.42, width * 0.42);
      const z = this.rng.range(-length * 0.42, length * 0.42);
      const fy = floorHeight(this.layout, x, z);
      const top = Math.max(fy + 1.4, bandTop);
      const y = this.rng.range(fy + 1.5, top);
      let ok = true;
      for (const obs of this.layout.obstacles) {
        if (dist3(x, y, z, obs.x, obs.y, obs.z) < obs.radius + clearance) {
          ok = false;
          break;
        }
      }
      if (ok) return [x, y, z];
    }
    const fy = floorHeight(this.layout, 0, 0);
    return [0, Math.min(-2, (fy + bandTop) * 0.5), 0];
  }

  private findOpenSpotNear(pos: [number, number, number], minR = 0.5, maxR: number): [number, number, number] {
    const { width, length } = this.config.world;
    for (let attempt = 0; attempt < 24; attempt++) {
      const angle = this.rng.range(0, Math.PI * 2);
      const r = this.rng.range(minR, maxR);
      const x = clamp(pos[0] + Math.cos(angle) * r, -width * 0.46, width * 0.46);
      const z = clamp(pos[2] + Math.sin(angle) * r, -length * 0.46, length * 0.46);
      const fy = floorHeight(this.layout, x, z);
      const y = clamp(pos[1] + this.rng.range(-0.3, 0.3), fy + 0.8, -0.9);
      let ok = true;
      for (const obs of this.layout.obstacles) {
        if (dist3(x, y, z, obs.x, obs.y, obs.z) < obs.radius + 0.45) {
          ok = false;
          break;
        }
      }
      if (ok) return [x, y, z];
    }
    return [clamp(pos[0], -width * 0.44, width * 0.44), clamp(pos[1], floorHeight(this.layout, pos[0], pos[2]) + 0.8, -1), clamp(pos[2], -length * 0.44, length * 0.44)];
  }

  /** Random point appropriate for a food patch kind. */
  private randomFoodPoint(kind: FoodKind): [number, number, number] {
    const { width, length, depth } = this.config.world;
    const x = this.rng.range(-width * 0.44, width * 0.44);
    const z = this.rng.range(-length * 0.44, length * 0.44);
    const fy = floorHeight(this.layout, x, z);
    const shallow = depth <= 60;
    if (kind === 'algae') {
      return [x, clamp(fy + this.rng.range(0.8, shallow ? 3.0 : 4.2), fy + 0.6, -1.2), z];
    }
    // Water-column patches live in the habitable band above the local floor.
    // In deep worlds that band is a narrow layer near the seafloor, so patches
    // must not be seeded far above it where no benthic organism can reach them.
    const columnHeight = shallow ? Math.max(4, -2.2 - fy) : Math.min(18, depth * 0.12);
    const fraction = kind === 'phytoplankton' ? Math.pow(this.rng.next(), 0.62) : Math.pow(this.rng.next(), 0.8);
    const y = clamp(fy + 2.2 + fraction * (shallow ? Math.max(2, -3.2 - fy) : columnHeight), fy + 1.4, -1.8);
    return [x, y, z];
  }

  private makeFoodPatch(kind: FoodKind, pos: [number, number, number], energyOverride?: number): FoodPatch {
    const info = FOOD_KIND_INFO[kind];
    const maxEnergy = energyOverride ?? info.energy;
    // Deep-sea food fields are spatially broader and sparser in energy density:
    // encounters are rare but a single cloud can sustain a searching organism.
    const deepScale = this.config.world.depth > 100 ? (kind === 'algae' ? 1.3 : kind === 'zooplankton' ? 1.95 : 1.8) : 1;
    const patch: FoodPatch = {
      id: this.nextFoodId++,
      kind,
      pos: [pos[0], pos[1], pos[2]],
      radius: info.radius * deepScale,
      energy: maxEnergy,
      maxEnergy,
      regenRate: info.regen,
      decayRate: kind === 'carrion' ? 0.0075 : 0,
      age: 0,
      active: maxEnergy > 0.01,
    };
    return patch;
  }

  private seedInitialFood(): void {
    const { depth } = this.config.world;
    const deep = depth > 100;
    const counts: Record<FoodKind, number> = deep
      ? { phytoplankton: 6, algae: 5, zooplankton: 38, carrion: 0 }
      : { phytoplankton: 40, algae: 18, zooplankton: 12, carrion: 0 };
    const kinds: FoodKind[] = ['phytoplankton', 'algae', 'zooplankton'];
    for (const kind of kinds) {
      for (let i = 0; i < counts[kind]; i++) {
        let pos = this.randomFoodPoint(kind);
        // Avoid overlapping patches too closely at initialization.
        for (let attempt = 0; attempt < 4; attempt++) {
          const candidate = this.randomFoodPoint(kind);
          const tooClose = this.foods.some((f) => dist3(f.pos[0], f.pos[1], f.pos[2], candidate[0], candidate[1], candidate[2]) < f.radius + 1.5);
          if (!tooClose) {
            pos = candidate;
            break;
          }
        }
        this.foods.push(this.makeFoodPatch(kind, pos));
      }
    }
  }

  /** Create a single-neuron founder genome. Pressure pretolerance only applies in deep worlds. */
  private makeFounderGenome(morph: Morphology): Genome {
    if (this.config.world.depth > 100) {
      const need = requiredPressureTolerance(this.config.world.depth + 80);
      morph.pressureTolerance = Math.max(morph.pressureTolerance, need);
      morph.temperatureTolerance = Math.max(morph.temperatureTolerance, 0.42);
    }
    return createInitialGenome(this.nextGenomeId++, this.rng, this.innovation, morph);
  }

  private seedFounders(): void {
    const total = this.config.population.initial;
    const isPP = this.config.mode === 'predator-prey';
    const predatorCount = isPP ? Math.min(8, Math.max(2, Math.round(total * 0.16))) : 0;
    const preyCount = total - predatorCount;
    for (let i = 0; i < total; i++) {
      const predator = i >= preyCount;
      const morph = predator ? predatorMorphology() : baseMorphology();
      if (this.config.world.depth > 100) {
        morph.temperatureTolerance = Math.max(morph.temperatureTolerance, 0.45);
      }
      const genome = this.makeFounderGenome(morph);
      const pos = this.randomHabitatPoint(1.1);
      const org = this.buildOrganism({
        genome,
        speciesId: 0,
        generation: 0,
        parentIds: [],
        mutationHistory: [predator ? 'Predator-role founder — one neuron' : 'Primitive founder — one neuron'],
        pos,
        energyFraction: 0.8,
      });
      this.assignFounderSpecies(org);
      this.organisms.push(org);
      this.addLineage(org);
    }
  }

  private createSpeciesRecord(org: Organism, parentSpeciesId: number | null, budding: boolean): SpeciesRecord {
    const id = this.nextSpeciesId++;
    const record: SpeciesRecord = {
      id,
      name: speciesName(id, this.rng),
      color: speciesColor(id),
      parentSpeciesId,
      originGeneration: org.generation,
      originTime: this.time,
      originOrganismId: org.id,
      population: 1,
      peakPopulation: 1,
      totalBirths: 0,
      extinct: false,
      extinctTime: null,
      extinctGeneration: null,
      createdAtTick: this.tick,
    };
    this.species.set(id, record);
    this.speciesReps.set(id, cloneGenome(org.genome));
    this.counters.speciesEver++;
    if (budding) this.counters.speciations++;
    return record;
  }

  private assignFounderSpecies(org: Organism): void {
    const threshold = this.config.evolution.compatibilityThreshold;
    if (this.config.evolution.speciationEnabled) {
      let bestId: number | null = null;
      let bestDist = Infinity;
      for (const [sid, rep] of this.speciesReps) {
        const rec = this.species.get(sid);
        if (!rec || rec.extinct) continue;
        const d = compatibilityDistance(org.genome, rep);
        if (d < bestDist) {
          bestDist = d;
          bestId = sid;
        }
      }
      if (bestId !== null && bestDist <= threshold) {
        org.speciesId = bestId;
        return;
      }
    }
    // Founder species are not counted as budding speciation events, but they
    // become separate lineages in the tree.
    const rec = this.createSpeciesRecord(org, null, false);
    org.speciesId = rec.id;
  }

  private newOrganismEnergyCap(morph: Morphology): number {
    const density = this.config.environment.density;
    const mass = bodyMass(morph, density);
    return clamp(78 + 12 * Math.pow(mass / 7, 0.65), 60, 190);
  }

  private buildOrganism(input: {
    genome: Genome;
    speciesId: number;
    generation: number;
    parentIds: number[];
    mutationHistory: string[];
    pos: [number, number, number];
    energyFraction?: number;
    energyAbsolute?: number;
    parentSpeciesId?: number | null;
  }): Organism {
    const morph = input.genome.morphology;
    const density = this.config.environment.density;
    const volume = bodyVolume(morph);
    const mass = bodyMass(morph, density);
    const maxEnergy = this.newOrganismEnergyCap(morph);
    const energy = input.energyAbsolute !== undefined ? input.energyAbsolute : maxEnergy * (input.energyFraction ?? 0.35);
    const brain = createRuntime(input.genome);
    const yaw = this.rng.range(-Math.PI, Math.PI);
    const pitch = this.rng.range(-0.12, 0.12);
    // Passive initial drift with the local water, not active propulsion.
    const env = this.getEffectiveEnvironment();
    const cur = currentAt(input.pos[0], input.pos[1], input.pos[2], env, this.time);
    const org: Organism = {
      id: this.nextOrganismId++,
      genomeId: input.genome.id,
      speciesId: input.speciesId,
      generation: input.generation,
      parentIds: input.parentIds.slice(),
      birthTime: this.time,
      age: 0,
      alive: true,
      deathTime: null,
      deathCause: null,
      energy: clamp(energy, -8, maxEnergy),
      maxEnergy,
      health: 1,
      pos: [input.pos[0], input.pos[1], input.pos[2]],
      vel: [cur[0] * 0.45, cur[1] * 0.45, cur[2] * 0.45],
      yaw,
      pitch,
      roll: 0,
      yawVel: 0,
      pitchVel: 0,
      phase: this.rng.range(0, Math.PI * 2),
      brain,
      muscle: { stroke: 0, steer: 0, trim: 0, heave: 0, burst: 0, phase: 0, effort: 0 },
      genome: input.genome,
      mutationHistory: input.mutationHistory.slice(0, 8),
      parentSpeciesId: input.parentSpeciesId ?? null,
      reproductionCooldown: 0,
      attackCooldown: 0,
      childIds: [],
      foodConsumed: 0,
      foodEnergyConsumed: 0,
      energySpent: 0,
      kills: 0,
      huntAttempts: 0,
      offspringCount: 0,
      distanceTravelled: 0,
      netDisplacement: 0,
      startPos: [input.pos[0], input.pos[1], input.pos[2]],
      predatorEncounters: 0,
      predatorEscapes: 0,
      collisions: 0,
      damageTaken: 0,
      threatActive: false,
      threatTimer: 0,
      lastFoodTime: -999,
      fatigue: 0,
      recentCollision: 0,
      recentDamage: 0,
      recentMeal: 0,
      fitness: 0,
      mass,
      volume,
      maxAge: maxLifespanFor(morph, this.config.population.lifespan),
    };
    org.muscle.phase = org.phase;
    org.fitness = computeFitness(org);
    return org;
  }

  private addLineage(org: Organism): void {
    const record: LineageRecord = {
      organismId: org.id,
      genomeId: org.genomeId,
      generation: org.generation,
      speciesId: org.speciesId,
      parentIds: org.parentIds.slice(),
      parentSpeciesId: org.parentSpeciesId,
      birthTime: org.birthTime,
      mutationHistory: org.mutationHistory.slice(),
      genome: cloneGenome(org.genome),
    };
    this.lineages.set(org.id, record);
    this.lineageOrder.push(org.id);
    while (this.lineageOrder.length > MAX_LINEAGE_RECORDS) {
      const oldest = this.lineageOrder.shift();
      if (oldest !== undefined) this.lineages.delete(oldest);
    }
  }

  // -------------------------------------------------------------------------
  // Events and environment
  // -------------------------------------------------------------------------

  logEvent(kind: SimEventKind, severity: EventSeverity, text: string): void {
    const ev: SimEvent = {
      id: this.nextEventId++,
      time: this.time,
      generation: this.generation,
      kind,
      severity,
      text,
    };
    this.events.push(ev);
    if (this.events.length > MAX_EVENTS) this.events.splice(0, this.events.length - MAX_EVENTS);
    this.eventVersion++;
  }

  /** Environment after applying all currently active timed events. */
  getEffectiveEnvironment(): EnvironmentConfig {
    const base = this.config.environment;
    const env: EnvironmentConfig = { ...base };
    for (const ev of this.activeEvents) {
      const fx = ev.effects;
      if (fx.foodMul !== undefined) env.foodAbundance *= fx.foodMul;
      if (fx.tempAdd !== undefined) env.temperature += fx.tempAdd;
      if (fx.currentAdd !== undefined) env.currentSpeed += fx.currentAdd;
      if (fx.currentMul !== undefined) env.currentSpeed *= fx.currentMul;
      if (fx.lightMul !== undefined) env.light *= fx.lightMul;
      if (fx.clarityMul !== undefined) env.clarity *= fx.clarityMul;
      if (fx.pollutionAdd !== undefined) env.pollution += fx.pollutionAdd;
      if (fx.oxygenAdd !== undefined) env.oxygen += fx.oxygenAdd;
    }
    env.temperature = clamp(env.temperature, 0, 35);
    env.currentSpeed = clamp(env.currentSpeed, 0, 2.4);
    env.light = clamp(env.light, 0, 1.2);
    env.clarity = clamp(env.clarity, 0.08, 1);
    env.oxygen = clamp(env.oxygen, 0.12, 1.12);
    env.foodAbundance = clamp(env.foodAbundance, 0, 3);
    env.pollution = clamp(env.pollution, 0, 1);
    env.density = clamp(env.density, 1000, 1040);
    return env;
  }

  private getAlgaeMultiplier(): number {
    let m = 1;
    for (const ev of this.activeEvents) if (ev.effects.algaeMul !== undefined) m *= ev.effects.algaeMul;
    return m;
  }

  getLiveEnvironment(): LiveEnvironment {
    const env = this.getEffectiveEnvironment();
    const yMid = this.layout.habitat.centerY;
    const depthMod = 0.82 + 0.26 * Math.sin(yMid * 0.09 + this.time * 0.07);
    return { ...env, currentFactor: clamp(depthMod, 0, 1.4) };
  }

  private expireTimedEvents(): void {
    if (this.activeEvents.length === 0) return;
    const expired = this.activeEvents.filter((ev) => ev.endTime <= this.time + 1e-9);
    if (expired.length === 0) return;
    this.activeEvents = this.activeEvents.filter((ev) => ev.endTime > this.time + 1e-9);
    for (const ev of expired) {
      this.logEvent('environment', 'info', `${ev.label} has ended. Water conditions return toward baseline.`);
    }
  }

  triggerEvent(kind: EnvironmentEventName): void {
    const info = EVENT_BY_KIND[kind];
    if (!info) return;
    if (kind === 'predator_intro') {
      this.spawnPredators(6);
      return;
    }
    if (kind === 'new_food_source') {
      let added = 0;
      for (let i = 0; i < 6; i++) {
        if (this.foods.length >= MAX_FOOD_PATCHES) break;
        const pos = this.randomFoodPoint('zooplankton');
        this.foods.push(this.makeFoodPatch('zooplankton', pos));
        added++;
      }
      this.logEvent('environment', 'good', `New food source: ${added} zooplankton patches appeared in the habitat band.`);
      this.statsVersion++;
      return;
    }
    // Replace an already active instance of the same event with a fresh one.
    this.activeEvents = this.activeEvents.filter((ev) => ev.kind !== kind);
    const instance: TimedEnvironmentEvent = {
      instanceId: this.nextEventInstanceId++,
      kind,
      label: info.label,
      startTime: this.time,
      endTime: this.time + info.duration,
      effects: { ...info.effects },
    };
    this.activeEvents.push(instance);
    this.logEvent('environment', kind === 'pollution' || kind === 'food_shortage' || kind === 'habitat_disturbance' ? 'warn' : 'info', `${info.label}: ${info.description}`);
    this.statsVersion++;
  }

  spawnPredators(count: number): number {
    const added: Organism[] = [];
    for (let i = 0; i < Math.max(0, Math.floor(count)); i++) {
      const morph = predatorMorphology();
      const genome = this.makeFounderGenome(morph);
      const pos = this.findOpenSpotNear(this.randomHabitatPoint(1.4), 2, 8);
      const org = this.buildOrganism({
        genome,
        speciesId: 0,
        generation: 0,
        parentIds: [],
        mutationHistory: ['Predator introduction — one neuron'],
        pos,
        energyFraction: 0.82,
        parentSpeciesId: null,
      });
      org.yaw = this.rng.range(-Math.PI, Math.PI);
      // Introduced predators form a new founder species for this batch.
      if (added.length === 0) {
        const rec = this.createSpeciesRecord(org, null, false);
        org.speciesId = rec.id;
        this.speciesReps.set(rec.id, cloneGenome(org.genome));
      } else {
        org.speciesId = added[0].speciesId;
      }
      added.push(org);
      this.organisms.push(org);
      this.addLineage(org);
    }
    if (added.length > 0) {
      this.counters.predatorIntroductions += added.length;
      const rec = this.species.get(added[0].speciesId);
      this.logEvent(
        'environment',
        'warn',
        `${added.length} one-neuron predators introduced (${rec?.name ?? 'new predator lineage'}). They carry prey senses but must learn to hunt.`,
      );
      this.refreshSpeciesMetrics();
    }
    return added.length;
  }

  /** Introduce a fresh batch of primitive one-neuron founders (e.g. after collapse). */
  addPrimitiveFounders(count: number): number {
    const n = Math.max(1, Math.floor(count));
    if (this.organisms.length + n > this.config.population.carryingCapacity + 20) {
      // Allow recovery batches to exceed the cap slightly only when nearly empty.
    }
    let speciesId: number | null = null;
    let added = 0;
    for (let i = 0; i < n; i++) {
      const morph = baseMorphology();
      if (this.config.world.depth > 100) morph.temperatureTolerance = Math.max(morph.temperatureTolerance, 0.45);
      const genome = this.makeFounderGenome(morph);
      const pos = this.randomHabitatPoint(1.1);
      const org = this.buildOrganism({
        genome,
        speciesId: 0,
        generation: 0,
        parentIds: [],
        mutationHistory: ['Primitive re-seed founder — one neuron'],
        pos,
        energyFraction: 0.8,
        parentSpeciesId: null,
      });
      if (speciesId === null) {
        const rec = this.createSpeciesRecord(org, null, false);
        speciesId = rec.id;
      }
      org.speciesId = speciesId;
      this.organisms.push(org);
      this.addLineage(org);
      added++;
    }
    if (added > 0) {
      this.logEvent('system', 'info', `${added} primitive one-neuron founders introduced. Previous lineages are unchanged.`);
      this.refreshSpeciesMetrics();
    }
    return added;
  }

  // -------------------------------------------------------------------------
  // Config updates
  // -------------------------------------------------------------------------

  applyConfig(nextInput: SimulationConfig): void {
    const next = normalizeConfig(nextInput);
    const worldChanged = criticalWorldSignature(next) !== criticalWorldSignature(this.config);
    const oldWorld = { ...this.config.world };
    this.config = {
      ...next,
      mode: this.config.mode,
      // World geometry only changes through an explicit reset, which rebuilds
      // the terrain, collision layout, food and population consistently.
      world: worldChanged ? oldWorld : next.world,
    };
    const adaptive = this.config.adaptive;
    if (adaptive.enabled && !this.adaptive.enabled) {
      this.adaptive.lastAssessmentTime = this.time;
      this.adaptive.note = `Adaptive mode on. First performance assessment in ${Math.round(adaptive.interval)} s.`;
    } else if (!adaptive.enabled) {
      this.adaptive.note = 'Adaptive mode is off. Environment changes only when you make them.';
    }
    this.adaptive.enabled = adaptive.enabled;
    this.adaptive.interval = adaptive.interval;
    if (worldChanged) {
      this.logEvent('system', 'info', 'World geometry changed. Apply & reset the world to rebuild terrain, collisions and founders at the new dimensions.');
    }
  }

  // -------------------------------------------------------------------------
  // Main step
  // -------------------------------------------------------------------------

  step(dt: number = FIXED_DT): void {
    if (!(dt > 0) || !Number.isFinite(dt)) return;
    this.time += dt;
    this.tick++;

    this.expireTimedEvents();
    this.updateAdaptive();

    const env = this.getEffectiveEnvironment();
    const evo = this.config.evolution;
    const learningEnabled = evo.learningMode === 'hebbian' && evo.learningRate > 0;

    this.regenerateFood(dt, env);

    const list = this.organisms.slice();
    for (const org of list) {
      if (!org.alive) continue;
      org.age += dt;
      if (org.reproductionCooldown > 0) org.reproductionCooldown = Math.max(0, org.reproductionCooldown - dt);
      if (org.attackCooldown > 0) org.attackCooldown = Math.max(0, org.attackCooldown - dt);
      this.decaySignals(org, dt);

      // 1. Senses -> neural computation -> motor commands.
      this.computeSensors(org, env);
      evaluateNetwork(org.genome, org.brain, dt, learningEnabled);
      const out = org.brain.outputs;
      org.muscle.stroke = clamp(out[0], 0, 1);
      org.muscle.steer = clamp(out[1], -1, 1);
      org.muscle.trim = clamp(out[2], -1, 1);
      org.muscle.heave = clamp(out[3], -1, 1);
      org.muscle.burst = clamp(out[4], 0, 1);

      // 2. Locomotion and collisions.
      const fx = org.pos[0];
      const fyPos = org.pos[1];
      const fz = org.pos[2];
      const floorY = floorHeight(this.layout, fx, fz);
      const current = currentAt(fx, fyPos, fz, env, this.time);
      const ctx: PhysicsContext = {
        waterDensity: env.density,
        current,
        temperature: env.temperature,
        oxygen: env.oxygen,
        pollution: env.pollution,
        floorY,
        width: this.config.world.width,
        length: this.config.world.length,
        depth: this.config.world.depth,
        time: this.time,
      };
      const locomotion = stepLocomotion(org, dt, ctx);
      org.distanceTravelled += locomotion.moved;
      this.counters.totalDistance += locomotion.moved;
      if (locomotion.collided && locomotion.speedRelWater > 0.7) {
        this.registerCollision(org, locomotion.speedRelWater - 0.7, locomotion.forward[0]);
      }
      this.resolveObstacleCollisions(org);

      // 3. Energy economy and environmental physiology.
      this.metabolize(org, dt, env, locomotion.mechanicalCostFactor, learningEnabled);

      // 4. Feeding.
      this.feed(org, dt);

      // 5. Lifetime learning update.
      if (org.energy < org.maxEnergy * 0.07) {
        // Starvation is a mild negative reward signal (not a scripted action).
        deliverReward(org.brain, -0.02 * dt);
      }
      if (learningEnabled) applyLearning(org.genome, org.brain, dt, evo.learningRate);

      // 6. Measured displacement and multi-objective fitness.
      org.netDisplacement = dist3(org.pos[0], org.pos[1], org.pos[2], org.startPos[0], org.startPos[1], org.startPos[2]);
      org.fitness = computeFitness(org);
    }

    this.handlePredatorPrey(dt);
    this.handleDeaths(dt, env);
    this.handleReproduction();
    this.updateLivingGeneration();

    // One analytics sample per simulated second (dt is 1/30 s, so the 30th
    // tick lands at 1.0 s with a small floating-point tolerance).
    if (this.time - this.lastSampleTime >= 1.0 - 1e-6) this.recordSample();
  }

  private decaySignals(org: Organism, dt: number): void {
    org.recentCollision *= Math.exp(-dt / 1.1);
    org.recentDamage *= Math.exp(-dt / 2.4);
    org.recentMeal *= Math.exp(-dt / 7.5);
  }

  // -------------------------------------------------------------------------
  // Sensing
  // -------------------------------------------------------------------------

  private anySensorEnabled(org: Organism, keys: string[]): boolean {
    const s = org.genome.morphology.sensors;
    for (const k of keys) if (s[k]) return true;
    return false;
  }

  /**
   * Fill the organism's neural input buffer from its own local senses only.
   * The engine never exposes global simulation state to an organism.
   */
  private computeSensors(org: Organism, env: EnvironmentConfig): void {
    const inputs = org.brain.inputs;
    for (let i = 0; i < inputs.length; i++) inputs[i] = 0;
    const morph = org.genome.morphology;
    const enabled = morph.sensors;

    const cp = Math.cos(org.pitch);
    const forward: [number, number, number] = [Math.sin(org.yaw) * cp, Math.sin(org.pitch), Math.cos(org.yaw) * cp];
    const right: [number, number, number] = [Math.cos(org.yaw), 0, -Math.sin(org.yaw)];
    const up: [number, number, number] = [
      forward[1] * right[2] - forward[2] * right[1],
      forward[2] * right[0] - forward[0] * right[2],
      forward[0] * right[1] - forward[1] * right[0],
    ];

    // Core internal state.
    inputs[SENSOR_INDEX.energy] = clamp((org.energy / org.maxEnergy) * 2 - 1, -1, 1);
    const floorY = floorHeight(this.layout, org.pos[0], org.pos[2]);
    inputs[SENSOR_INDEX.groundProximity] = clamp(1 - (org.pos[1] - floorY) / 4.5, 0, 1);

    // Nearest detectable food patch (core senses).
    const foodRange = 20 + 12 * env.clarity;
    let foodDist = Infinity;
    let foodDx = 0;
    let foodDy = 0;
    let foodDz = 0;
    for (const patch of this.foods) {
      if (!patch.active || patch.energy <= 0.05) continue;
      const dx = patch.pos[0] - org.pos[0];
      const dy = patch.pos[1] - org.pos[1];
      const dz = patch.pos[2] - org.pos[2];
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 < foodDist) {
        foodDist = d2;
        foodDx = dx;
        foodDy = dy;
        foodDz = dz;
      }
    }
    if (foodDist <= foodRange * foodRange) {
      const d = Math.sqrt(foodDist);
      if (d > 1e-6) {
        inputs[SENSOR_INDEX.foodForward] = clamp((foodDx * forward[0] + foodDy * forward[1] + foodDz * forward[2]) / d, -1, 1);
        inputs[SENSOR_INDEX.foodLateral] = clamp((foodDx * right[0] + foodDy * right[1] + foodDz * right[2]) / d, -1, 1);
        inputs[SENSOR_INDEX.foodVertical] = clamp((foodDx * up[0] + foodDy * up[1] + foodDz * up[2]) / d, -1, 1);
      } else {
        inputs[SENSOR_INDEX.foodForward] = 1;
      }
      inputs[SENSOR_INDEX.foodProximity] = clamp(1 - d / foodRange, 0, 1);
    }

    // Threat / prey sensors. Only computed when the corresponding optional
    // senses are enabled on this organism.
    const wantsThreat = this.anySensorEnabled(org, ['predatorForward', 'predatorLateral', 'predatorVertical', 'predatorProximity']);
    const wantsPrey = this.anySensorEnabled(org, ['preyForward', 'preyLateral', 'preyVertical', 'preyProximity']);
    const organismRange = 10 + 8 * env.clarity;
    if (wantsThreat || wantsPrey) {
      let threatDist = Infinity;
      let threatDx = 0;
      let threatDy = 0;
      let threatDz = 0;
      let preyDist = Infinity;
      let preyDx = 0;
      let preyDy = 0;
      let preyDz = 0;
      for (const other of this.organisms) {
        if (other.id === org.id || !other.alive) continue;
        if (other.speciesId === org.speciesId) continue;
        if (other.genome.morphology.predation >= 0.32 && other.mass > org.mass * 1.06) {
          const dx = other.pos[0] - org.pos[0];
          const dy = other.pos[1] - org.pos[1];
          const dz = other.pos[2] - org.pos[2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < threatDist) {
            threatDist = d2;
            threatDx = dx;
            threatDy = dy;
            threatDz = dz;
          }
        }
        if (wantsPrey && other.mass < org.mass * 1.06) {
          const dx = other.pos[0] - org.pos[0];
          const dy = other.pos[1] - org.pos[1];
          const dz = other.pos[2] - org.pos[2];
          const d2 = dx * dx + dy * dy + dz * dz;
          if (d2 < preyDist) {
            preyDist = d2;
            preyDx = dx;
            preyDy = dy;
            preyDz = dz;
          }
        }
      }
      if (threatDist <= organismRange * organismRange && threatDist > 1e-8) {
        const d = Math.sqrt(threatDist);
        inputs[SENSOR_INDEX.predatorForward] = clamp((threatDx * forward[0] + threatDy * forward[1] + threatDz * forward[2]) / d, -1, 1);
        inputs[SENSOR_INDEX.predatorLateral] = clamp((threatDx * right[0] + threatDy * right[1] + threatDz * right[2]) / d, -1, 1);
        inputs[SENSOR_INDEX.predatorVertical] = clamp((threatDx * up[0] + threatDy * up[1] + threatDz * up[2]) / d, -1, 1);
        inputs[SENSOR_INDEX.predatorProximity] = clamp(1 - d / organismRange, 0, 1);
      }
      if (wantsPrey && preyDist <= organismRange * organismRange && preyDist > 1e-8) {
        const d = Math.sqrt(preyDist);
        inputs[SENSOR_INDEX.preyForward] = clamp((preyDx * forward[0] + preyDy * forward[1] + preyDz * forward[2]) / d, -1, 1);
        inputs[SENSOR_INDEX.preyLateral] = clamp((preyDx * right[0] + preyDy * right[1] + preyDz * right[2]) / d, -1, 1);
        inputs[SENSOR_INDEX.preyVertical] = clamp((preyDx * up[0] + preyDy * up[1] + preyDz * up[2]) / d, -1, 1);
        inputs[SENSOR_INDEX.preyProximity] = clamp(1 - d / organismRange, 0, 1);
      }
    }

    // Flow senses.
    const wantsFlow = this.anySensorEnabled(org, ['currentForward', 'currentLateral', 'currentVertical', 'currentSpeed']);
    if (wantsFlow) {
      const cur = currentAt(org.pos[0], org.pos[1], org.pos[2], env, this.time);
      const speed = Math.hypot(cur[0], cur[1], cur[2]);
      if (speed > 0) {
        inputs[SENSOR_INDEX.currentForward] = clamp((cur[0] * forward[0] + cur[1] * forward[1] + cur[2] * forward[2]) / 1.0, -1, 1);
        inputs[SENSOR_INDEX.currentLateral] = clamp((cur[0] * right[0] + cur[1] * right[1] + cur[2] * right[2]) / 1.0, -1, 1);
        inputs[SENSOR_INDEX.currentVertical] = clamp((cur[0] * up[0] + cur[1] * up[1] + cur[2] * up[2]) / 1.0, -1, 1);
      }
      inputs[SENSOR_INDEX.currentSpeed] = clamp(speed / 1.5, 0, 1);
    }

    // Environment senses.
    if (enabled.light) {
      const depth = Math.max(0, -org.pos[1]);
      inputs[SENSOR_INDEX.light] = clamp(env.light * Math.exp(-depth / (28 + env.clarity * 42)), 0, 1);
    }
    if (enabled.depth) {
      inputs[SENSOR_INDEX.depth] = clamp((Math.max(0, -org.pos[1]) / this.config.world.depth) * 2 - 1, -1, 1);
    }
    if (enabled.temperature) inputs[SENSOR_INDEX.temperature] = clamp((env.temperature / 35) * 2 - 1, -1, 1);
    if (enabled.pressure) {
      const load = Math.max(0, -org.pos[1]) / maxPressureDepth(morph);
      inputs[SENSOR_INDEX.pressure] = clamp(load * 2 - 1, -1, 1);
    }
    if (enabled.oxygen) inputs[SENSOR_INDEX.oxygen] = clamp(env.oxygen * 2 - 1, -1, 1);

    // Proprioception / internal state.
    if (enabled.movement) {
      let best = 0;
      for (const other of this.organisms) {
        if (other.id === org.id) continue;
        const d = dist3(other.pos[0], other.pos[1], other.pos[2], org.pos[0], org.pos[1], org.pos[2]);
        if (d > 8) continue;
        const relSpeed = Math.hypot(other.vel[0] - org.vel[0], other.vel[1] - org.vel[1], other.vel[2] - org.vel[2]);
        const vibe = clamp((relSpeed * 0.4) / (d * 0.35 + 0.8), 0, 1);
        if (vibe > best) best = vibe;
      }
      inputs[SENSOR_INDEX.movement] = best;
    }
    if (enabled.collision) inputs[SENSOR_INDEX.collision] = clamp(org.recentCollision, 0, 1);
    if (enabled.damage) inputs[SENSOR_INDEX.damage] = clamp(org.recentDamage, 0, 1);
    if (enabled.fatigue) inputs[SENSOR_INDEX.fatigue] = clamp(org.fatigue, 0, 1);
    if (enabled.recentMeal) inputs[SENSOR_INDEX.recentMeal] = clamp(org.recentMeal, 0, 1);
    if (enabled.roll) inputs[SENSOR_INDEX.roll] = clamp(org.roll, -1, 1);
  }

  // -------------------------------------------------------------------------
  // Collisions, metabolism, feeding
  // -------------------------------------------------------------------------

  private registerCollision(org: Organism, impact: number, nx = 0): void {
    org.collisions++;
    org.recentCollision = 1;
    org.yawVel += clamp(nx, -1, 1) * Math.min(0.6, impact * 0.35);
    deliverReward(org.brain, -0.28);
    const dmg = Math.min(0.08, impact * 0.03);
    this.applyDamage(org, dmg);
  }

  private applyDamage(org: Organism, amount: number, notify = true): void {
    if (amount <= 0 || !org.alive) return;
    org.health -= amount;
    org.damageTaken += amount;
    org.recentDamage = clamp(Math.max(org.recentDamage, org.recentDamage * 0.5 + amount * 5), 0, 1);
    if (notify) deliverReward(org.brain, -Math.min(1.2, amount * 12));
  }

  private resolveObstacleCollisions(org: Organism): void {
    const bodyR = Math.min(0.6, bodyWidth(org.genome.morphology) * 0.56);
    for (const obs of this.layout.obstacles) {
      const dx = org.pos[0] - obs.x;
      const dy = org.pos[1] - obs.y;
      const dz = org.pos[2] - obs.z;
      const minDist = obs.radius + bodyR;
      const d2 = dx * dx + dy * dy + dz * dz;
      if (d2 >= minDist * minDist) continue;
      const d = Math.sqrt(d2) || 1e-4;
      const nx = d > 1e-3 ? dx / d : 0;
      const ny = d > 1e-3 ? dy / d : 1;
      const nz = d > 1e-3 ? dz / d : 0;
      const push = minDist - d;
      org.pos[0] += nx * push;
      org.pos[1] += ny * push;
      org.pos[2] += nz * push;
      const vn = org.vel[0] * nx + org.vel[1] * ny + org.vel[2] * nz;
      if (vn < 0) {
        const impact = -vn;
        org.vel[0] -= nx * vn * 1.22;
        org.vel[1] -= ny * vn * 1.22;
        org.vel[2] -= nz * vn * 1.22;
        if (impact > 0.4) {
          this.registerCollision(org, impact, nx);
        }
      }
    }
  }

  private metabolize(org: Organism, dt: number, env: EnvironmentConfig, mechanicalCostFactor: number, learningEnabled: boolean): void {
    const m = org.genome.morphology;
    const massFactor = Math.pow(org.mass / 5, 0.75);
    const stress = environmentalStress(m, env);
    const maintenanceStress = 1 + stress.thermal * 0.45 + stress.hypoxia * 0.35 + stress.pollution * 0.3;
    const depth = Math.max(0, -org.pos[1]);
    const pressureLoad = depth / maxPressureDepth(m);
    const pressureCost = 1 + Math.max(0, pressureLoad - 0.8) * 0.8;

    const basal = 0.19 * massFactor * m.metabolicRate * maintenanceStress * pressureCost;
    const mechanical =
      mechanicalCostFactor * massFactor * (0.68 + 0.32 * Math.pow(m.maxSpeed / 2, 2)) * (1 + stress.hypoxia * 0.2);
    const stats = countGenomeStats(org.genome);
    // Neural computation and sensory transduction are real metabolic expenses.
    // Extra neurons get mildly super-linear upkeep, so a large useless brain is
    // an energetic handicap relative to a small effective one.
    const neuralCost =
      0.012 * stats.neurons +
      0.004 * Math.pow(stats.neurons, 1.35) +
      0.0025 * stats.connections +
      0.018 * stats.optionalSensors +
      (learningEnabled ? 0.0004 * stats.connections : 0);
    const cost = (basal + mechanical + neuralCost) * dt;
    org.energy -= cost;
    org.energySpent += cost;
    this.counters.totalEnergySpent += cost;

    let damage = 0;
    if (stress.thermal > 0.62) damage += (stress.thermal - 0.62) * 0.09 * dt;
    if (stress.pollution > 0.1) damage += stress.pollution * 0.036 * dt;
    if (env.oxygen < 0.32) damage += (0.32 - env.oxygen) * 0.2 * dt;
    if (pressureLoad > 1) damage += clamp((pressureLoad - 1) * 1.7, 0, 5) * dt;
    if (damage > 0) this.applyDamage(org, damage);
  }

  private feed(org: Organism, dt: number): void {
    if (org.energy >= org.maxEnergy - 0.01) return;
    const m = org.genome.morphology;
    const biteRate = 11.5 * Math.pow(Math.max(0.5, org.mass / 7), 0.45);
    const reachAllowance = Math.min(0.45, bodyWidth(m) * 0.45);
    for (const patch of this.foods) {
      if (!patch.active || patch.energy <= 0.01) continue;
      const dx = org.pos[0] - patch.pos[0];
      const dy = org.pos[1] - patch.pos[1];
      const dz = org.pos[2] - patch.pos[2];
      const reach = patch.radius + reachAllowance;
      if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
      const need = (org.maxEnergy - org.energy) / m.energyEfficiency;
      const take = Math.min(biteRate * dt, patch.energy, need);
      if (take <= 0) continue;
      patch.energy = Math.max(0, patch.energy - take);
      if (patch.energy <= 0.005) patch.active = false;
      const gain = take * m.energyEfficiency;
      org.energy = Math.min(org.maxEnergy, org.energy + gain);
      org.foodConsumed += take;
      org.foodEnergyConsumed += gain;
      org.recentMeal = Math.min(1, org.recentMeal + 0.35);
      org.lastFoodTime = this.time;
      this.counters.totalFoodConsumed += take;
      this.counters.totalFoodEnergyConsumed += gain;
      deliverReward(org.brain, gain * 0.22);
      if (org.energy >= org.maxEnergy - 0.01) break;
    }
  }

  /** Environmental regeneration factor for a food patch, 0..~1.3. */
  private foodRegenFactor(patch: FoodPatch, env: EnvironmentConfig, algaeMul: number): number {
    const depth = Math.max(0, -patch.pos[1]);
    const tempFactor = clamp(1 - Math.abs(env.temperature - 17) / 28, 0.12, 1);
    const ox = clamp(env.oxygen, 0.15, 1.1);
    switch (patch.kind) {
      case 'phytoplankton': {
        const light = clamp(env.light * Math.exp(-depth / (18 + env.clarity * 30)), 0, 1.2);
        return env.foodAbundance * light * (0.45 + 0.55 * env.clarity) * tempFactor * (1 - 0.78 * env.pollution) * (0.55 + 0.45 * ox);
      }
      case 'algae': {
        const light = clamp(env.light * Math.exp(-depth / (14 + env.clarity * 23)), 0, 1.2);
        return env.foodAbundance * light * tempFactor * (1 - 0.7 * env.pollution) * (0.45 + 0.55 * ox) * algaeMul;
      }
      case 'zooplankton':
        // Secondary production is partly supported by detritus and does not
        // vanish entirely when light is absent, unlike photosynthesis.
        return env.foodAbundance * tempFactor * (0.55 + 0.45 * ox) * (1 - 0.5 * env.pollution) * 0.72;
      case 'carrion':
      default:
        return 0;
    }
  }

  private regenerateFood(dt: number, env: EnvironmentConfig): void {
    const algaeMul = this.getAlgaeMultiplier();
    for (const patch of this.foods) {
      patch.age += dt;
      if (patch.decayRate > 0 && patch.energy > 0) {
        patch.energy = Math.max(0, patch.energy - patch.decayRate * patch.maxEnergy * dt);
      }
      if (patch.regenRate > 0 && patch.energy < patch.maxEnergy) {
        const factor = this.foodRegenFactor(patch, env, algaeMul);
        if (factor > 0) {
          patch.energy = Math.min(patch.maxEnergy, patch.energy + patch.maxEnergy * patch.regenRate * factor * dt);
        }
      }
      patch.active = patch.energy > 0.01;
    }
  }

  // -------------------------------------------------------------------------
  // Predation and threat tracking
  // -------------------------------------------------------------------------

  private handlePredatorPrey(dt: number): void {
    const list = this.organisms.slice();
    // 1. Close-encounter tracking for anti-predator behaviour metrics.
    for (const org of list) {
      if (!org.alive) continue;
      let near = false;
      let farther = false;
      for (const other of list) {
        if (other.id === org.id || !other.alive || other.speciesId === org.speciesId) continue;
        if (other.genome.morphology.predation < 0.32 || other.mass <= org.mass * 1.04) continue;
        const d = dist3(other.pos[0], other.pos[1], other.pos[2], org.pos[0], org.pos[1], org.pos[2]);
        if (d <= 6) near = true;
        if (d <= 8.5) farther = true;
      }
      if (near && !org.threatActive) {
        org.threatActive = true;
        org.threatTimer = 0;
        org.predatorEncounters++;
        this.counters.totalEncounters++;
      } else if (org.threatActive) {
        org.threatTimer += dt;
        if (!farther && org.threatTimer >= 0.8) {
          org.threatActive = false;
          org.predatorEscapes++;
          this.counters.totalEscapes++;
        } else if (org.threatTimer > 40) {
          // A very long pursuit is still unresolved; reset the encounter flag
          // so the next close approach counts as a fresh encounter.
          org.threatActive = near;
          org.threatTimer = 0;
        }
      }
    }

    // 2. Predation attempts. Contact alone is not enough: a predator must have
    //    evolved predatory apparatus AND be emitting a neural burst command.
    for (const a of list) {
      if (!a.alive) continue;
      const ma = a.genome.morphology;
      if (ma.predation < 0.32) continue;
      if (a.attackCooldown > 0) continue;
      if (a.muscle.burst < 0.14) continue;
      for (const b of list) {
        if (b.id === a.id || !b.alive) continue;
        if (b.speciesId === a.speciesId) continue;
        if (b.mass >= a.mass * 1.15) continue;
        const reach = 0.3 * (ma.length + b.genome.morphology.length) + 0.88 * (bodyWidth(ma) + bodyWidth(b.genome.morphology));
        const d = dist3(a.pos[0], a.pos[1], a.pos[2], b.pos[0], b.pos[1], b.pos[2]);
        if (d > reach) continue;
        a.attackCooldown = 2.4;
        a.huntAttempts++;
        this.counters.totalHuntAttempts++;
        const mb = b.genome.morphology;
        const sizeEdge = clamp((a.mass - b.mass) / a.mass, 0, 0.5);
        const burstEdge = clamp(a.muscle.burst - b.muscle.burst, -0.6, 0.6);
        const successChance = clamp(
          0.1 +
            0.4 * ma.predation +
            0.22 * a.muscle.burst +
            0.18 * burstEdge +
            0.12 * sizeEdge -
            0.34 * mb.camouflage -
            0.3 * mb.armour -
            (b.health < 0.4 ? 0.1 : 0),
          0.03,
          0.92,
        );
        const roll = this.rng.next();
        if (roll < successChance) {
          a.kills++;
          this.counters.totalKills++;
          a.attackCooldown = 4.5;
          const gain = clamp(b.mass * 1.55 + Math.max(0, b.energy) * 0.22, 8, 55);
          a.energy = Math.min(a.maxEnergy, a.energy + gain);
          // The neural burst that produced the lunge is reinforced.
          deliverReward(a.brain, 1.35);
          this.killOrganism(b, 'predation');
        } else {
          // A missed lunge costs the attacker time and a small negative reward.
          deliverReward(a.brain, -0.28);
        }
        break; // one attempt per step
      }
    }
  }

  // -------------------------------------------------------------------------
  // Reproduction, species and death
  // -------------------------------------------------------------------------

  private isCloseKin(a: Organism, b: Organism): boolean {
    if (a.parentIds.includes(b.id) || b.parentIds.includes(a.id)) return true;
    for (const pid of a.parentIds) if (b.parentIds.includes(pid)) return true;
    return false;
  }

  private findMate(parent: Organism, effectiveThreshold: number): Organism | null {
    let best: Organism | null = null;
    let bestScore = -Infinity;
    for (const other of this.organisms) {
      if (other.id === parent.id || !other.alive) continue;
      if (other.speciesId !== parent.speciesId) continue;
      if (other.age < this.config.population.maturityAge * 0.85) continue;
      if (other.energy < effectiveThreshold * 0.5 || other.health < 0.25) continue;
      if (other.reproductionCooldown > this.config.population.reproductionCooldown * 0.35) continue;
      if (this.isCloseKin(parent, other)) continue;
      if (dist3(parent.pos[0], parent.pos[1], parent.pos[2], other.pos[0], other.pos[1], other.pos[2]) > 12) continue;
      const score = other.fitness;
      if (score > bestScore) {
        bestScore = score;
        best = other;
      }
    }
    return best;
  }

  private handleReproduction(): void {
    const popCfg = this.config.population;
    if (this.organisms.length >= popCfg.carryingCapacity) return;
    // Species population counts for rare-lineage protection.
    const counts = new Map<number, number>();
    for (const o of this.organisms) counts.set(o.speciesId, (counts.get(o.speciesId) ?? 0) + 1);
    const livingSpecies = counts.size;
    const expected = this.organisms.length / Math.max(1, livingSpecies);

    const candidates = this.organisms
      .filter((o) => o.alive)
      .sort((a, b) => b.fitness + b.age * 0.0001 - (a.fitness + a.age * 0.0001));
    const newBirths: Organism[] = [];

    for (const parent of candidates) {
      if (this.organisms.length + newBirths.length >= popCfg.carryingCapacity) break;
      if (!parent.alive || parent.health < 0.25 || parent.energy <= 0) continue;
      if (parent.age < popCfg.maturityAge || parent.reproductionCooldown > 0) continue;

      const spCount = counts.get(parent.speciesId) ?? 1;
      let threshold = popCfg.reproductionThreshold;
      // Rare-lineage protection: underrepresented species need slightly less
      // reserve to breed; overrepresented species need a little more. This
      // slows competitive exclusion without guaranteeing survival.
      if (spCount < expected * 0.65) threshold -= 5;
      else if (spCount > expected * 1.55) threshold += 6;
      threshold = clamp(threshold, 30, 190);
      if (parent.energy < threshold) continue;

      // Fitness-based selection gate. Small, rare species are exempt so that a
      // single lineage cannot be eliminated by a small-sample median.
      const median = this.speciesMedian.get(parent.speciesId) ?? 0;
      if (spCount >= 6 && parent.fitness < median) continue;

      const mate = this.findMate(parent, threshold);
      const sexual = !!mate && this.rng.chance(0.82);
      const mateOrg = sexual ? mate : null;
      const evo = this.config.evolution;
      const mutationParams = {
        mutationRate: evo.mutationRate,
        structuralMutationRate: evo.structuralMutationRate,
        weightMutationPower: evo.weightMutationPower,
      };

      let childGenome: Genome;
      let notes: string[];
      const inherited = new Map<number, number>();
      if (mateOrg) {
        const childGenomeId = this.nextGenomeId++;
        const fitterIsParent = parent.fitness >= mateOrg.fitness;
        const crossed = crossoverGenomes(parent.genome, mateOrg.genome, fitterIsParent, this.rng, childGenomeId);
        const mutated = mutateGenome(crossed, this.rng, mutationParams, this.innovation);
        childGenome = mutated.genome;
        notes = [`Crossover: #${parent.id} × #${mateOrg.id}`, ...mutated.notes];
        if (evo.learningMode !== 'off' && evo.inheritanceMode === 'lamarckian') {
          const aMap = new Map(parent.genome.connections.map((c) => [c.innovation, c.learned]));
          const bMap = new Map(mateOrg.genome.connections.map((c) => [c.innovation, c.learned]));
          for (const con of childGenome.connections) {
            const avg = ((aMap.get(con.innovation) ?? 0) + (bMap.get(con.innovation) ?? 0)) * 0.5;
            inherited.set(con.innovation, avg * 0.35);
          }
        }
      } else {
        const childGenomeId = this.nextGenomeId++;
        const mutated = mutateGenome(parent.genome, this.rng, mutationParams, this.innovation);
        childGenome = mutated.genome;
        notes = mutated.notes;
        if (evo.learningMode !== 'off' && evo.inheritanceMode === 'lamarckian') {
          for (const con of parent.genome.connections) inherited.set(con.innovation, con.learned * 0.35);
        }
      }
      applyLearnedOffsets(childGenome, inherited);

      // Reproductive energetics. The offspring's starting reserve is drawn
      // from its parents' reserves; gamete / provisioning losses are real costs.
      let parentCost: number;
      let offspringEnergy: number;
      if (mateOrg) {
        parentCost = threshold * 0.28;
        const mateCost = threshold * 0.16;
        offspringEnergy = threshold * 0.45;
        parent.energy -= parentCost;
        parent.energySpent += parentCost;
        mateOrg.energy -= mateCost;
        mateOrg.energySpent += mateCost;
        this.counters.totalEnergySpent += parentCost + mateCost;
        mateOrg.reproductionCooldown = Math.max(mateOrg.reproductionCooldown, popCfg.reproductionCooldown * 0.55);
        mateOrg.offspringCount++;
      } else {
        parentCost = threshold * 0.46;
        offspringEnergy = threshold * 0.45;
        parent.energy -= parentCost;
        parent.energySpent += parentCost;
        this.counters.totalEnergySpent += parentCost;
      }
      parent.reproductionCooldown = popCfg.reproductionCooldown;
      parent.offspringCount++;
      this.counters.births++;
      this.counters.totalMutations++;

      const pos = this.findOpenSpotNear(parent.pos, 0.45, 1.3);
      const child = this.buildOrganism({
        genome: childGenome,
        speciesId: 0,
        generation: parent.generation + 1,
        parentIds: mateOrg ? [parent.id, mateOrg.id] : [parent.id],
        mutationHistory: notes.slice(0, 8),
        pos,
        energyAbsolute: offspringEnergy,
        parentSpeciesId: parent.speciesId,
      });
      child.genomeId = childGenome.id;
      parent.childIds.push(child.id);
      if (mateOrg) mateOrg.childIds.push(child.id);
      if (child.generation > this.maxGeneration) this.maxGeneration = child.generation;

      newBirths.push(child);
      this.addLineage(child);
      this.assignBirthSpecies(parent, child);
      counts.set(child.speciesId, (counts.get(child.speciesId) ?? 0) + 1);
    }

    if (newBirths.length > 127) newBirths.length = 127; // safety, pop cap is far lower
    for (const child of newBirths) this.organisms.push(child);
  }

  private assignBirthSpecies(parent: Organism, child: Organism): void {
    const evo = this.config.evolution;
    const parentSpecies = this.species.get(parent.speciesId);
    const rep = this.speciesReps.get(parent.speciesId);
    if (!parentSpecies || !rep || parentSpecies.extinct) {
      child.speciesId = parent.speciesId;
      return;
    }
    if (!evo.speciationEnabled) {
      child.speciesId = parent.speciesId;
      parentSpecies.totalBirths++;
      return;
    }
    const d = compatibilityDistance(child.genome, rep);
    if (d > evo.compatibilityThreshold) {
      let livingCount = 0;
      for (const rec of this.species.values()) if (!rec.extinct) livingCount++;
      const canBud = livingCount < MAX_LIVING_SPECIES;
      if (canBud) {
        const rec = this.createSpeciesRecord(child, parent.speciesId, true);
        child.speciesId = rec.id;
        rec.totalBirths = 1;
        this.logEvent(
          'speciation',
          'good',
          `New species ${rec.name} budded from ${parentSpecies.name} (compatibility distance ${d.toFixed(2)} > ${evo.compatibilityThreshold.toFixed(2)}). Founder #${child.id}, generation ${child.generation}.`,
        );
        return;
      }
    }
    child.speciesId = parent.speciesId;
    parentSpecies.totalBirths++;
  }

  private updateLivingGeneration(): void {
    let gen = 0;
    for (const org of this.organisms) if (org.alive && org.generation > gen) gen = org.generation;
    this.generation = gen;
  }

  private handleDeaths(dt: number, env: EnvironmentConfig): void {
    const list = this.organisms.slice();
    for (const org of list) {
      if (!org.alive) continue;
      if (org.age >= org.maxAge) {
        this.killOrganism(org, 'age');
        continue;
      }
      if (org.energy <= 0) {
        org.health -= 0.055 * dt;
        if (org.health <= 0 || org.energy <= -8) {
          this.killOrganism(org, 'starvation');
          continue;
        }
      }
      if (org.health <= 0) {
        this.killOrganism(org, this.inferDeathCause(org, env));
      }
    }
  }

  private inferDeathCause(org: Organism, env: EnvironmentConfig): DeathCause {
    const m = org.genome.morphology;
    const depth = Math.max(0, -org.pos[1]);
    if (depth > maxPressureDepth(m)) return 'pressure';
    const stress = environmentalStress(m, env);
    if (stress.pollution > 0.12 && env.pollution > 0.12) return 'pollution';
    if (stress.thermal > 0.62) return 'temperature';
    if (org.energy <= 0) return 'starvation';
    return 'unknown';
  }

  private killOrganism(org: Organism, cause: DeathCause): void {
    if (!org.alive) return;
    org.alive = false;
    org.deathCause = cause;
    org.deathTime = this.time;
    this.counters.deaths++;
    const idx = this.organisms.indexOf(org);
    if (idx >= 0) this.organisms.splice(idx, 1);

    // Carrion returns part of the body's energy to the patch food chain.
    if (this.foods.length < MAX_FOOD_PATCHES) {
      const energy = clamp(Math.max(0, org.energy) * 0.25 + org.mass * 2.2, 6, 65);
      const patch = this.makeFoodPatch('carrion', [org.pos[0], org.pos[1], org.pos[2]], energy);
      patch.age = 0;
      this.foods.push(patch);
    }

    // Species extinction check.
    const rec = this.species.get(org.speciesId);
    if (rec) {
      let remaining = 0;
      for (const o of this.organisms) if (o.speciesId === rec.id) remaining++;
      if (remaining === 0 && !rec.extinct) {
        rec.extinct = true;
        rec.extinctTime = this.time;
        rec.extinctGeneration = this.generation;
        rec.population = 0;
        this.counters.extinctions++;
        const noteworthy = rec.peakPopulation >= 3 || rec.totalBirths >= 3 || rec.id === this.organisms[0]?.speciesId;
        if (noteworthy) {
          this.logEvent(
            'extinction',
            rec.peakPopulation >= 10 ? 'critical' : 'warn',
            `${rec.name} went extinct in generation ${this.maxGeneration} (peak population ${rec.peakPopulation}, originated generation ${rec.originGeneration}). Last member #${org.id}; cause: ${cause}.`,
          );
        }
      }
    }

    // If this was the final living organism, record a single critical event.
    if (this.organisms.length === 0) {
      this.logEvent('extinction', 'critical', `Population extinction: no living organisms remain (${cause}, last organism #${org.id}). The ecosystem can be re-seeded with primitive founders.`);
    }

    if (this.selectedId === org.id) {
      this.selectedId = null;
      this.viewAncestorId = null;
      this.ensureSelection();
    }
    if (this.compareOrganismId === org.id) this.compareOrganismId = null;
  }

  // -------------------------------------------------------------------------
  // Adaptive environment (performance-driven, never generation-driven)
  // -------------------------------------------------------------------------

  private updateAdaptive(): void {
    const ad = this.adaptive;
    if (!ad.enabled) return;
    const interval = clamp(ad.interval, 10, 300);
    const last = ad.lastAssessmentTime ?? 0;
    if (this.time < last + interval) return;
    const window = this.history.filter((s) => s.time > last + 1e-6);
    if (window.length < 2) {
      ad.lastAssessmentTime = this.time;
      return;
    }
    const n = window.length;
    let meanEnergy = 0;
    let meanSpeed = 0;
    let meanPop = 0;
    for (const s of window) {
      meanEnergy += s.avgEnergy;
      meanSpeed += s.avgSpeed;
      meanPop += s.population;
    }
    meanEnergy /= n;
    meanSpeed /= n;
    meanPop /= n;
    const birthsInWindow = Math.max(0, window[n - 1].births - window[0].births);
    const cap = this.config.population.carryingCapacity;

    ad.lastAssessmentTime = this.time;
    ad.lastWindowMeanEnergy = meanEnergy;
    ad.lastWindowMeanSpeed = meanSpeed;

    const env = this.config.environment;
    if (meanEnergy > 0.66 && meanPop >= cap * 0.72 && birthsInWindow >= Math.max(4, meanPop * 0.06)) {
      env.foodAbundance = clamp(env.foodAbundance * 0.93, 0.22, 2.2);
      ad.difficulty += 0.6;
      ad.note = `Well-fed, crowded population: food abundance lowered to ${env.foodAbundance.toFixed(2)}×.`;
      this.logEvent('adaptive', 'warn', `Adaptive assessment: mean energy ${(meanEnergy * 100).toFixed(0)}% and population ${Math.round(meanPop)} near capacity (${cap}) with ${birthsInWindow} births. Food abundance lowered to ${env.foodAbundance.toFixed(2)}×.`);
    } else if (meanSpeed > 0.52 && meanEnergy > 0.42 && birthsInWindow >= 3) {
      env.currentSpeed = clamp(env.currentSpeed + 0.05, 0, 1.15);
      ad.difficulty += 0.5;
      ad.note = `Effective swimmers (mean ${meanSpeed.toFixed(2)} m/s): current raised to ${env.currentSpeed.toFixed(2)} m/s.`;
      this.logEvent('adaptive', 'warn', `Adaptive assessment: population averaged ${meanSpeed.toFixed(2)} m/s with ${(meanEnergy * 100).toFixed(0)}% mean energy. Current speed raised to ${env.currentSpeed.toFixed(2)} m/s.`);
    } else if (meanEnergy < 0.28 || meanPop < cap * 0.4) {
      env.foodAbundance = clamp(env.foodAbundance * 1.06, 0.2, 2.2);
      env.currentSpeed = Math.max(0.04, env.currentSpeed * 0.93);
      ad.difficulty = Math.max(0, ad.difficulty - 0.3);
      ad.note = `Population stressed: food raised to ${env.foodAbundance.toFixed(2)}× and current eased to ${env.currentSpeed.toFixed(2)} m/s.`;
      this.logEvent('adaptive', 'info', `Adaptive assessment: population stressed (mean energy ${(meanEnergy * 100).toFixed(0)}%, mean population ${Math.round(meanPop)}/${cap}). Conditions eased: food ${env.foodAbundance.toFixed(2)}×, current ${env.currentSpeed.toFixed(2)} m/s.`);
    } else {
      ad.note = 'Assessment: conditions within target range; no adjustment made this interval.';
      this.logEvent('adaptive', 'info', `Adaptive assessment: no adjustment (mean energy ${(meanEnergy * 100).toFixed(0)}%, mean speed ${meanSpeed.toFixed(2)} m/s, mean population ${Math.round(meanPop)}).`);
    }
  }

  // -------------------------------------------------------------------------
  // Species metrics and statistics
  // -------------------------------------------------------------------------

  private refreshSpeciesMetrics(): void {
    const counts = new Map<number, number>();
    const firstBySpecies = new Map<number, Organism>();
    this.speciesMetrics.clear();
    this.speciesMedian.clear();
    this.speciesTraitAvgs.clear();

    interface Aggregate {
      n: number;
      sumFitness: number;
      bestFitness: number;
      sumNeurons: number;
      sumConnections: number;
      sumSensors: number;
      sumSpeed: number;
      sumMass: number;
      sumLength: number;
      sumAppendages: number;
      sumPredation: number;
      sumEnergy: number;
      divSum: number;
      traitSums: Record<string, number>;
    }
    const aggs = new Map<number, Aggregate>();
    const traitKeys = [
      'length',
      'widthRatio',
      'flexibility',
      'appendageCount',
      'tailSize',
      'finSize',
      'undulation',
      'maxSpeed',
      'energyEfficiency',
      'metabolicRate',
      'buoyancy',
      'temperatureTolerance',
      'pressureTolerance',
      'armour',
      'camouflage',
      'predation',
    ];
    for (const rec of this.species.values()) {
      aggs.set(rec.id, {
        n: 0,
        sumFitness: 0,
        bestFitness: 0,
        sumNeurons: 0,
        sumConnections: 0,
        sumSensors: 0,
        sumSpeed: 0,
        sumMass: 0,
        sumLength: 0,
        sumAppendages: 0,
        sumPredation: 0,
        sumEnergy: 0,
        divSum: 0,
        traitSums: Object.fromEntries(traitKeys.map((k) => [k, 0])),
      });
    }
    const fitnessBySpecies = new Map<number, number[]>();

    for (const org of this.organisms) {
      counts.set(org.speciesId, (counts.get(org.speciesId) ?? 0) + 1);
      const agg = aggs.get(org.speciesId);
      if (!agg) continue;
      let first = firstBySpecies.get(org.speciesId);
      if (!first) {
        first = org;
        firstBySpecies.set(org.speciesId, org);
      }
      const stats = countGenomeStats(org.genome);
      const m = org.genome.morphology;
      agg.n++;
      agg.sumFitness += org.fitness;
      if (org.fitness > agg.bestFitness) agg.bestFitness = org.fitness;
      agg.sumNeurons += stats.neurons;
      agg.sumConnections += stats.enabledConnections;
      agg.sumSensors += stats.sensors;
      agg.sumSpeed += Math.hypot(org.vel[0], org.vel[1], org.vel[2]);
      agg.sumMass += org.mass;
      agg.sumLength += m.length;
      agg.sumAppendages += m.appendageCount;
      agg.sumPredation += m.predation;
      agg.sumEnergy += clamp(org.energy / org.maxEnergy, 0, 1);
      agg.divSum += morphologyDistance(org.genome, first.genome);
      for (const k of traitKeys) {
        agg.traitSums[k] += k === 'appendageCount' ? m.appendageCount : (m as unknown as Record<string, number>)[k] ?? 0;
      }
      let fits = fitnessBySpecies.get(org.speciesId);
      if (!fits) {
        fits = [];
        fitnessBySpecies.set(org.speciesId, fits);
      }
      fits.push(org.fitness);
    }

    for (const rec of this.species.values()) {
      const agg = aggs.get(rec.id)!;
      const n = agg.n;
      rec.population = n;
      if (n > rec.peakPopulation) rec.peakPopulation = n;
      const avgPredation = n > 0 ? agg.sumPredation / n : 0;
      const metrics: SpeciesMetrics = {
        population: n,
        bestFitness: n > 0 ? agg.bestFitness : 0,
        avgFitness: n > 0 ? agg.sumFitness / n : 0,
        avgNeurons: n > 0 ? agg.sumNeurons / n : 0,
        avgConnections: n > 0 ? agg.sumConnections / n : 0,
        avgSensors: n > 0 ? agg.sumSensors / n : 0,
        avgSpeed: n > 0 ? agg.sumSpeed / n : 0,
        avgMass: n > 0 ? agg.sumMass / n : 0,
        avgLength: n > 0 ? agg.sumLength / n : 0,
        avgAppendages: n > 0 ? agg.sumAppendages / n : 0,
        avgPredation,
        avgEnergy: n > 0 ? agg.sumEnergy / n : 0,
        diversity: n > 1 ? agg.divSum / n : 0,
        role: n === 0 ? 'prey' : avgPredation >= 0.4 ? 'predator' : avgPredation <= 0.18 ? 'prey' : 'mixed',
      };
      this.speciesMetrics.set(rec.id, metrics);
      const traits: Record<string, number> = {};
      for (const k of traitKeys) traits[k] = n > 0 ? agg.traitSums[k] / n : 0;
      this.speciesTraitAvgs.set(rec.id, traits);
      const fits = fitnessBySpecies.get(rec.id) ?? [];
      fits.sort((a, b) => a - b);
      this.speciesMedian.set(rec.id, fits.length > 0 ? fits[Math.floor(fits.length / 2)] : 0);
    }
  }

  buildSpeciesSummaries(): SpeciesSummary[] {
    const out: SpeciesSummary[] = [];
    for (const rec of this.species.values()) {
      const metrics = this.speciesMetrics.get(rec.id) ?? {
        population: 0,
        bestFitness: 0,
        avgFitness: 0,
        avgNeurons: 0,
        avgConnections: 0,
        avgSensors: 0,
        avgSpeed: 0,
        avgMass: 0,
        avgLength: 0,
        avgAppendages: 0,
        avgPredation: 0,
        avgEnergy: 0,
        diversity: 0,
        role: 'prey' as const,
      };
      out.push({ ...rec, ...metrics, traits: { ...(this.speciesTraitAvgs.get(rec.id) ?? {}) } });
    }
    out.sort((a, b) => {
      if (a.extinct !== b.extinct) return a.extinct ? 1 : -1;
      if (b.population !== a.population) return b.population - a.population;
      return a.id - b.id;
    });
    return out;
  }

  private computeGeneticDiversity(): number {
    const orgs = this.organisms;
    if (orgs.length < 2) return 0;
    const sample: Organism[] = [];
    const step = Math.max(1, Math.floor(orgs.length / 14));
    for (let i = 0; i < orgs.length && sample.length < 14; i += step) sample.push(orgs[i]);
    let sum = 0;
    let pairs = 0;
    for (let i = 0; i < sample.length; i++) {
      for (let j = i + 1; j < sample.length && pairs < 30; j += 1) {
        sum += compatibilityDistance(sample[i].genome, sample[j].genome);
        pairs++;
      }
    }
    if (pairs === 0) return 0;
    return clamp(sum / pairs / 2.5, 0, 1);
  }

  getLiveSummary(): LiveSummary {
    const orgs = this.organisms;
    const n = orgs.length;
    let predators = 0;
    let sumEnergy = 0;
    let sumAge = 0;
    let sumSpeed = 0;
    let maxSpeed = 0;
    let sumNeurons = 0;
    let maxNeurons = 1;
    let sumConnections = 0;
    let sumFitness = 0;
    let maxFitness = 0;
    for (const org of orgs) {
      if (org.genome.morphology.predation >= 0.35) predators++;
      sumEnergy += clamp(org.energy / org.maxEnergy, 0, 1);
      sumAge += org.age;
      const sp = Math.hypot(org.vel[0], org.vel[1], org.vel[2]);
      sumSpeed += sp;
      if (sp > maxSpeed) maxSpeed = sp;
      const stats = countGenomeStats(org.genome);
      sumNeurons += stats.neurons;
      if (stats.neurons > maxNeurons) maxNeurons = stats.neurons;
      sumConnections += stats.connections;
      sumFitness += org.fitness;
      if (org.fitness > maxFitness) maxFitness = org.fitness;
    }
    let speciesCount = 0;
    let livingSpecies = 0;
    for (const rec of this.species.values()) {
      if (rec.population > 0) {
        speciesCount++;
        livingSpecies++;
      }
    }
    const extinctSpecies = this.species.size - livingSpecies;
    let foodStock = 0;
    let foodCapacity = 0;
    let foodPatches = 0;
    for (const f of this.foods) {
      foodCapacity += f.maxEnergy;
      if (f.energy > 0.01) {
        foodStock += f.energy;
        foodPatches++;
      }
    }
    const env = this.config.environment;
    const c = this.counters;
    const activeEvents: ActiveEventSummary[] = this.activeEvents.map((ev) => ({
      id: ev.instanceId,
      kind: ev.kind,
      label: ev.label,
      startTime: ev.startTime,
      endTime: ev.endTime,
      remaining: Math.max(0, ev.endTime - this.time),
    }));
    return {
      time: this.time,
      tick: this.tick,
      generation: this.generation,
      maxGeneration: this.maxGeneration,
      population: n,
      births: c.births,
      deaths: c.deaths,
      predators,
      prey: n - predators,
      speciesCount,
      livingSpecies,
      extinctSpecies,
      speciesEver: c.speciesEver,
      foodStock,
      foodCapacity,
      foodPatches,
      avgEnergy: n > 0 ? sumEnergy / n : 0,
      avgAge: n > 0 ? sumAge / n : 0,
      avgSpeed: n > 0 ? sumSpeed / n : 0,
      maxSpeed,
      avgNeurons: n > 0 ? sumNeurons / n : 0,
      maxNeurons: n > 0 ? maxNeurons : 0,
      avgConnections: n > 0 ? sumConnections / n : 0,
      geneticDiversity: this.computeGeneticDiversity(),
      mutationFrequency: c.births > 0 ? c.totalMutations / c.births : 0,
      speciations: c.speciations,
      extinctionRate: c.speciesEver > 0 ? c.extinctions / c.speciesEver : 0,
      totalFoodConsumed: c.totalFoodConsumed,
      huntingSuccess: c.totalHuntAttempts > 0 ? c.totalKills / c.totalHuntAttempts : 0,
      escapes: c.totalEscapes,
      energyEfficiency: c.totalFoodEnergyConsumed / Math.max(1, c.totalEnergySpent),
      avgFitness: n > 0 ? sumFitness / n : 0,
      maxFitness,
      environment: { ...this.getLiveEnvironment() },
      activeEvents,
      adaptive: {
        enabled: this.adaptive.enabled,
        difficulty: this.adaptive.difficulty,
        lastAssessmentTime: this.adaptive.lastAssessmentTime,
        note: this.adaptive.note,
      },
    };
  }

  private recordSample(): void {
    this.refreshSpeciesMetrics();
    const live = this.getLiveSummary();
    const orgs = this.organisms;
    let sumDistance = 0;
    let sumMass = 0;
    let sumPredation = 0;
    for (const o of orgs) {
      sumDistance += o.distanceTravelled;
      sumMass += o.mass;
      sumPredation += o.genome.morphology.predation;
    }
    const n = orgs.length;
    const c = this.counters;
    const populations: Record<number, number> = {};
    for (const rec of this.species.values()) if (rec.population > 0) populations[rec.id] = rec.population;
    const sample: StatsSample = {
      time: this.time,
      generation: this.generation,
      population: n,
      births: c.births,
      deaths: c.deaths,
      predators: live.predators,
      prey: live.prey,
      speciesCount: live.speciesCount,
      extinctSpecies: live.extinctSpecies,
      avgNeurons: live.avgNeurons,
      maxNeurons: live.maxNeurons,
      avgConnections: live.avgConnections,
      geneticDiversity: live.geneticDiversity,
      mutationFrequency: live.mutationFrequency,
      speciations: c.speciations,
      extinctionRate: live.extinctionRate,
      avgSpeed: live.avgSpeed,
      maxSpeed: live.maxSpeed,
      avgDistance: n > 0 ? sumDistance / n : 0,
      foodConsumed: c.totalFoodConsumed,
      foodEfficiency: c.totalFoodEnergyConsumed / Math.max(1, this.time),
      escapes: c.totalEscapes,
      huntingSuccess: live.huntingSuccess,
      avgFitness: live.avgFitness,
      maxFitness: live.maxFitness,
      energyEfficiency: live.energyEfficiency,
      avgEnergy: live.avgEnergy,
      foodStock: live.foodStock,
      avgMass: n > 0 ? sumMass / n : 0,
      avgPredation: n > 0 ? sumPredation / n : 0,
      speciesPopulations: populations,
    };
    this.lastStats = sample;
    // Only append if this time is ahead of the last sample (guards manual calls).
    const last = this.history[this.history.length - 1];
    if (!last || sample.time > last.time + 1e-6) {
      this.history.push(sample);
      if (this.history.length > MAX_HISTORY_SAMPLES) this.history.splice(0, this.history.length - MAX_HISTORY_SAMPLES);
    }
    this.lastSampleTime = this.time;
    this.statsVersion++;
  }

  // -------------------------------------------------------------------------
  // Selection, inspection and snapshots
  // -------------------------------------------------------------------------

  ensureSelection(): void {
    let selected = this.selectedId !== null ? this.organisms.find((o) => o.id === this.selectedId && o.alive) : undefined;
    if (!selected) {
      let best: Organism | null = null;
      for (const o of this.organisms) {
        if (!best || o.fitness > best.fitness || (o.fitness === best.fitness && o.id < best.id)) best = o;
      }
      this.selectedId = best ? best.id : null;
      selected = best ?? undefined;
      this.viewAncestorId = null;
    }
    if (this.viewAncestorId !== null && this.viewAncestorId !== this.selectedId && !this.lineages.has(this.viewAncestorId)) {
      this.viewAncestorId = null;
    }
    if (this.compareOrganismId !== null) {
      const exists = this.organisms.some((o) => o.id === this.compareOrganismId && o.alive);
      if (!exists) this.compareOrganismId = null;
    }
  }

  selectOrganism(id: number | null): void {
    if (id === null) {
      this.selectedId = null;
      this.viewAncestorId = null;
      this.compareOrganismId = null;
      return;
    }
    if (this.organisms.some((o) => o.id === id && o.alive)) {
      if (this.selectedId !== id) {
        this.viewAncestorId = null;
        if (this.compareOrganismId === id) this.compareOrganismId = null;
      }
      this.selectedId = id;
    }
  }

  viewAncestor(organismId: number | null): void {
    if (organismId === null || organismId === this.selectedId) {
      this.viewAncestorId = null;
      return;
    }
    if (this.lineages.has(organismId)) this.viewAncestorId = organismId;
  }

  compareOrganism(id: number | null): void {
    if (id === null || id === this.selectedId) {
      this.compareOrganismId = null;
      return;
    }
    if (this.organisms.some((o) => o.id === id && o.alive)) this.compareOrganismId = id;
  }

  private buildLiveNetwork(org: Organism, viewId: number | null): NetworkDetails {
    if (viewId !== null && viewId !== org.id) {
      const rec = this.lineages.get(viewId);
      if (rec) {
        const rt = createRuntime(rec.genome);
        evaluateNetwork(rec.genome, rt, FIXED_DT, false);
        // No live sensors for a preserved ancestor snapshot: only intrinsic
        // biases/output weights shape its resting signals.
        const synth = {
          id: rec.organismId,
          genomeId: rec.genomeId,
          generation: rec.generation,
          speciesId: rec.speciesId,
          brain: rt,
          mutationHistory: rec.mutationHistory,
          genome: rec.genome,
        } as unknown as Organism;
        const details = buildNetworkDetails(synth, true);
        const sp = this.species.get(rec.speciesId);
        details.speciesId = rec.speciesId;
        details.speciesName = sp?.name ?? `Species ${rec.speciesId}`;
        details.speciesColor = sp?.color ?? '#7fe3d0';
        details.mutationCount = rec.genome.mutationCount;
        return details;
      }
    }
    const details = buildNetworkDetails(org, false);
    const sp = this.species.get(org.speciesId);
    details.speciesName = sp?.name ?? `Species ${org.speciesId}`;
    details.speciesColor = sp?.color ?? '#7fe3d0';
    return details;
  }

  private collectAncestors(org: Organism, max = 10): AncestorSummary[] {
    const out: AncestorSummary[] = [];
    const seen = new Set<number>([org.id]);
    let currentIds: number[] = org.parentIds.slice(0, 1);
    while (currentIds.length > 0 && out.length < max) {
      const pid = currentIds[0];
      if (seen.has(pid)) break;
      seen.add(pid);
      const rec = this.lineages.get(pid);
      if (!rec) break;
      const stats = countGenomeStats(rec.genome);
      const sp = this.species.get(rec.speciesId);
      out.push({
        organismId: rec.organismId,
        generation: rec.generation,
        speciesId: rec.speciesId,
        speciesName: sp?.name ?? `Species ${rec.speciesId}`,
        speciesColor: sp?.color ?? '#7fe3d0',
        neuronCount: stats.neurons,
        connectionCount: stats.enabledConnections,
        sensorCount: stats.sensors,
        mutationCount: rec.genome.mutationCount,
        birthTime: rec.birthTime,
        mutationHistory: rec.mutationHistory.slice(),
      });
      currentIds = rec.parentIds.slice(0, 1);
    }
    return out;
  }

  private buildSelectedDetails(org: Organism): SelectedDetails {
    const env = this.getEffectiveEnvironment();
    const m = org.genome.morphology;
    const stats = countGenomeStats(org.genome);
    const sp = this.species.get(org.speciesId);
    const speed = Math.hypot(org.vel[0], org.vel[1], org.vel[2]);
    const enabledIndices = enabledSensorIndices(org.genome);
    const activeInputs = enabledIndices.map((idx) => ({
      key: SENSORS[idx].key,
      label: SENSORS[idx].label,
      value: org.brain.inputs[idx] ?? 0,
    }));
    const outputs = OUTPUTS.map((def, i) => ({
      key: def.key,
      label: def.label,
      raw: org.brain.rawOutputs[i] ?? 0,
      value: org.brain.outputs[i] ?? 0,
    }));
    const density = tissueDensity(m, env.density);
    const netBuoyancyForce = buoyantAcceleration(org, env.density) * org.mass;
    const huntingSuccess = org.huntAttempts > 0 ? org.kills / org.huntAttempts : 0;
    return {
      id: org.id,
      genomeId: org.genomeId,
      speciesId: org.speciesId,
      speciesName: sp?.name ?? `Species ${org.speciesId}`,
      speciesColor: sp?.color ?? '#7fe3d0',
      generation: org.generation,
      age: org.age,
      birthTime: org.birthTime,
      parentIds: org.parentIds.slice(),
      parentSpeciesId: org.parentSpeciesId,
      mutationHistory: org.mutationHistory.slice(),
      morph: { ...m, sensors: { ...m.sensors } },
      mass: org.mass,
      volume: org.volume,
      bodyLength: m.length,
      bodyWidth: bodyWidth(m),
      appendageCount: m.appendageCount,
      maxSpeedTrait: m.maxSpeed,
      currentSpeed: speed,
      depth: Math.max(0, -org.pos[1]),
      density,
      netBuoyancy: netBuoyancyForce,
      energy: org.energy,
      maxEnergy: org.maxEnergy,
      energyRatio: clamp(org.energy / org.maxEnergy, 0, 1),
      health: clamp(org.health, 0, 1),
      neural: {
        neurons: stats.neurons,
        connections: stats.totalConnections,
        enabledConnections: stats.enabledConnections,
        sensors: enabledIndices.map((i) => SENSORS[i].label),
        activeInputs,
        outputs,
      },
      behaviour: {
        foodConsumed: org.foodConsumed,
        foodEnergyConsumed: org.foodEnergyConsumed,
        distanceTravelled: org.distanceTravelled,
        kills: org.kills,
        huntAttempts: org.huntAttempts,
        huntingSuccess,
        predatorEncounters: org.predatorEncounters,
        predatorEscapes: org.predatorEscapes,
        survivalTime: org.age,
        offspring: org.offspringCount,
        collisions: org.collisions,
        energySpent: org.energySpent,
        energyConsumed: org.foodEnergyConsumed,
        fitness: org.fitness,
      },
      genetic: {
        mutationCount: org.genome.mutationCount,
        sensorCount: stats.sensors,
        majorChanges: org.mutationHistory.slice(),
        activation: org.genome.neurons[0]?.activation ?? 'tanh',
        neuronCount: stats.neurons,
        connectionCount: stats.connections,
      },
    };
  }

  buildSelectedBundle(): SelectedBundle | null {
    this.ensureSelection();
    const org = this.selectedId !== null ? this.organisms.find((o) => o.id === this.selectedId && o.alive) : undefined;
    if (!org) return null;
    const detail = this.buildSelectedDetails(org);
    const network = this.buildLiveNetwork(org, this.viewAncestorId);
    const compOrg = this.compareOrganismId !== null ? this.organisms.find((o) => o.id === this.compareOrganismId && o.alive) : undefined;
    const compareNetwork = compOrg ? this.buildLiveNetwork(compOrg, null) : null;
    const ancestors = this.collectAncestors(org, 10);
    return { detail, network, compareNetwork, ancestors };
  }

  buildOrganismRenderStates(): OrganismRenderState[] {
    const out: OrganismRenderState[] = [];
    for (const org of this.organisms) {
      if (!org.alive) continue;
      const sp = this.species.get(org.speciesId);
      const stats = countGenomeStats(org.genome);
      out.push({
        id: org.id,
        speciesId: org.speciesId,
        speciesColor: sp?.color ?? '#7fe3d0',
        x: org.pos[0],
        y: org.pos[1],
        z: org.pos[2],
        yaw: org.yaw,
        pitch: org.pitch,
        roll: org.roll,
        phase: org.phase,
        stroke: org.muscle.stroke,
        steer: org.muscle.steer,
        trim: org.muscle.trim,
        heave: org.muscle.heave,
        burst: org.muscle.burst,
        morph: org.genome.morphology,
        energyRatio: clamp(org.energy / org.maxEnergy, 0, 1),
        age: org.age,
        fitness: org.fitness,
        generation: org.generation,
        neuronCount: stats.neurons,
        connectionCount: stats.enabledConnections,
        sensorCount: stats.sensors,
        speed: Math.hypot(org.vel[0], org.vel[1], org.vel[2]),
        role: org.genome.morphology.predation >= 0.35 ? 'predator' : 'prey',
      });
    }
    return out;
  }

  buildFoodRenderStates(): FoodRenderState[] {
    const out: FoodRenderState[] = [];
    for (const f of this.foods) {
      if (f.energy <= 0.01) continue;
      out.push({
        id: f.id,
        kind: f.kind,
        x: f.pos[0],
        y: f.pos[1],
        z: f.pos[2],
        radius: f.radius,
        ratio: clamp(f.energy / f.maxEnergy, 0, 1),
      });
    }
    return out;
  }

  buildSnapshot(playing: boolean, speed: number): Snapshot {
    this.ensureSelection();
    const summary = this.getLiveSummary();
    const env = this.getLiveEnvironment();
    return {
      time: this.time,
      tick: this.tick,
      generation: this.generation,
      maxGeneration: this.maxGeneration,
      playing,
      speed,
      world: { ...this.config.world },
      seed: this.seed,
      mode: this.config.mode,
      environment: env,
      summary,
      organisms: this.buildOrganismRenderStates(),
      foods: this.buildFoodRenderStates(),
      selected: this.buildSelectedBundle(),
      statsVersion: this.statsVersion,
      eventVersion: this.eventVersion,
    };
  }

  buildAnalytics(): AnalyticsBundle {
    this.refreshSpeciesMetrics();
    return {
      summary: this.getLiveSummary(),
      species: this.buildSpeciesSummaries(),
      history: this.history.slice(),
      events: this.events.slice(),
      config: cloneConfig(this.config),
      statsVersion: this.statsVersion,
      eventVersion: this.eventVersion,
    };
  }

  // -------------------------------------------------------------------------
  // Environment actions used by the UI
  // -------------------------------------------------------------------------

  addFoodBloom(pos?: [number, number, number], kind: FoodKind = 'phytoplankton', count = 5): number {
    const target: [number, number, number] = pos
      ? [clamp(pos[0], -this.config.world.width * 0.45, this.config.world.width * 0.45), clamp(pos[1], floorHeight(this.layout, pos[0], pos[2]) + 0.8, -1.3), clamp(pos[2], -this.config.world.length * 0.45, this.config.world.length * 0.45)]
      : this.randomFoodPoint(kind);
    let added = 0;
    for (let i = 0; i < count; i++) {
      if (this.foods.length >= MAX_FOOD_PATCHES) break;
      const angle = this.rng.range(0, Math.PI * 2);
      const r = count === 1 ? 0 : this.rng.range(1.6, 6.5);
      const x = clamp((target[0] + Math.cos(angle) * r) as number, -this.config.world.width * 0.46, this.config.world.width * 0.46);
      const z = clamp((target[2] + Math.sin(angle) * r) as number, -this.config.world.length * 0.46, this.config.world.length * 0.46);
      const fy = floorHeight(this.layout, x, z);
      let y = clamp(target[1] + this.rng.range(-1.0, 1.0), fy + 0.8, -1.2);
      if (kind === 'algae') y = clamp(fy + 1.5, fy + 0.6, -1.2);
      this.foods.push(this.makeFoodPatch(kind, [x, y, z]));
      added++;
    }
    if (added > 0) {
      this.logEvent('environment', 'good', `Food placement: ${added} ${FOOD_KIND_INFO[kind].label.toLowerCase()} patch${added === 1 ? '' : 'es'} added.`);
      this.statsVersion++;
    }
    return added;
  }

  clearFood(): number {
    const removed = this.foods.length;
    this.foods = [];
    this.logEvent('environment', 'warn', `All ${removed} food patches removed. Regeneration stops; existing organisms must rely on stored energy and each other.`);
    this.statsVersion++;
    return removed;
  }

  // -------------------------------------------------------------------------
  // Export helpers
  // -------------------------------------------------------------------------

  exportGenome(organismId?: number | null): SerializedExport {
    this.ensureSelection();
    const id = organismId ?? this.selectedId;
    const org = id !== null ? this.organisms.find((o) => o.id === id) : undefined;
    if (!org) {
      return { format: 'deep-blue.genome.v1', exportedAt: new Date().toISOString(), error: 'No living organism selected.' };
    }
    const sp = this.species.get(org.speciesId);
    return {
      format: 'deep-blue.genome.v1',
      exportedAt: new Date().toISOString(),
      experiment: { seed: this.seed, mode: this.config.mode, time: this.time, generation: org.generation },
      organismId: org.id,
      species: sp ? { id: sp.id, name: sp.name, parentSpeciesId: sp.parentSpeciesId, originGeneration: sp.originGeneration } : null,
      parents: org.parentIds,
      mutationHistory: org.mutationHistory,
      neuronCount: org.genome.neurons.length,
      connectionCount: org.genome.connections.filter((c) => c.enabled).length,
      enabledSensors: [...CORE_SENSORS, ...OPTIONAL_SENSORS].filter((s) => !s.optional || org.genome.morphology.sensors[s.key]).map((s) => s.key),
      genome: cloneGenome(org.genome),
    };
  }

  exportLineage(organismId?: number | null): SerializedExport {
    this.ensureSelection();
    const id = organismId ?? this.selectedId;
    const org = id !== null ? this.organisms.find((o) => o.id === id) : undefined;
    if (!org) {
      return { format: 'deep-blue.lineage.v1', exportedAt: new Date().toISOString(), error: 'No living organism selected.' };
    }
    const ancestors: Record<string, unknown>[] = [];
    const seen = new Set<number>();
    let cursor: number | undefined = org.id;
    let depth = 0;
    while (cursor !== undefined && depth < 24) {
      if (seen.has(cursor)) break;
      seen.add(cursor);
      const rec = this.lineages.get(cursor);
      if (!rec) break;
      const sp = this.species.get(rec.speciesId);
      ancestors.push({
        organismId: rec.organismId,
        generation: rec.generation,
        speciesId: rec.speciesId,
        speciesName: sp?.name ?? null,
        parentIds: rec.parentIds,
        parentSpeciesId: rec.parentSpeciesId,
        birthTime: rec.birthTime,
        mutationHistory: rec.mutationHistory,
        neuronCount: rec.genome.neurons.length,
        connectionCount: rec.genome.connections.filter((c) => c.enabled).length,
        genome: cloneGenome(rec.genome),
      });
      cursor = rec.parentIds[0];
      depth++;
    }
    const speciesChain: Record<string, unknown>[] = [];
    const spSeen = new Set<number>();
    let spCursor: number | null | undefined = org.speciesId;
    while (spCursor !== null && spCursor !== undefined && !spSeen.has(spCursor)) {
      spSeen.add(spCursor);
      const rec = this.species.get(spCursor);
      if (!rec) break;
      speciesChain.push({
        id: rec.id,
        name: rec.name,
        color: rec.color,
        parentSpeciesId: rec.parentSpeciesId,
        originGeneration: rec.originGeneration,
        originTime: rec.originTime,
        originOrganismId: rec.originOrganismId,
        peakPopulation: rec.peakPopulation,
        totalBirths: rec.totalBirths,
        extinct: rec.extinct,
      });
      spCursor = rec.parentSpeciesId;
    }
    return {
      format: 'deep-blue.lineage.v1',
      exportedAt: new Date().toISOString(),
      experiment: { seed: this.seed, mode: this.config.mode, time: this.time },
      organismId: org.id,
      ancestors,
      speciesChain,
    };
  }

  // -------------------------------------------------------------------------
  // Serialization
  // -------------------------------------------------------------------------

  serialize(): SerializedSimulation {
    for (const org of this.organisms) org.brain.rewardTrace = Number.isFinite(org.brain.rewardTrace) ? org.brain.rewardTrace : 0;
    const data: SerializedSimulation = {
      version: SNAPSHOT_VERSION,
      config: cloneConfig(this.config),
      seed: this.seed,
      rngState: this.rng.getState(),
      time: this.time,
      tick: this.tick,
      nextOrganismId: this.nextOrganismId,
      nextGenomeId: this.nextGenomeId,
      nextSpeciesId: this.nextSpeciesId,
      nextFoodId: this.nextFoodId,
      nextEventId: this.nextEventId,
      nextInnovation: this.innovation.value,
      innovationRegistry: { ...(this.innovation.registry ?? {}) },
      nextEventInstanceId: this.nextEventInstanceId,
      selectedId: this.selectedId,
      viewAncestorId: this.viewAncestorId,
      compareOrganismId: this.compareOrganismId,
      generation: this.generation,
      maxGeneration: this.maxGeneration,
      organisms: this.organisms,
      foods: this.foods,
      species: Array.from(this.species.values()),
      lineages: Object.fromEntries(Array.from(this.lineages.entries()).map(([k, v]) => [String(k), v])),
      lineageOrder: this.lineageOrder.slice(),
      events: this.events,
      history: this.history,
      activeEvents: this.activeEvents,
      counters: { ...this.counters },
      statsVersion: this.statsVersion,
      eventVersion: this.eventVersion,
      lastSampleTime: this.lastSampleTime,
      lastBirthSpeciesId: null,
      adaptive: { ...this.adaptive },
      lastStats: this.lastStats,
    };
    return structuredClone(data);
  }

  private hydrate(data: SerializedSimulation): void {
    this.config = normalizeConfig(data.config);
    this.layout = createLayout({
      seed: data.seed,
      width: this.config.world.width,
      length: this.config.world.length,
      depth: this.config.world.depth,
      terrainComplexity: this.config.world.terrainComplexity,
    });
    this.rng = new RNG(data.seed);
    this.rng.setState(data.rngState);
    this.time = data.time;
    this.tick = data.tick;
    this.generation = data.generation;
    this.maxGeneration = data.maxGeneration;
    this.nextOrganismId = data.nextOrganismId;
    this.nextGenomeId = data.nextGenomeId;
    this.nextSpeciesId = data.nextSpeciesId;
    this.nextFoodId = data.nextFoodId;
    this.nextEventId = data.nextEventId;
    this.innovation = {
      value: Math.max(INITIAL_INNOVATION.poolStart, data.nextInnovation),
      registry: { ...(data.innovationRegistry ?? {}) },
    };
    this.nextEventInstanceId = data.nextEventInstanceId;
    this.selectedId = data.selectedId;
    this.viewAncestorId = data.viewAncestorId;
    this.compareOrganismId = data.compareOrganismId;
    this.organisms = data.organisms;
    this.foods = data.foods;
    this.species = new Map(data.species.map((s) => [s.id, s]));
    this.lineages = new Map(Object.entries(data.lineages).map(([k, v]) => [Number(k), v]));
    this.lineageOrder = data.lineageOrder.slice();
    this.events = data.events;
    this.history = data.history;
    this.activeEvents = data.activeEvents;
    this.counters = { ...data.counters };
    this.statsVersion = data.statsVersion;
    this.eventVersion = data.eventVersion;
    this.lastSampleTime = data.lastSampleTime;
    this.adaptive = { ...data.adaptive, enabled: this.config.adaptive.enabled, interval: this.config.adaptive.interval };
    this.lastStats = data.lastStats;

    // Runtime brain arrays must match the current genome layout (defensive for
    // hand-edited or migrated saves).
    for (const org of this.organisms) {
      org.alive = true;
      if (org.brain.traces.length !== org.genome.connections.length) {
        const oldTraces = org.brain.traces;
        org.brain.traces = new Array(org.genome.connections.length).fill(0);
        for (let i = 0; i < Math.min(oldTraces.length, org.brain.traces.length); i++) org.brain.traces[i] = oldTraces[i];
      }
      if (org.brain.lastReward === undefined || !Number.isFinite(org.brain.lastReward)) org.brain.lastReward = 0;
      if (org.brain.rewardTrace === undefined || !Number.isFinite(org.brain.rewardTrace)) org.brain.rewardTrace = 0;
      if (org.fatigue === undefined) org.fatigue = 0;
      if (org.recentCollision === undefined) org.recentCollision = 0;
      if (org.recentDamage === undefined) org.recentDamage = 0;
      if (org.recentMeal === undefined) org.recentMeal = 0;
    }

    // Rebuild fixed species representatives for compatibility checks.
    this.speciesReps.clear();
    for (const rec of this.species.values()) {
      const member = this.organisms.find((o) => o.speciesId === rec.id);
      const lineage = this.lineages.get(rec.originOrganismId);
      const source = member?.genome ?? lineage?.genome;
      if (source) this.speciesReps.set(rec.id, cloneGenome(source));
    }
    this.refreshSpeciesMetrics();
    this.ensureSelection();
  }
}
