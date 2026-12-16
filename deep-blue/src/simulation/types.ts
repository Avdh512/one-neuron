// Shared simulation types. These types are deliberately free of any Three.js
// or DOM dependencies: the whole simulation can run in a worker or in Node tests.

export type ExperimentMode = 'natural' | 'laboratory' | 'predator-prey' | 'deep-ocean';
export type LearningMode = 'off' | 'hebbian';
export type InheritanceMode = 'darwinian' | 'lamarckian';
export type ActivationName = 'tanh' | 'sigmoid' | 'relu' | 'sin' | 'gauss';
export type FoodKind = 'phytoplankton' | 'algae' | 'zooplankton' | 'carrion';
export type DeathCause = 'starvation' | 'age' | 'predation' | 'pressure' | 'pollution' | 'temperature' | 'unknown';
export type EventSeverity = 'info' | 'good' | 'warn' | 'critical';
export type SimEventKind =
  | 'speciation'
  | 'extinction'
  | 'environment'
  | 'adaptive'
  | 'predation'
  | 'system'
  | 'experiment';

export type EnvironmentEventName =
  | 'food_shortage'
  | 'nutrient_bloom'
  | 'heatwave'
  | 'cold_snap'
  | 'current_surge'
  | 'darkness'
  | 'predator_intro'
  | 'new_food_source'
  | 'pollution'
  | 'habitat_disturbance';

export interface WorldConfig {
  /** metres (Three.js world units) */
  width: number;
  length: number;
  depth: number;
  /** 0..1 — controls terrain relief, rock and coral density */
  terrainComplexity: number;
}

export interface PopulationConfig {
  initial: number;
  carryingCapacity: number;
  reproductionThreshold: number;
  /** maximum natural lifespan in simulated seconds */
  lifespan: number;
  maturityAge: number;
  reproductionCooldown: number;
}

export interface EvolutionConfig {
  mutationRate: number;
  structuralMutationRate: number;
  weightMutationPower: number;
  compatibilityThreshold: number;
  learningMode: LearningMode;
  inheritanceMode: InheritanceMode;
  learningRate: number;
  speciationEnabled: boolean;
}

export interface EnvironmentConfig {
  /** degrees Celsius */
  temperature: number;
  /** kg/m³ — seawater is about 1025 */
  density: number;
  /** m/s */
  currentSpeed: number;
  /** degrees, 0 = +X, 90 = +Z */
  currentDirection: number;
  /** 0..1 relative surface illumination */
  light: number;
  /** 0..1 water clarity */
  clarity: number;
  /** 0..1 dissolved oxygen saturation */
  oxygen: number;
  /** 0..2 multiplier on food regeneration */
  foodAbundance: number;
  /** 0..1 pollution load */
  pollution: number;
}

export interface AdaptiveConfig {
  enabled: boolean;
  /** simulated seconds between performance assessments */
  interval: number;
}

export interface SimulationConfig {
  mode: ExperimentMode;
  world: WorldConfig;
  population: PopulationConfig;
  evolution: EvolutionConfig;
  environment: EnvironmentConfig;
  adaptive: AdaptiveConfig;
}

export interface Morphology {
  // body
  length: number; // m
  widthRatio: number; // width = length * widthRatio
  segments: number; // 2..6 body/ tail segmentation
  symmetry: number; // 0..1 bilateral (1) to radial (0)
  flexibility: number; // 0..1
  // locomotion structures
  appendageCount: number; // 0..8
  appendageLength: number; // relative to body length
  appendageFlex: number; // 0..1
  finSize: number; // 0..1
  tailLength: number; // relative to body length
  tailSize: number; // 0..1
  undulation: number; // 0..1
  // optional senses (core senses are always present)
  sensors: Record<string, boolean>;
  // physiology
  metabolicRate: number; // 0.65..1.45
  energyEfficiency: number; // 0.65..1.35
  buoyancy: number; // 0..1 swim-bladder / tissue gas fraction (0.5 = neutral)
  maxSpeed: number; // muscle power trait, roughly 1.2..4.2
  fatigueResistance: number; // 0.2..1
  temperatureTolerance: number; // 0..1
  pressureTolerance: number; // 0..1
  armour: number; // 0..1 protective body structures
  camouflage: number; // 0..1
  predation: number; // 0..1 predatory apparatus
}

export interface NeuronGene {
  id: number;
  activation: ActivationName;
  bias: number;
}

