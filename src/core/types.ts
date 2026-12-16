import type { SimConfig, SimMode } from './config';
import type { Genome, Morphology } from '../ai/genome';
import type { Vec3 } from '../physics/aerodynamics';
import type { ActivityMode } from '../physics/flight';
import type { FitnessBreakdown } from '../evolution/FitnessEvaluator';
import type { OrganismStats } from '../organisms/OrganismStats';
import type { MorphologyDerived } from '../organisms/Morphology';

export interface CustomObstacle {
  id: string;
  kind: 'rock' | 'tree';
  x: number;
  z: number;
  y: number;
  radius: number;
  height: number;
  scale: number;
  rot: number;
  tone: number;
}

export interface AppleSnapshot {
  id: string;
  tier: number;
  x: number;
  y: number;
  z: number;
  heightAGL: number;
  radius: number;
  energy: number;
  regenInterval: number;
  available: boolean;
  regenTimer: number;
  consumedCount: number;
}

export interface TierInfo {
  tier: number;
  height: number;
  active: boolean;
  unlocked: boolean;
  locked: boolean;
  apples: number;
  successGens: number;
  requiredGens: number;
  isFrontier: boolean;
}

export interface OrganismSummary {
  fitness: number;
  neurons: number;
  connections: number;
  foodConsumed: number;
  bestFoodHeight: number;
  maxAltitude: number;
  sustainedFlight: number;
  powered: boolean;
  glider: boolean;
  bestTier: number;
  distanceTraveled: number;
}

export interface OrganismSnapshot {
  id: string;
  name: string;
  deme: number;
  generationBorn: number;
  speciesId: number;
  age: number;
  pos: Vec3;
  vel: Vec3;
  yaw: number;
  pitch: number;
  roll: number;
  energy: number;
  maxEnergy: number;
  mass: number;
  /** Adult genetic body plan. Use `growth` as the linear visual scale. */
  morph: Morphology;
  /** Current linear phenotype scale (growth × turgor), about 0.55 at birth to 1.0 as an adult. */
  growth: number;
  activity: ActivityMode;
  altitude: number;
  flapDrive: number;
  flapPhase: number;
  sweep: number;
  wingAngleCmd: number;
  outputs: number[];
  summary: OrganismSummary;
}

export interface LineageRelative {
  id: string;
  name: string | null;
  generation: number | null;
  speciesId: number | null;
  fitness: number | null;
  bestFoodHeight: number | null;
  alive: boolean | null;
}

export interface SelectedDetails {
  organismId: string;
  name: string;
  genome: Genome;
  effectiveWeights: number[];
  learnedDeltas: number[];
  inheritedWeights: number[];
  activations: {
    sensors: number[];
    neurons: number[];
    actuators: number[];
  };
  /** Current phenotype anatomy (after lifetime growth). */
  derived: MorphologyDerived;
  /** Adult anatomy encoded by the inherited genome. */
  adultDerived: MorphologyDerived;
  growth: number;
  outputs: number[];
  fitness: FitnessBreakdown;
  stats: OrganismStats;
  parents: LineageRelative[];
  children: LineageRelative[];
  origin: 'reproduction' | 'archive-introduction';
  speciesAtBirth: number;
  generationBorn: number;
  debug: {
    weight: number;
    aeroUpForce: number;
    glideLiftUp: number;
    flapLiftUp: number;
    airspeed: number;
    wingArea: number;
    groundPower: number;
    jumpSpeedMax: number;
  };
}

export interface SpeciesHistoryPoint {
  gen: number;
  pop: number;
  avgFitness: number;
  bestFitness: number;
  avgNeurons: number;
  avgAltitude: number;
  avgFoodHeight: number;
}

export interface SpeciesSnapshot {
  id: number;
  name: string;
  parentSpeciesId: number | null;
  ancestorSpeciesName: string | null;
  originGeneration: number;
  age: number;
  status: 'active' | 'extinct';
  extinctionGeneration: number | null;
  population: number;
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
  representativeOrganismId: string | null;
  colorHue: number;
  history: SpeciesHistoryPoint[];
}

export type EventType =
  | 'system'
  | 'generation'
  | 'food'
  | 'milestone'
  | 'species'
  | 'challenge'
  | 'extinction'
  | 'migration'
  | 'experiment';

export interface SimEvent {
  id: number;
  t: number;
  gen: number;
  type: EventType;
  message: string;
  importance: number;
}

