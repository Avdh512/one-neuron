import { RNG } from '../core/rng';
import type { SimConfig } from '../core/config';
import {
  ACTUATOR_COUNT,
  ACTUATOR_NODE_BASE,
  NEURON_NODE_MIN,
  SENSOR_COUNT,
  clamp,
} from './constants';
import {
  APPENDAGE_RANGES,
  AppendageGene,
  Genome,
  MAX_APPENDAGE_PAIRS,
  MAX_CONNECTIONS,
  MAX_NEURONS,
  WEIGHT_LIMIT,
  WING_CHORD_MIN,
  clampGenome,
} from './genome';
import { InnovationRegistry } from './innovation';
import { COLOR_PALETTE, paletteIndexForHue } from '../organisms/palette';

function effective(rate: number, cfg: SimConfig): number {
  return clamp(rate * cfg.mutationRate, 0, 1);
}

/** A fresh, undifferentiated appendage bud. It is not yet a leg or a wing. */
export function createAppendageBud(rng: RNG): AppendageGene {
  // Most buds are modest. Roughly one in ten is a larger-effect membrane bud,
  // giving selection a chance to act on a proto-wing before refinement.
  if (rng.next() < 0.1) {
    return {
      span: rng.range(0.28, 0.62),
      chord: rng.range(0.08, 0.22),
      restAngle: rng.range(-0.45, 0.55),
      posT: rng.range(-0.3, 0.3),
      flex: rng.range(0.35, 0.9),
      flapAmp: rng.range(0.45, 1.15),
      flapFreq: rng.range(3.0, 7.2),
      basePitch: rng.range(0.04, 0.3),
      muscle: rng.range(0.5, 1.25),
    };
  }
  const restAngle = rng.range(-1.0, 0.35);
  return {
    span: rng.range(0.075, 0.17),
    chord: rng.next() < 0.2 ? rng.range(0.05, 0.085) : rng.range(0.013, 0.032),
    restAngle,
    posT: rng.range(-0.34, 0.34),
    flex: rng.range(0.25, 0.85),
    flapAmp: rng.range(0.3, 0.9),
    flapFreq: rng.range(3.0, 6.8),
    basePitch: rng.range(0.02, 0.3),
    muscle: rng.range(0.4, 1.15),
  };
}

function perturb(value: number, sigma: number, rng: RNG, largeChance = 0.06): number {
  return value + rng.gaussian(0, sigma) * (rng.chance(largeChance) ? 3.2 : 1);
}

export function mutateMorphology(morph: Genome['morph'], rng: RNG, cfg: SimConfig): void {
  const rate = effective(cfg.morphMutationRate, cfg);
  const chromRate = effective(cfg.morphMutationRate * 0.88, cfg);

  if (rng.chance(rate)) morph.length = perturb(morph.length, 0.018, rng);
  if (rng.chance(rate)) morph.width = perturb(morph.width, 0.017, rng);
  if (rng.chance(rate)) morph.height = perturb(morph.height, 0.015, rng);
  if (rng.chance(rate)) morph.density = perturb(morph.density, 9, rng);
  // Colour is a discrete, heritable palette choice (five colour families only).
  if (rng.chance(effective(cfg.morphMutationRate * 0.32, cfg))) {
    const current = paletteIndexForHue(morph.hue);
    const newColor = rng.chance(0.5) ? (current + 1 + rng.int(0, COLOR_PALETTE.length - 2)) % COLOR_PALETTE.length : rng.int(0, COLOR_PALETTE.length - 1);
    morph.hue = COLOR_PALETTE[newColor].hue;
  }

  for (const a of morph.appendages) {
    if (rng.chance(chromRate)) {
      const mode = rng.next();
      if (mode < 0.2) a.span = clamp(a.span * Math.exp(rng.gaussian(0, 0.22)), APPENDAGE_RANGES.span[0], APPENDAGE_RANGES.span[1]);
      else a.span += rng.gaussian(0, 0.03);
    }
    if (rng.chance(chromRate)) {
      // Chord changes multiplicatively so a thin limb can, over generations, become a membrane.
      const mode = rng.next();
      if (mode < 0.64) a.chord *= Math.exp(rng.gaussian(0, 0.52));
      else if (mode < 0.94) a.chord += rng.gaussian(0, 0.018);
      else a.chord *= 1.95;
    }
    if (rng.chance(chromRate)) a.restAngle += rng.gaussian(0, 0.12);
    if (rng.chance(chromRate * 0.65)) a.posT += rng.gaussian(0, 0.05);
    if (rng.chance(chromRate)) a.flex += rng.gaussian(0, 0.08);
    if (rng.chance(chromRate)) a.flapAmp += rng.gaussian(0, 0.1);
    if (rng.chance(chromRate)) a.flapFreq += rng.gaussian(0, 0.45);
    if (rng.chance(chromRate)) a.basePitch += rng.gaussian(0, 0.06);
    if (rng.chance(chromRate)) a.muscle += rng.gaussian(0, 0.1);
  }

  if (rng.chance(effective(cfg.appendageAddRate, cfg)) && morph.appendages.length < MAX_APPENDAGE_PAIRS) {
    morph.appendages.push(createAppendageBud(rng));
  }
  if (
    rng.chance(effective(cfg.appendageDeleteRate, cfg)) &&
    morph.appendages.length > 0
  ) {
    morph.appendages.splice(rng.int(0, morph.appendages.length - 1), 1);
  }
}

