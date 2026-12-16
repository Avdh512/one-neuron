import { randomSeed } from '../core/rng';
import type {
  EnvironmentEffects,
  EnvironmentEventName,
  EnvironmentConfig,
  EvolutionConfig,
  ExperimentMode,
  PopulationConfig,
  SimulationConfig,
  WorldConfig,
} from './types';

export interface ModeInfo {
  id: ExperimentMode;
  name: string;
  tagline: string;
  description: string;
  setup: string[];
  observe: string[];
}

export const MODE_INFO: ModeInfo[] = [
  {
    id: 'natural',
    name: 'Natural Evolution',
    tagline: 'Reef · 100 × 100 × 30 m',
    description:
      'A small sunlit reef with abundant primary production. Introduce 50 one-neuron founders and leave the ecosystem alone.',
    setup: ['50 primitive founders', 'No seeded predators', 'Strong surface light', 'Mild current, 17 °C'],
    observe: ['Whether any lineage finds food reliably', 'Neural complexity vs. energy economy', 'Species arising and going extinct'],
  },
  {
    id: 'laboratory',
    name: 'Evolution Laboratory',
    tagline: 'Editable conditions',
    description:
      'The same reef, but tuned for controlled experiments. Change mutation, learning, inheritance, water chemistry and world size while the simulation runs.',
    setup: ['Configurable mutation and learning', 'Darwinian / Lamarckian switch', 'Live environment editing', 'Adaptive mode optional'],
    observe: ['Effect of a single parameter change', 'Compare runs with identical seeds', 'Reward-modulated Hebbian traces'],
  },
  {
    id: 'predator-prey',
    name: 'Predator–Prey Experiment',
    tagline: 'Hunting & avoidance',
    description:
      'A mixed founding population: 42 grazing founders and 8 one-neuron predators with prey senses and a predatory body plan. Both sides must pay their energy bills.',
    setup: ['42 prey + 8 predators', 'Predators start with prey senses', 'Every founder still has one neuron', 'Richer food supply'],
    observe: ['Whether predators learn to intercept prey', 'Prey evasion, armour and camouflage', 'Population cycles and local extinction'],
  },
  {
    id: 'deep-ocean',
    name: 'Deep Ocean Challenge',
    tagline: 'Twilight shelf · 320 m',
    description:
      'A deep shelf below the sunlit zone. Light is nearly gone, temperatures are near 4 °C, pressure is real and food regenerates slowly. Founders are pressure-pretolerated; their descendants are not guaranteed to stay that way.',
    setup: ['320 m world, habitat around 225–280 m', 'Light 0.04 · 4.2 °C · 1030 kg/m³', 'Food abundance 0.95 · slow regeneration', 'Founders pressure-pretolerated'],
    observe: ['Pressure and thermal tolerance drift', 'Reliance on non-photosynthetic food', 'Energy efficiency under scarcity'],
  },
];

export const MODE_BY_ID: Record<ExperimentMode, ModeInfo> = Object.fromEntries(
  MODE_INFO.map((m) => [m.id, m]),
) as Record<ExperimentMode, ModeInfo>;

export interface EventInfo {
  kind: EnvironmentEventName;
  label: string;
  description: string;
  duration: number; // seconds; 0 = instantaneous intervention
  effects: EnvironmentEffects;
  glyph: string;
}

