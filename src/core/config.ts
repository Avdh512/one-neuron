export type SimMode = 'natural' | 'laboratory' | 'flight';

export interface SimConfig {
  mode: SimMode;
  /** Evolution */
  populationSize: number;
  populationCount: number;
  generationDuration: number;
  maxLifespan: number;
  reproductionThreshold: number; // fraction of max energy [0..1]
  minReproAge: number;
  initialEnergyFraction: number;
  maxEnergy: number;
  mutationRate: number;
  weightMutationRate: number;
  weightPerturbChance: number;
  weightStep: number;
  addConnectionRate: number;
  addNeuronRate: number;
  deleteConnectionRate: number;
  activationMutationRate: number;
  morphMutationRate: number;
  appendageAddRate: number;
  appendageDeleteRate: number;
  biasMutationRate: number;
  biasStep: number;
  crossoverRate: number;
  compatibilityThreshold: number;
  cWeight: number;
  cDisjoint: number;
  cExcess: number;
  cMorph: number;
  migrationInterval: number;
  /** Lifetime learning (never written back to the inherited genome unless inheritLearnedTraits) */
  learningEnabled: boolean;
  learningRate: number;
  inheritLearnedTraits: boolean;
  learnedInheritanceRate: number;
  /** Environment */
  gravityScale: number;
  airDensity: number;
  windX: number;
  windZ: number;
  timeOfDay: number;
  /** Challenge */
  adaptiveChallenge: boolean;
  initialFrontierTier: number;
  unlockGenerations: number;
  minFrontierConsumers: number;
  flightTargetHeight: number;
}

export const DEFAULT_CONFIG: SimConfig = {
  mode: 'natural',
  populationSize: 50,
  populationCount: 10,
  generationDuration: 36,
  maxLifespan: 60,
  reproductionThreshold: 0.5,
  minReproAge: 3,
  initialEnergyFraction: 0.36,
  maxEnergy: 100,
  mutationRate: 1,
  weightMutationRate: 0.8,
  weightPerturbChance: 0.9,
  weightStep: 0.35,
  addConnectionRate: 0.24,
  addNeuronRate: 0.055,
  deleteConnectionRate: 0.022,
  activationMutationRate: 0.015,
  morphMutationRate: 0.34,
  appendageAddRate: 0.04,
  appendageDeleteRate: 0.028,
  biasMutationRate: 0.45,
  biasStep: 0.24,
  crossoverRate: 0.65,
  compatibilityThreshold: 1.15,
  cWeight: 0.55,
  cDisjoint: 0.8,
  cExcess: 0.9,
  cMorph: 2.2,
  migrationInterval: 6,
  learningEnabled: true,
  learningRate: 0.0015,
  inheritLearnedTraits: false,
  learnedInheritanceRate: 0.4,
  gravityScale: 1,
  airDensity: 1.225,
  windX: 0,
  windZ: 0,
  timeOfDay: 10.5,
  adaptiveChallenge: true,
  initialFrontierTier: 1,
  unlockGenerations: 3,
  minFrontierConsumers: 2,
  flightTargetHeight: 100,
};

export const TARGET_HEIGHT_OPTIONS = [20, 50, 100] as const;

/** Presets only configure the environment. No evolutionary outcome is encoded here. */
export function presetForMode(mode: SimMode, base: SimConfig = DEFAULT_CONFIG): SimConfig {
  const cfg: SimConfig = { ...DEFAULT_CONFIG, ...stripRuntime(base), mode };
  if (mode === 'natural') {
    cfg.adaptiveChallenge = true;
    cfg.initialFrontierTier = 1;
    cfg.unlockGenerations = 3;
    cfg.flightTargetHeight = 100;
  } else if (mode === 'laboratory') {
    cfg.adaptiveChallenge = false;
    cfg.initialFrontierTier = 1;
    cfg.flightTargetHeight = 100;
  } else {
    cfg.adaptiveChallenge = true;
    cfg.initialFrontierTier = 1;
    cfg.unlockGenerations = 3;
    if (!TARGET_HEIGHT_OPTIONS.includes(cfg.flightTargetHeight as (typeof TARGET_HEIGHT_OPTIONS)[number])) {
      cfg.flightTargetHeight = 100;
    }
  }
  return cfg;
}

function stripRuntime(cfg: SimConfig): SimConfig {
  return { ...cfg };
}

