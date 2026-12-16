import { RNG } from '../core/rng';
import type { SimConfig } from '../core/config';
import {
  ACTUATOR_COUNT,
  NEURON_NODE_MIN,
  clamp,
} from './constants';
import {
  APPENDAGE_RANGES,
  AppendageGene,
  ConnectionGene,
  Genome,
  NeuronGene,
  clampGenome,
  cloneAppendage,
} from './genome';
import { InnovationRegistry } from './innovation';

void NEURON_NODE_MIN;

/**
 * NEAT-style crossover: matching genes are inherited randomly (weights blended),
 * disjoint and excess genes come from the fitter parent. Morphology genes are
 * blended, while appendage count follows the fitter parent.
 */
export function crossoverGenomes(
  p1: Genome,
  p2: Genome,
  fitness1: number,
  fitness2: number,
  rng: RNG,
  _registry: InnovationRegistry,
  _cfg: SimConfig,
): Genome {
  let fitter: Genome;
  let other: Genome;
  if (fitness1 > fitness2) {
    fitter = p1;
    other = p2;
  } else if (fitness2 > fitness1) {
    fitter = p2;
    other = p1;
  } else {
    // Equal fitness: pick a random parent as the structural reference.
    fitter = rng.chance(0.5) ? p1 : p2;
    other = fitter === p1 ? p2 : p1;
  }

  const otherByInnov = new Map<number, ConnectionGene>();
  for (const c of other.connections) otherByInnov.set(c.innov, c);

  const connections: ConnectionGene[] = [];
  const usedNeuronIds = new Set<number>();
  const fitterByInnov = new Map<number, ConnectionGene>();
  for (const c of fitter.connections) fitterByInnov.set(c.innov, c);

  const pushConn = (c: ConnectionGene, weight: number) => {
    connections.push({ innov: c.innov, from: c.from, to: c.to, weight: clamp(weight, -8, 8) });
    if (c.from >= NEURON_NODE_MIN) usedNeuronIds.add(c.from);
    if (c.to >= NEURON_NODE_MIN) usedNeuronIds.add(c.to);
  };

  for (const c of fitter.connections) {
    const m = otherByInnov.get(c.innov);
    if (m) {
      const weight = rng.chance(0.5) ? c.weight : (c.weight + m.weight) / 2;
      pushConn(c, weight);
    } else {
      // Disjoint or excess gene from the fitter parent.
      pushConn(c, c.weight);
    }
  }
  void fitterByInnov;
  void otherByInnov;

  const p1Neurons = new Map<number, NeuronGene>(p1.neurons.map((n) => [n.id, n]));
  const p2Neurons = new Map<number, NeuronGene>(p2.neurons.map((n) => [n.id, n]));
  const neurons: NeuronGene[] = [];
  for (const id of usedNeuronIds) {
    const a = p1Neurons.get(id);
    const b = p2Neurons.get(id);
    if (a && b) {
      neurons.push({
        id,
        activation: rng.chance(0.5) ? a.activation : b.activation,
        bias: clamp(rng.chance(0.5) ? a.bias : (a.bias + b.bias) / 2, -6, 6),
      });
    } else if (a) {
      neurons.push({ ...a });
    } else if (b) {
      neurons.push({ ...b });
    }
  }
  neurons.sort((x, y) => x.id - y.id);

  const outputBias: number[] = new Array(ACTUATOR_COUNT).fill(0);
  for (let i = 0; i < ACTUATOR_COUNT; i++) {
    const a = fitter.outputBias[i] ?? 0;
    const b = other.outputBias[i] ?? 0;
    outputBias[i] = clamp(rng.chance(0.5) ? a : (a + b) / 2, -4, 4);
  }

  const m1 = p1.morph;
  const m2 = p2.morph;
  const blend = (a: number, b: number) => {
    const r = rng.next();
    if (r < 0.5) return (a + b) / 2;
    return r < 0.75 ? a : b;
  };
  const fm = fitter.morph;
  const om = other.morph;
  const appendageCount = Math.min(fm.appendages.length, 5);
  const appendages: AppendageGene[] = [];
  for (let i = 0; i < appendageCount; i++) {
    const fa = fm.appendages[i];
    const oa = om.appendages[i];
    if (!oa) {
      appendages.push(cloneAppendage(fa));
      continue;
    }
    const g: AppendageGene = {
      span: clamp(blend(fa.span, oa.span), APPENDAGE_RANGES.span[0], APPENDAGE_RANGES.span[1]),
      chord: clamp(blend(fa.chord, oa.chord), APPENDAGE_RANGES.chord[0], APPENDAGE_RANGES.chord[1]),
      restAngle: clamp(blend(fa.restAngle, oa.restAngle), APPENDAGE_RANGES.restAngle[0], APPENDAGE_RANGES.restAngle[1]),
      posT: clamp(blend(fa.posT, oa.posT), APPENDAGE_RANGES.posT[0], APPENDAGE_RANGES.posT[1]),
      flex: clamp(blend(fa.flex, oa.flex), APPENDAGE_RANGES.flex[0], APPENDAGE_RANGES.flex[1]),
      flapAmp: clamp(blend(fa.flapAmp, oa.flapAmp), APPENDAGE_RANGES.flapAmp[0], APPENDAGE_RANGES.flapAmp[1]),
      flapFreq: clamp(blend(fa.flapFreq, oa.flapFreq), APPENDAGE_RANGES.flapFreq[0], APPENDAGE_RANGES.flapFreq[1]),
      basePitch: clamp(blend(fa.basePitch, oa.basePitch), APPENDAGE_RANGES.basePitch[0], APPENDAGE_RANGES.basePitch[1]),
      muscle: clamp(blend(fa.muscle, oa.muscle), APPENDAGE_RANGES.muscle[0], APPENDAGE_RANGES.muscle[1]),
    };
    appendages.push(g);
  }

  const child: Genome = {
    id: `x-${p1.id}-${p2.id}`,
    neurons,
    connections,
    outputBias,
    morph: {
      length: clamp(blend(m1.length, m2.length), 0.12, 0.95),
      width: clamp(blend(m1.width, m2.width), 0.08, 0.62),
      height: clamp(blend(m1.height, m2.height), 0.06, 0.55),
      density: clamp(blend(m1.density, m2.density), 45, 300),
      hue: rng.chance(0.5) ? m1.hue : m2.hue,
      appendages,
    },
  };
  clampGenome(child);
  return child;
}
