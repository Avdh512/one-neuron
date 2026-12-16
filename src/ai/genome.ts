import { RNG } from '../core/rng';
import { ACTUATOR_INDEX, ACTUATOR_COUNT, SENSOR_COUNT, clamp } from './constants';
import { COLOR_PALETTE, paletteHueFor } from '../organisms/palette';

export interface NeuronGene {
  id: number;
  activation: number;
  bias: number;
}

export interface ConnectionGene {
  innov: number;
  from: number;
  to: number;
  weight: number;
}

export interface AppendageGene {
  span: number;
  chord: number;
  restAngle: number;
  posT: number;
  flex: number;
  flapAmp: number;
  flapFreq: number;
  basePitch: number;
  muscle: number;
}

export interface Morphology {
  length: number;
  width: number;
  height: number;
  density: number;
  hue: number;
  appendages: AppendageGene[];
}

export interface Genome {
  id: string;
  neurons: NeuronGene[];
  connections: ConnectionGene[];
  outputBias: number[];
  morph: Morphology;
}

export const WING_CHORD_MIN = 0.05;
export const MAX_APPENDAGE_PAIRS = 5;
export const MAX_CONNECTIONS = 420;
export const MAX_NEURONS = 90;
export const WEIGHT_LIMIT = 8;

export const MORPH_RANGES = {
  length: [0.12, 0.95] as [number, number],
  width: [0.08, 0.62] as [number, number],
  height: [0.06, 0.55] as [number, number],
  density: [45, 300] as [number, number],
};

export const APPENDAGE_RANGES = {
  span: [0.05, 2.2] as [number, number],
  chord: [0.012, 1.8] as [number, number],
  restAngle: [-1.25, 1.15] as [number, number],
  posT: [-0.42, 0.42] as [number, number],
  flex: [0.05, 1] as [number, number],
  flapAmp: [0.1, 1.45] as [number, number],
  flapFreq: [1.5, 10] as [number, number],
  basePitch: [-0.2, 0.7] as [number, number],
  muscle: [0.25, 1.8] as [number, number],
};

export const FOUNDER_OUTPUT_BIAS = [0.8, 0, 0, 0, 0, 0, 0];

export function defaultOutputBias(): number[] {
  const b = new Array<number>(ACTUATOR_COUNT).fill(0);
  b[ACTUATOR_INDEX.forward] = 0.8;
  return b;
}

export function genomeIdFromSerial(serial: number): string {
  return `G-${serial.toString(36).toUpperCase().padStart(4, '0')}`;
}

export function createFounderMorphology(rng: RNG): Morphology {
  // Spherical, limbless blobs with clearly visible individual variation in size,
  // roundness, density and colour. Still recognisably the same primitive body plan.
  const size = 0.16 + rng.next() * 0.105; // 16–26.5 cm adult length
  const widthRatio = 0.8 + rng.next() * 0.34; // 0.80–1.14 × length
  const flatness = 0.72 + rng.next() * 0.24; // height / width
  return {
    length: size,
    width: size * widthRatio,
    height: size * widthRatio * flatness,
    density: 68 + rng.next() * 46,
    hue: COLOR_PALETTE[rng.int(0, COLOR_PALETTE.length - 1)].hue,
    appendages: [],
  };
}

/**
 * One computational neuron. Sensors and actuators are I/O devices, not neurons.
 * The single neuron reads food proximity, food bearing and energy, and modulates
 * a forward drive and a turning drive. Everything else must be mutated.
 */
export function createFounderGenome(registry: import('./innovation').InnovationRegistry, rng: RNG, id: string): Genome {
  const neuronId = registry.newNeuronId();
  const neuron: NeuronGene = {
    id: neuronId,
    activation: 0, // tanh
    bias: rng.gaussian(0, 0.22),
  };
  const conn = (from: number, to: number, weight: number): ConnectionGene => ({
    innov: registry.getInnov(from, to),
    from,
    to,
    weight,
  });
  const connections: ConnectionGene[] = [
    conn(0, neuronId, rng.gaussian(0, 1.65)), // foodProx -> neuron
    conn(1, neuronId, rng.gaussian(0, 1.85)), // foodBearingSin -> neuron
    conn(4, neuronId, rng.gaussian(0, 1.15)), // energy -> neuron
    conn(neuronId, 100 + ACTUATOR_INDEX.forward, rng.gaussian(0, 0.95)),
    conn(neuronId, 100 + ACTUATOR_INDEX.turn, rng.gaussian(0, 1.7)),
  ];
  return {
    id,
    neurons: [neuron],
    connections,
    outputBias: FOUNDER_OUTPUT_BIAS.slice(),
    morph: createFounderMorphology(rng),
  };
}