export interface ConnectionGene {
  innovation: number;
  from: number;
  to: number;
  weight: number;
  enabled: boolean;
  /** reward-modulated Hebbian adjustment, reset or inherited at birth */
  learned: number;
}

export interface Genome {
  id: number;
  neurons: NeuronGene[];
  connections: ConnectionGene[];
  morphology: Morphology;
  mutationCount: number;
}

export interface NeuralRuntime {
  inputs: number[];
  hidden: number[];
  prevHidden: number[];
  hiddenDrive: number[];
  rawOutputs: number[];
  outputs: number[];
  traces: number[];
  lastReward: number;
  rewardTrace: number;
  eligibilityClock: number;
}

export interface MuscleState {
  stroke: number; // 0..1 swim effort
  steer: number; // -1..1 turning
  trim: number; // -1..1 pitch / fin trim
  heave: number; // -1..1 vertical swim or buoyancy control
  burst: number; // 0..1 fast start / attack burst
  phase: number; // internal stroke oscillator, radians
  effort: number; // smoothed mechanical power 0..1
}

export interface Organism {
  id: number;
  genomeId: number;
  speciesId: number;
  generation: number;
  parentIds: number[];
  birthTime: number;
  age: number;
  alive: boolean;
  deathTime: number | null;
  deathCause: DeathCause | null;
  energy: number;
  maxEnergy: number;
  health: number;
  pos: [number, number, number];
  vel: [number, number, number];
  yaw: number;
  pitch: number;
  roll: number;
  yawVel: number;
  pitchVel: number;
  phase: number;
  brain: NeuralRuntime;
  muscle: MuscleState;
  genome: Genome;
  mutationHistory: string[];
  parentSpeciesId: number | null;
  reproductionCooldown: number;
  attackCooldown: number;
  childIds: number[];
  // behaviour measurements (all from actual simulation events)
  foodConsumed: number;
  foodEnergyConsumed: number;
  energySpent: number;
  kills: number;
  huntAttempts: number;
  offspringCount: number;
  distanceTravelled: number;
  netDisplacement: number;
  startPos: [number, number, number];
  predatorEncounters: number;
  predatorEscapes: number;
  collisions: number;
  damageTaken: number;
  threatActive: boolean;
  threatTimer: number;
  lastFoodTime: number;
  /** 0..1 exertion fatigue; lowers thrust and turn authority, recovers at rest */
  fatigue: number;
  /** decaying sensor after-effects (0..1) */
  recentCollision: number;
  recentDamage: number;
  recentMeal: number;
  fitness: number;
  // cached derived values refreshed when the genome/morphology is created
  mass: number;
  volume: number;
  maxAge: number;
}

export interface FoodPatch {
  id: number;
  kind: FoodKind;
  pos: [number, number, number];
  radius: number;
  energy: number;
  maxEnergy: number;
  regenRate: number; // 1/s fraction of maxEnergy at nominal conditions
  decayRate: number; // 1/s fraction lost continuously
  age: number;
  active: boolean;
}

export interface SpeciesRecord {
  id: number;
  name: string;
  color: string;
  parentSpeciesId: number | null;
  originGeneration: number;
  originTime: number;
  originOrganismId: number;
  /** living member count, refreshed with species metrics */
  population: number;
  peakPopulation: number;
  totalBirths: number;
  extinct: boolean;
  extinctTime: number | null;
  extinctGeneration: number | null;
  createdAtTick: number;
}

/** Detailed measurements recomputed from current members. */
export interface SpeciesMetrics {
  population: number;
  bestFitness: number;
  avgFitness: number;
  avgNeurons: number;
  avgConnections: number;
  avgSensors: number;
  avgSpeed: number;
  avgMass: number;
  avgLength: number;
  avgAppendages: number;
  avgPredation: number;
  avgEnergy: number;
  diversity: number;
  role: 'predator' | 'prey' | 'mixed';
}

export interface SpeciesSummary extends SpeciesRecord, SpeciesMetrics {
  traits: Record<string, number>;
}

export interface AncestorSummary {
  organismId: number;
  generation: number;
  speciesId: number;
  speciesName: string;
  speciesColor: string;
  neuronCount: number;
  connectionCount: number;
  sensorCount: number;
  mutationCount: number;
  birthTime: number;
  mutationHistory: string[];
}

export interface NetworkNode {
  id: number;
  kind: 'input' | 'hidden' | 'output';
  key: string;
  label: string;
  value: number;
  bias?: number;
  activation?: ActivationName;
  enabled: boolean;
  sensorEnabled?: boolean;
  optionalSensor?: boolean;
}