function addConnection(g: Genome, registry: InnovationRegistry, rng: RNG): boolean {
  if (g.connections.length >= MAX_CONNECTIONS) return false;
  const sources: number[] = [];
  for (let s = 0; s < SENSOR_COUNT; s++) sources.push(s);
  for (const n of g.neurons) sources.push(n.id);
  const targets: number[] = [];
  for (const n of g.neurons) targets.push(n.id);
  for (let a = 0; a < ACTUATOR_COUNT; a++) targets.push(ACTUATOR_NODE_BASE + a);
  if (targets.length === 0) return false;

  for (let attempt = 0; attempt < 18; attempt++) {
    const from = rng.pick(sources);
    const to = rng.pick(targets);
    if (from === to) continue;
    if (from >= NEURON_NODE_MIN && to >= NEURON_NODE_MIN) {
      // Recurrent links are allowed, but keep them rarer than feed-forward links.
      if (rng.next() < 0.55) continue;
    }
    if (g.connections.some((c) => c.from === from && c.to === to)) continue;
    g.connections.push({
      innov: registry.getInnov(from, to),
      from,
      to,
      weight: rng.gaussian(0, 1.0),
    });
    return true;
  }
  return false;
}

function addNeuron(g: Genome, registry: InnovationRegistry, rng: RNG): boolean {
  if (g.neurons.length >= MAX_NEURONS || g.connections.length >= MAX_CONNECTIONS - 1) return false;
  if (g.connections.length === 0) return false;
  const idx = rng.int(0, g.connections.length - 1);
  const old = g.connections[idx];
  const newId = registry.newNeuronId();
  const actRoll = rng.next();
  const activation = actRoll < 0.68 ? 0 : actRoll < 0.86 ? 1 : actRoll < 0.93 ? 3 : actRoll < 0.97 ? 2 : 5;
  g.neurons.push({ id: newId, activation, bias: rng.gaussian(0, 0.2) });
  g.connections.splice(idx, 1);
  g.connections.push({ innov: registry.getInnov(old.from, newId), from: old.from, to: newId, weight: 1 });
  g.connections.push({
    innov: registry.getInnov(newId, old.to),
    from: newId,
    to: old.to,
    weight: clamp(old.weight, -WEIGHT_LIMIT, WEIGHT_LIMIT),
  });
  return true;
}

function deleteConnection(g: Genome, rng: RNG): boolean {
  if (g.connections.length <= 1) return false;
  // Prefer deleting redundant or very weak connections slightly more often.
  let idx = rng.int(0, g.connections.length - 1);
  if (rng.chance(0.35)) {
    let bestIdx = idx;
    let bestAbs = Math.abs(g.connections[idx].weight);
    for (let k = 0; k < 3; k++) {
      const j = rng.int(0, g.connections.length - 1);
      const aw = Math.abs(g.connections[j].weight);
      if (aw < bestAbs) {
        bestAbs = aw;
        bestIdx = j;
      }
    }
    idx = bestIdx;
  }
  g.connections.splice(idx, 1);
  return true;
}

export function pruneUnusedNeurons(g: Genome): void {
  const used = new Set<number>();
  for (const c of g.connections) {
    if (c.from >= NEURON_NODE_MIN) used.add(c.from);
    if (c.to >= NEURON_NODE_MIN) used.add(c.to);
  }
  g.neurons = g.neurons.filter((n) => used.has(n.id));
}

export function mutateGenome(g: Genome, registry: InnovationRegistry, rng: RNG, cfg: SimConfig): void {
  const master = cfg.mutationRate;
  if (master <= 0) return;

  // 1. Weight mutations on existing connections.
  for (const c of g.connections) {
    if (rng.chance(effective(cfg.weightMutationRate, cfg))) {
      if (rng.chance(cfg.weightPerturbChance)) {
        c.weight += rng.gaussian(0, cfg.weightStep * (rng.chance(0.08) ? 3.5 : 1));
      } else {
        c.weight = rng.gaussian(0, 1.25);
      }
      c.weight = clamp(c.weight, -WEIGHT_LIMIT, WEIGHT_LIMIT);
    }
  }

  // 2. Neuron and actuator biases.
  for (const n of g.neurons) {
    if (rng.chance(effective(cfg.biasMutationRate, cfg))) {
      n.bias += rng.gaussian(0, cfg.biasStep);
      n.bias = clamp(n.bias, -6, 6);
    }
  }
  for (let a = 0; a < ACTUATOR_COUNT; a++) {
    if (rng.chance(effective(cfg.biasMutationRate, cfg))) {
      if (rng.chance(cfg.weightPerturbChance)) g.outputBias[a] += rng.gaussian(0, cfg.biasStep);
      else g.outputBias[a] = rng.gaussian(0, 0.55);
      g.outputBias[a] = clamp(g.outputBias[a], -4, 4);
    }
  }

  // 3. Activation function mutation.
  if (rng.chance(effective(cfg.activationMutationRate, cfg)) && g.neurons.length > 0) {
    const n = rng.pick(g.neurons);
    let next = rng.int(0, 5);
    if (next === n.activation) next = (next + 1) % 6;
    n.activation = next;
  }

  // 4. Structural mutations.
  if (rng.chance(effective(cfg.addConnectionRate, cfg))) addConnection(g, registry, rng);
  if (rng.chance(effective(cfg.addNeuronRate, cfg))) addNeuron(g, registry, rng);
  if (rng.chance(effective(cfg.deleteConnectionRate, cfg))) deleteConnection(g, rng);
  pruneUnusedNeurons(g);

  // 5. Morphology.
  mutateMorphology(g.morph, rng, cfg);

  clampGenome(g);
}

export function isWingMutation(a: AppendageGene): boolean {
  return a.chord >= WING_CHORD_MIN;
}