export function cloneAppendage(a: AppendageGene): AppendageGene {
  return { ...a };
}

export function cloneMorphology(m: Morphology): Morphology {
  return {
    length: m.length,
    width: m.width,
    height: m.height,
    density: m.density,
    hue: m.hue,
    appendages: m.appendages.map(cloneAppendage),
  };
}

export function cloneNeuron(n: NeuronGene): NeuronGene {
  return { ...n };
}

export function cloneConnection(c: ConnectionGene): ConnectionGene {
  return { ...c };
}

export function cloneGenome(g: Genome, newId?: string): Genome {
  return {
    id: newId ?? g.id,
    neurons: g.neurons.map(cloneNeuron),
    connections: g.connections.map(cloneConnection),
    outputBias: g.outputBias.slice(),
    morph: cloneMorphology(g.morph),
  };
}

export function clampGenome(g: Genome): void {
  g.morph.length = clamp(g.morph.length, MORPH_RANGES.length[0], MORPH_RANGES.length[1]);
  g.morph.width = clamp(g.morph.width, MORPH_RANGES.width[0], MORPH_RANGES.width[1]);
  g.morph.height = clamp(g.morph.height, MORPH_RANGES.height[0], MORPH_RANGES.height[1]);
  g.morph.density = clamp(g.morph.density, MORPH_RANGES.density[0], MORPH_RANGES.density[1]);
  g.morph.hue = paletteHueFor(g.morph.hue);
  if (g.morph.appendages.length > MAX_APPENDAGE_PAIRS) g.morph.appendages.length = MAX_APPENDAGE_PAIRS;
  for (const a of g.morph.appendages) {
    a.span = clamp(a.span, APPENDAGE_RANGES.span[0], APPENDAGE_RANGES.span[1]);
    a.chord = clamp(a.chord, APPENDAGE_RANGES.chord[0], APPENDAGE_RANGES.chord[1]);
    a.restAngle = clamp(a.restAngle, APPENDAGE_RANGES.restAngle[0], APPENDAGE_RANGES.restAngle[1]);
    a.posT = clamp(a.posT, APPENDAGE_RANGES.posT[0], APPENDAGE_RANGES.posT[1]);
    a.flex = clamp(a.flex, APPENDAGE_RANGES.flex[0], APPENDAGE_RANGES.flex[1]);
    a.flapAmp = clamp(a.flapAmp, APPENDAGE_RANGES.flapAmp[0], APPENDAGE_RANGES.flapAmp[1]);
    a.flapFreq = clamp(a.flapFreq, APPENDAGE_RANGES.flapFreq[0], APPENDAGE_RANGES.flapFreq[1]);
    a.basePitch = clamp(a.basePitch, APPENDAGE_RANGES.basePitch[0], APPENDAGE_RANGES.basePitch[1]);
    a.muscle = clamp(a.muscle, APPENDAGE_RANGES.muscle[0], APPENDAGE_RANGES.muscle[1]);
  }
  for (const n of g.neurons) n.bias = clamp(n.bias, -6, 6);
  for (const c of g.connections) c.weight = clamp(c.weight, -WEIGHT_LIMIT, WEIGHT_LIMIT);
  for (let i = 0; i < g.outputBias.length; i++) g.outputBias[i] = clamp(g.outputBias[i], -4, 4);
  if (g.outputBias.length < ACTUATOR_COUNT) {
    while (g.outputBias.length < ACTUATOR_COUNT) g.outputBias.push(0);
  }
  // Keep only references to existing nodes and never allow I/O nodes to be used incorrectly.
  const neuronIds = new Set(g.neurons.map((n) => n.id));
  g.connections = g.connections.filter((c) => {
    const fromOk = (c.from >= 0 && c.from < SENSOR_COUNT) || neuronIds.has(c.from);
    const toOk = neuronIds.has(c.to) || (c.to >= 100 && c.to < 100 + ACTUATOR_COUNT);
    return fromOk && toOk && c.from !== c.to;
  });
}

export function isWingAppendage(a: AppendageGene): boolean {
  return a.chord >= WING_CHORD_MIN;
}

export function appendageType(a: AppendageGene): 'limb' | 'fin' | 'wing' {
  if (a.chord >= 0.16) return 'wing';
  if (a.chord >= WING_CHORD_MIN) return 'fin';
  return 'limb';
}

/** Small, deterministic structural hash used for view signatures. */
export function genomeStructureSignature(g: Genome): string {
  const conn = g.connections.map((c) => `${c.innov}:${c.from}>${c.to}`).join(',');
  const neu = g.neurons.map((n) => `${n.id}:${n.activation}`).join(',');
  return `${g.id}|${neu}|${conn}|${g.morph.appendages.length}`;
}