export const EVENT_INFO: EventInfo[] = [
  { kind: 'food_shortage', label: 'Food shortage', description: 'Primary production falls to 45% for 60 s.', duration: 60, effects: { foodMul: 0.45 }, glyph: '↓' },
  { kind: 'nutrient_bloom', label: 'Nutrient bloom', description: 'Runoff lifts food regeneration by 55% for 40 s, slightly clouding the water.', duration: 40, effects: { foodMul: 1.55, clarityMul: 0.9 }, glyph: '✦' },
  { kind: 'heatwave', label: 'Heatwave', description: 'Water warms by 7 °C for 45 s. Thermal tolerance and oxygen demand matter.', duration: 45, effects: { tempAdd: 7 }, glyph: '△' },
  { kind: 'cold_snap', label: 'Cold snap', description: 'Water cools by 9 °C for 45 s.', duration: 45, effects: { tempAdd: -9 }, glyph: '▽' },
  { kind: 'current_surge', label: 'Current surge', description: 'Current speed rises by 0.55 m/s for 35 s.', duration: 35, effects: { currentAdd: 0.55 }, glyph: '≋' },
  { kind: 'darkness', label: 'Dark water', description: 'Light falls to 12% for 45 s. Photosynthesis slows and vision-based clues fade.', duration: 45, effects: { lightMul: 0.12, clarityMul: 0.85 }, glyph: '◐' },
  { kind: 'predator_intro', label: 'Introduce predators', description: 'Six new one-neuron predators with prey senses enter the habitat.', duration: 0, effects: {}, glyph: '◈' },
  { kind: 'new_food_source', label: 'New food source', description: 'Six zooplankton patches appear in the habitat band.', duration: 0, effects: {}, glyph: '＋' },
  { kind: 'pollution', label: 'Pollution spill', description: 'Pollution rises by 0.5 for 55 s: tissue damage, lower oxygen and suppressed regeneration.', duration: 55, effects: { pollutionAdd: 0.5, oxygenAdd: -0.08, foodMul: 0.8 }, glyph: '✕' },
  { kind: 'habitat_disturbance', label: 'Habitat disturbance', description: 'Silt buries algae (regen 18%) and cuts clarity in half for 45 s.', duration: 45, effects: { algaeMul: 0.18, clarityMul: 0.5, currentAdd: 0.1 }, glyph: '≈' },
];

export const EVENT_BY_KIND: Record<EnvironmentEventName, EventInfo> = Object.fromEntries(
  EVENT_INFO.map((e) => [e.kind, e]),
) as Record<EnvironmentEventName, EventInfo>;

export const FOOD_KIND_INFO = {
  phytoplankton: { label: 'Phytoplankton', color: '#9fd2b7', energy: 96, radius: 7.0, regen: 0.013 },
  algae: { label: 'Algae', color: '#b2c48c', energy: 84, radius: 5.4, regen: 0.008 },
  zooplankton: { label: 'Zooplankton', color: '#dfbf87', energy: 100, radius: 6.4, regen: 0.014 },
  carrion: { label: 'Carrion', color: '#d59a88', energy: 60, radius: 3.0, regen: 0 },
} as const;

function naturalConfig(seed: number): SimulationConfig {
  return {
    mode: 'natural',
    world: { width: 100, length: 100, depth: 30, terrainComplexity: 0.6 },
    population: {
      initial: 50,
      carryingCapacity: 90,
      reproductionThreshold: 68,
      lifespan: 300,
      maturityAge: 18,
      reproductionCooldown: 14,
    },
    evolution: {
      mutationRate: 0.22,
      structuralMutationRate: 0.18,
      weightMutationPower: 0.5,
      compatibilityThreshold: 1.05,
      learningMode: 'hebbian',
      inheritanceMode: 'darwinian',
      learningRate: 0.08,
      speciationEnabled: true,
    },
    environment: {
      temperature: 17,
      density: 1025,
      currentSpeed: 0.12,
      currentDirection: 35,
      light: 0.9,
      clarity: 0.78,
      oxygen: 0.92,
      foodAbundance: 1.0,
      pollution: 0,
    },
    adaptive: { enabled: false, interval: 30 },
  };
}

export function defaultConfig(mode: ExperimentMode = 'natural', seed: number = randomSeed()): SimulationConfig {
  void seed;
  const base = naturalConfig(seed);
  switch (mode) {
    case 'laboratory':
      return { ...base, mode: 'laboratory' };
    case 'predator-prey':
      return {
        ...base,
        mode: 'predator-prey',
        population: { ...base.population, carryingCapacity: 100 },
        environment: { ...base.environment, foodAbundance: 1.18, currentSpeed: 0.16 },
      };
    case 'deep-ocean':
      return {
        ...base,
        mode: 'deep-ocean',
        world: { width: 100, length: 100, depth: 320, terrainComplexity: 0.7 },
        population: {
          initial: 24,
          carryingCapacity: 46,
          reproductionThreshold: 78,
          lifespan: 420,
          maturityAge: 24,
          reproductionCooldown: 22,
        },
        evolution: {
          ...base.evolution,
          mutationRate: 0.24,
          structuralMutationRate: 0.2,
          weightMutationPower: 0.55,
        },
        environment: {
          temperature: 4.2,
          density: 1030,
          currentSpeed: 0.18,
          currentDirection: 20,
          light: 0.04,
          clarity: 0.58,
          oxygen: 0.78,
          foodAbundance: 0.95,
          pollution: 0,
        },
        adaptive: { ...base.adaptive, interval: 30 },
      };
    case 'natural':
    default:
      return base;
  }
}