export interface GenerationRecord {
  gen: number;
  startTime: number;
  endTime: number;
  duration: number;
  population: number;
  births: number;
  survivors: number;
  eligible: number;
  starvations: number;
  ageDeaths: number;
  impactDeaths: number;
  speciesActive: number;
  speciesNew: number;
  extinctions: number;
  avgNeurons: number;
  maxNeurons: number;
  avgConnections: number;
  maxConnections: number;
  avgMass: number;
  avgAppendages: number;
  wingFraction: number;
  maxAltitude: number;
  avgMaxAltitude: number;
  maxFlightAltitude: number;
  avgSustainedFlight: number;
  maxSustainedFlight: number;
  avgFlightEfficiency: number;
  poweredFlyers: number;
  gliders: number;
  jumpers: number;
  foodReaches: number;
  bestFoodHeight: number;
  tierHits: number[];
  tierConsumers: number[];
  bestFitness: number;
  avgFitness: number;
  geneticDiversity: number;
  mutationSuccessRate: number;
  avgEnergy: number;
  reintroduced: number;
  migrated: number;
  challengeUnlock: number | null;
}

export interface PopulationSample {
  t: number;
  gen: number;
  alive: number;
}

export interface LiveSummary {
  tick: number;
  simTime: number;
  generation: number;
  generationProgress: number;
  timeInGeneration: number;
  alive: number;
  population: number;
  speciesActive: number;
  speciesTotal: number;
  birthsTotal: number;
  deathsTotal: number;
  extinctionEvents: number;
  reintroductionsTotal: number;
  avgNeurons: number;
  maxNeurons: number;
  avgConnections: number;
  maxConnections: number;
  maxAltitude: number;
  avgAltitude: number;
  maxSustainedFlight: number;
  avgSustainedFlight: number;
  avgFlightEfficiency: number;
  poweredFlyers: number;
  gliders: number;
  avgEnergy: number;
  bestFitnessCurrent: number;
  bestFoodHeightAllTime: number;
  foodReachesTotal: number;
  frontierTier: number;
  targetTier: number;
  adaptive: boolean;
  bestAltitudeAllTime: number;
  bestSustainedFlightAllTime: number;
}

/** One sampled pose of a replay trajectory. `t` is seconds relative to the record instant. */
export interface ReplayFrame {
  t: number;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  growth: number;
  energy: number;
  altitudeAGL: number;
  flapDrive: number;
  flapPhase: number;
  sweep: number;
  wingAngleCmd: number;
  activity: string;
  onGround: boolean;
}

export interface AltitudeChampion {
  organismId: string;
  name: string;
  generationBorn: number;
  generation: number;
  speciesId: number;
  speciesName: string;
  capturedAtSimTime: number;
  ageAtCapture: number;
  activityAtCapture: string;
  maxAltitudeAGL: number;
  bestFoodHeight: number;
  foodConsumed: number;
  fitness: number;
  growthAtCapture: number;
  /** Full heritable genome captured at the instant of the record. */
  genome: Genome;
  /** Effective phenotype weights (inherited + lifetime learning) at the record. */
  effectiveWeights: number[];
  inheritedWeights: number[];
  /** Full achievement statistics at the record. */
  stats: OrganismStats;
  /** Recorded trajectory around the altitude record (lead-up, flight, up to ~3 s after). */
  replay: ReplayFrame[];
}

export interface HallOfFameMeta {
  rank: number;
  id: string;
  name: string;
  generation: number;
  speciesId: number;
  speciesName: string;
  fitness: number;
  bestFoodHeight: number;
  maxAltitude: number;
  bestSustainedFlight: number;
  genomeId: string;
}

export interface Snapshot {
  runId: number;
  tick: number;
  simTime: number;
  generation: number;
  seed: number;
  config: SimConfig;
  summary: LiveSummary;
  organisms: OrganismSnapshot[];
  apples: AppleSnapshot[];
  tiers: TierInfo[];
  species: SpeciesSnapshot[];
  history: GenerationRecord[];
  samples: PopulationSample[];
  events: SimEvent[];
  customObstacles: CustomObstacle[];
  selectedOrganismId: string | null;
  selectedAppleId: string | null;
  /** Set when a previously selected organism is no longer alive; the UI may auto-select a successor. */
  lostSelectedOrganismId: string | null;
  selectedDetails: SelectedDetails | null;
  hallOfFame: HallOfFameMeta[];
  /** All-time highest-flying organism, with genome and weights frozen at the record. */
  altitudeChampion: AltitudeChampion | null;
}

export interface ExperimentMeta {
  id: string;
  name: string;
  createdAt: number;
  updatedAt: number;
  seed: number;
  mode: SimMode;
  generation: number;
  simTime: number;
  auto?: boolean;
}

export interface OrganismArchiveRecord {
  id: string;
  name: string;
  generation: number;
  speciesId: number;
  deme: number;
  fitness: number;
  bestFoodHeight: number;
  maxAltitude: number;
  bestSustainedFlight: number;
  parentIds: string[];
  childrenIds: string[];
  genomeId: string;
  origin: 'reproduction' | 'archive-introduction';
  aliveAtEnd: boolean;
  starved: boolean;
}

export interface SavedExperiment {
  version: number;
  meta: ExperimentMeta;
  /** Full serialized SimulationEngine state. */
  state: unknown;
}