export interface NetworkEdge {
  innovation: number;
  from: number;
  to: number;
  weight: number;
  learned: number;
  effectiveWeight: number;
  enabled: boolean;
  signal: number;
  recurrent: boolean;
}

export interface NetworkDetails {
  organismId: number;
  genomeId: number;
  generation: number;
  speciesId: number;
  speciesName: string;
  speciesColor: string;
  /** true when this graph is an ancestor snapshot, hence has no live activations */
  isAncestor: boolean;
  neuronCount: number;
  connectionCount: number;
  enabledConnectionCount: number;
  sensorCount: number;
  optionalSensorCount: number;
  nodes: NetworkNode[];
  edges: NetworkEdge[];
  outputs: { key: string; label: string; raw: number; value: number }[];
  inputs: number[];
  hidden: number[];
  rawOutputs: number[];
  lastReward: number;
  totalLearned: number;
  mutationHistory: string[];
  mutationCount: number;
}

export interface SelectedDetails {
  id: number;
  genomeId: number;
  speciesId: number;
  speciesName: string;
  speciesColor: string;
  generation: number;
  age: number;
  birthTime: number;
  parentIds: number[];
  parentSpeciesId: number | null;
  mutationHistory: string[];
  morph: Morphology;
  mass: number;
  volume: number;
  bodyLength: number;
  bodyWidth: number;
  appendageCount: number;
  maxSpeedTrait: number;
  currentSpeed: number;
  depth: number;
  density: number;
  netBuoyancy: number;
  energy: number;
  maxEnergy: number;
  energyRatio: number;
  health: number;
  neural: {
    neurons: number;
    connections: number;
    enabledConnections: number;
    sensors: string[];
    activeInputs: { key: string; label: string; value: number }[];
    outputs: { key: string; label: string; raw: number; value: number }[];
  };
  behaviour: {
    foodConsumed: number;
    foodEnergyConsumed: number;
    distanceTravelled: number;
    kills: number;
    huntAttempts: number;
    huntingSuccess: number;
    predatorEncounters: number;
    predatorEscapes: number;
    survivalTime: number;
    offspring: number;
    collisions: number;
    energySpent: number;
    energyConsumed: number;
    fitness: number;
  };
  genetic: {
    mutationCount: number;
    sensorCount: number;
    majorChanges: string[];
    activation: ActivationName;
    neuronCount: number;
    connectionCount: number;
  };
}

export interface SelectedBundle {
  detail: SelectedDetails;
  network: NetworkDetails;
  compareNetwork: NetworkDetails | null;
  ancestors: AncestorSummary[];
}

export interface OrganismRenderState {
  id: number;
  speciesId: number;
  speciesColor: string;
  x: number;
  y: number;
  z: number;
  yaw: number;
  pitch: number;
  roll: number;
  phase: number;
  stroke: number;
  steer: number;
  trim: number;
  heave: number;
  burst: number;
  morph: Morphology;
  energyRatio: number;
  age: number;
  fitness: number;
  generation: number;
  neuronCount: number;
  connectionCount: number;
  sensorCount: number;
  speed: number;
  role: 'predator' | 'prey';
}

export interface FoodRenderState {
  id: number;
  kind: FoodKind;
  x: number;
  y: number;
  z: number;
  radius: number;
  ratio: number;
}

export interface ActiveEventSummary {
  id: number;
  kind: EnvironmentEventName;
  label: string;
  startTime: number;
  endTime: number;
  remaining: number;
}

export interface LiveEnvironment extends EnvironmentConfig {
  /** effective local current multiplier at mid habitat, 0..~1.4 */
  currentFactor: number;
}

export interface LiveSummary {
  time: number;
  tick: number;
  generation: number;
  maxGeneration: number;
  population: number;
  births: number;
  deaths: number;
  predators: number;
  prey: number;
  speciesCount: number;
  livingSpecies: number;
  extinctSpecies: number;
  speciesEver: number;
  foodStock: number;
  foodCapacity: number;
  foodPatches: number;
  avgEnergy: number;
  avgAge: number;
  avgSpeed: number;
  maxSpeed: number;
  avgNeurons: number;
  maxNeurons: number;
  avgConnections: number;
  geneticDiversity: number;
  mutationFrequency: number;
  speciations: number;
  extinctionRate: number;
  totalFoodConsumed: number;
  huntingSuccess: number;
  escapes: number;
  energyEfficiency: number;
  avgFitness: number;
  maxFitness: number;
  environment: LiveEnvironment;
  activeEvents: ActiveEventSummary[];
  adaptive: { enabled: boolean; difficulty: number; lastAssessmentTime: number | null; note: string };
}