export function cloneConfig(config: SimulationConfig): SimulationConfig {
  return {
    mode: config.mode,
    world: { ...config.world },
    population: { ...config.population },
    evolution: { ...config.evolution },
    environment: { ...config.environment },
    adaptive: { ...config.adaptive },
  };
}

const clamp = (v: number, min: number, max: number) => Math.max(min, Math.min(max, v));
const finite = (v: number, fallback: number) => (Number.isFinite(v) ? v : fallback);

/** Clamp configuration into biologically / physically sensible ranges. */
export function normalizeConfig(input: SimulationConfig): SimulationConfig {
  const c = cloneConfig(input);
  c.world.width = clamp(Math.round(finite(c.world.width, 100)), 40, 240);
  c.world.length = clamp(Math.round(finite(c.world.length, 100)), 40, 240);
  c.world.depth = clamp(Math.round(finite(c.world.depth, 30)), 20, 11000);
  c.world.terrainComplexity = clamp(finite(c.world.terrainComplexity, 0.6), 0, 1);

  c.population.initial = clamp(Math.round(finite(c.population.initial, 50)), 2, c.population.carryingCapacity);
  c.population.carryingCapacity = clamp(Math.round(finite(c.population.carryingCapacity, 90)), 10, 320);
  c.population.initial = clamp(c.population.initial, 2, c.population.carryingCapacity);
  c.population.reproductionThreshold = clamp(finite(c.population.reproductionThreshold, 78), 35, 160);
  c.population.lifespan = clamp(finite(c.population.lifespan, 180), 40, 900);
  c.population.maturityAge = clamp(finite(c.population.maturityAge, 28), 5, c.population.lifespan * 0.5);
  c.population.reproductionCooldown = clamp(finite(c.population.reproductionCooldown, 18), 2, c.population.lifespan * 0.5);

  c.evolution.mutationRate = clamp(finite(c.evolution.mutationRate, 0.24), 0, 1);
  c.evolution.structuralMutationRate = clamp(finite(c.evolution.structuralMutationRate, 0.24), 0, 1);
  c.evolution.weightMutationPower = clamp(finite(c.evolution.weightMutationPower, 0.5), 0.02, 1.5);
  c.evolution.compatibilityThreshold = clamp(finite(c.evolution.compatibilityThreshold, 1.05), 0.25, 4);
  c.evolution.learningRate = clamp(finite(c.evolution.learningRate, 0.08), 0, 0.4);
  c.evolution.learningMode = c.evolution.learningMode === 'off' ? 'off' : 'hebbian';
  c.evolution.inheritanceMode = c.evolution.inheritanceMode === 'lamarckian' ? 'lamarckian' : 'darwinian';
  c.evolution.speciationEnabled = !!c.evolution.speciationEnabled;

  c.environment.temperature = clamp(finite(c.environment.temperature, 17), 0, 35);
  c.environment.density = clamp(finite(c.environment.density, 1025), 1000, 1040);
  c.environment.currentSpeed = clamp(finite(c.environment.currentSpeed, 0.12), 0, 1.5);
  c.environment.currentDirection = ((finite(c.environment.currentDirection, 35) % 360) + 360) % 360;
  c.environment.light = clamp(finite(c.environment.light, 0.9), 0, 1);
  c.environment.clarity = clamp(finite(c.environment.clarity, 0.78), 0.1, 1);
  c.environment.oxygen = clamp(finite(c.environment.oxygen, 0.92), 0.1, 1.15);
  c.environment.foodAbundance = clamp(finite(c.environment.foodAbundance, 1), 0, 2.5);
  c.environment.pollution = clamp(finite(c.environment.pollution, 0), 0, 1);

  c.adaptive.enabled = !!c.adaptive.enabled;
  c.adaptive.interval = clamp(finite(c.adaptive.interval, 30), 10, 300);
  return c;
}

/** Deep structural equality for configs, used to decide when a reset is needed. */
export function criticalWorldSignature(config: SimulationConfig): string {
  return JSON.stringify({ world: config.world });
}

export type WorldConfigPatch = Partial<WorldConfig>;
export type PopulationConfigPatch = Partial<PopulationConfig>;
export type EvolutionConfigPatch = Partial<EvolutionConfig>;
export type EnvironmentConfigPatch = Partial<EnvironmentConfig>;