export function sanitizeConfig(input: Partial<SimConfig> | undefined, base: SimConfig = DEFAULT_CONFIG): SimConfig {
  const src = { ...base, ...(input ?? {}) } as SimConfig;
  const num = (v: unknown, fallback: number, min: number, max: number): number => {
    const n = typeof v === 'number' && Number.isFinite(v) ? v : fallback;
    return Math.min(max, Math.max(min, n));
  };
  const int = (v: unknown, fallback: number, min: number, max: number): number =>
    Math.round(num(v, fallback, min, max));
  const bool = (v: unknown, fallback: boolean): boolean => (typeof v === 'boolean' ? v : fallback);
  const mode: SimMode = src.mode === 'natural' || src.mode === 'laboratory' || src.mode === 'flight' ? src.mode : 'natural';
  const populationCountMax = Math.max(1, Math.min(20, int(src.populationSize, 50, 4, 200)));
  const cfg: SimConfig = {
    mode,
    populationSize: int(src.populationSize, 50, 4, 200),
    populationCount: int(src.populationCount, 10, 1, populationCountMax),
    generationDuration: num(src.generationDuration, 36, 8, 240),
    maxLifespan: num(src.maxLifespan, 60, 8, 300),
    reproductionThreshold: num(src.reproductionThreshold, 0.5, 0.05, 0.98),
    minReproAge: num(src.minReproAge, 3, 0.5, 30),
    initialEnergyFraction: num(src.initialEnergyFraction, 0.36, 0.05, 0.95),
    maxEnergy: num(src.maxEnergy, 100, 40, 300),
    mutationRate: num(src.mutationRate, 1, 0, 4),
    weightMutationRate: num(src.weightMutationRate, 0.8, 0, 1),
    weightPerturbChance: num(src.weightPerturbChance, 0.9, 0, 1),
    weightStep: num(src.weightStep, 0.35, 0.01, 2),
    addConnectionRate: num(src.addConnectionRate, 0.24, 0, 1),
    addNeuronRate: num(src.addNeuronRate, 0.055, 0, 0.6),
    deleteConnectionRate: num(src.deleteConnectionRate, 0.022, 0, 0.5),
    activationMutationRate: num(src.activationMutationRate, 0.015, 0, 0.3),
    morphMutationRate: num(src.morphMutationRate, 0.34, 0, 1),
    appendageAddRate: num(src.appendageAddRate, 0.055, 0, 0.5),
    appendageDeleteRate: num(src.appendageDeleteRate, 0.014, 0, 0.3),
    biasMutationRate: num(src.biasMutationRate, 0.45, 0, 1),
    biasStep: num(src.biasStep, 0.24, 0.01, 1.5),
    crossoverRate: num(src.crossoverRate, 0.65, 0, 1),
    compatibilityThreshold: num(src.compatibilityThreshold, 1.25, 0.2, 8),
    cWeight: num(src.cWeight, 0.55, 0, 3),
    cDisjoint: num(src.cDisjoint, 0.8, 0, 4),
    cExcess: num(src.cExcess, 0.9, 0, 4),
    cMorph: num(src.cMorph, 2.2, 0, 8),
    migrationInterval: int(src.migrationInterval, 6, 0, 50),
    learningEnabled: bool(src.learningEnabled, true),
    learningRate: num(src.learningRate, 0.0015, 0, 0.02),
    inheritLearnedTraits: bool(src.inheritLearnedTraits, false),
    learnedInheritanceRate: num(src.learnedInheritanceRate, 0.4, 0, 1),
    gravityScale: num(src.gravityScale, 1, 0.05, 3),
    airDensity: num(src.airDensity, 1.225, 0.05, 3),
    windX: num(src.windX, 0, -15, 15),
    windZ: num(src.windZ, 0, -15, 15),
    timeOfDay: num(src.timeOfDay, 10.5, 5.5, 20),
    adaptiveChallenge: bool(src.adaptiveChallenge, true),
    initialFrontierTier: int(src.initialFrontierTier, 3, 0, 8),
    unlockGenerations: int(src.unlockGenerations, 3, 1, 12),
    minFrontierConsumers: int(src.minFrontierConsumers, 2, 1, Math.max(1, Math.floor(populationCountMax / 2))),
    flightTargetHeight:
      TARGET_HEIGHT_OPTIONS.includes(src.flightTargetHeight as (typeof TARGET_HEIGHT_OPTIONS)[number])
        ? src.flightTargetHeight
        : 100,
  };
  return cfg;
}

export const MODE_LABEL: Record<SimMode, string> = {
  natural: 'Natural Evolution',
  laboratory: 'Experimental Laboratory',
  flight: 'Flight Challenge',
};

export const MODE_BLURB: Record<SimMode, string> = {
  natural: 'Adaptive vertical food challenge. Let the ecosystem write its own history.',
  laboratory: 'Full manual control of food, physics and evolutionary parameters.',
  flight: 'A dedicated target height. Tiers unlock only as the population earns them.',
};