export interface StatsSample {
  time: number;
  generation: number;
  population: number;
  births: number;
  deaths: number;
  predators: number;
  prey: number;
  speciesCount: number;
  extinctSpecies: number;
  avgNeurons: number;
  maxNeurons: number;
  avgConnections: number;
  geneticDiversity: number;
  mutationFrequency: number;
  speciations: number;
  extinctionRate: number;
  avgSpeed: number;
  maxSpeed: number;
  avgDistance: number;
  foodConsumed: number;
  foodEfficiency: number;
  escapes: number;
  huntingSuccess: number;
  avgFitness: number;
  maxFitness: number;
  energyEfficiency: number;
  avgEnergy: number;
  foodStock: number;
  avgMass: number;
  avgPredation: number;
  speciesPopulations: Record<number, number>;
}

export interface SimEvent {
  id: number;
  time: number;
  generation: number;
  kind: SimEventKind;
  severity: EventSeverity;
  text: string;
}

export interface Snapshot {
  time: number;
  tick: number;
  generation: number;
  maxGeneration: number;
  playing: boolean;
  speed: number;
  world: WorldConfig;
  seed: number;
  mode: ExperimentMode;
  environment: LiveEnvironment;
  summary: LiveSummary;
  organisms: OrganismRenderState[];
  foods: FoodRenderState[];
  selected: SelectedBundle | null;
  statsVersion: number;
  eventVersion: number;
}

export interface AnalyticsBundle {
  summary: LiveSummary;
  species: SpeciesSummary[];
  history: StatsSample[];
  events: SimEvent[];
  config: SimulationConfig;
  statsVersion: number;
  eventVersion: number;
}

export interface SerializedSimulation {
  version: number;
  config: SimulationConfig;
  seed: number;
  rngState: number;
  time: number;
  tick: number;
  nextOrganismId: number;
  nextGenomeId: number;
  nextSpeciesId: number;
  nextFoodId: number;
  nextEventId: number;
  nextInnovation: number;
  /** global connection-pair -> innovation registry (shared by add-connection events) */
  innovationRegistry?: Record<string, number>;
  nextEventInstanceId: number;
  selectedId: number | null;
  viewAncestorId: number | null;
  compareOrganismId: number | null;
  generation: number;
  maxGeneration: number;
  organisms: Organism[];
  foods: FoodPatch[];
  species: SpeciesRecord[];
  lineages: Record<string, LineageRecord>;
  lineageOrder: number[];
  events: SimEvent[];
  history: StatsSample[];
  activeEvents: TimedEnvironmentEvent[];
  counters: EngineCounters;
  statsVersion: number;
  eventVersion: number;
  lastSampleTime: number;
  lastBirthSpeciesId: number | null;
  adaptive: AdaptiveState;
  lastStats: StatsSample | null;
}

export interface LineageRecord {
  organismId: number;
  genomeId: number;
  generation: number;
  speciesId: number;
  parentIds: number[];
  parentSpeciesId: number | null;
  birthTime: number;
  mutationHistory: string[];
  genome: Genome;
}

export interface EngineCounters {
  births: number;
  deaths: number;
  totalFoodConsumed: number;
  totalFoodEnergyConsumed: number;
  totalEnergySpent: number;
  totalMutations: number;
  totalDistance: number;
  totalKills: number;
  totalHuntAttempts: number;
  totalEncounters: number;
  totalEscapes: number;
  speciations: number;
  speciesEver: number;
  extinctions: number;
  predatorIntroductions: number;
}

export interface TimedEnvironmentEvent {
  instanceId: number;
  kind: EnvironmentEventName;
  label: string;
  startTime: number;
  endTime: number;
  effects: EnvironmentEffects;
}

export interface EnvironmentEffects {
  foodMul?: number;
  tempAdd?: number;
  currentAdd?: number;
  currentMul?: number;
  lightMul?: number;
  clarityMul?: number;
  pollutionAdd?: number;
  oxygenAdd?: number;
  algaeMul?: number;
}

export interface AdaptiveState {
  enabled: boolean;
  interval: number;
  difficulty: number;
  lastAssessmentTime: number | null;
  lastWindowFoodPerCapita: number;
  lastWindowSurvival: number;
  lastWindowMeanSpeed: number;
  lastWindowMeanEnergy: number;
  note: string;
}
