import { RNG } from '../core/rng';
import {
  DISCRETE_MORPH_BOUNDS,
  MORPH_TRAITS,
  MORPH_TRAIT_BY_KEY,
  clampNumber,
  morphologyVector,
} from '../simulation/morphology';
import {
  CORE_SENSORS,
  NODE_ID,
  OPTIONAL_SENSORS,
  OUTPUTS,
  SENSOR_INDEX,
} from '../simulation/sensors';
import type {
  ActivationName,
  ConnectionGene,
  Genome,
  Morphology,
  NeuronGene,
} from '../simulation/types';
import { ACTIVATIONS, countGenomeStats } from './neuralNetwork';

/**
 * Mutable innovation-number counter, shared by an entire engine run.
 * The optional registry gives the same structural connection the same
 * innovation number whenever it is created independently in different
 * lineages, which is what makes NEAT gene alignment meaningful.
 */
export interface InnovationPool {
  value: number;
  registry?: Record<string, number>;
}

export interface MutationParams {
  mutationRate: number;
  structuralMutationRate: number;
  weightMutationPower: number;
}

const MAX_HIDDEN = 24;
const MAX_CONNECTIONS = 160;
const MAX_OPTIONAL_SENSORS = 6;
const WEIGHT_LIMIT = 4;
const LEARNED_LIMIT = 2.5;

/** Reserved innovation ids used by the canonical founding topology. */
export const INITIAL_INNOVATION = {
  inputToNeuron: (sensorIndex: number) => 1 + sensorIndex,
  neuronToOutput: (outputIndex: number) => 40 + outputIndex,
  poolStart: 100,
} as const;

function connectionInnovation(pool: InnovationPool, from: number, to: number): number {
  if (!pool.registry) pool.registry = {};
  const key = `${from}>${to}`;
  const existing = pool.registry[key];
  if (existing !== undefined) return existing;
  const id = pool.value++;
  pool.registry[key] = id;
  return id;
}

function registerInitialInnovation(pool: InnovationPool, from: number, to: number, id: number): void {
  if (!pool.registry) return;
  const key = `${from}>${to}`;
  if (pool.registry[key] === undefined) pool.registry[key] = id;
}

export function cloneMorphology(m: Morphology): Morphology {
  return { ...m, sensors: { ...m.sensors } };
}

export function cloneGenome(g: Genome): Genome {
  return {
    id: g.id,
    neurons: g.neurons.map((n) => ({ ...n })),
    connections: g.connections.map((c) => ({ ...c })),
    morphology: cloneMorphology(g.morphology),
    mutationCount: g.mutationCount,
  };
}

function nextHiddenId(genome: Genome): number {
  let maxId = NODE_ID.hiddenMin - 1;
  for (const n of genome.neurons) if (n.id > maxId) maxId = n.id;
  return maxId + 1;
}

export function enabledInputNodeIds(genome: Genome): number[] {
  const ids: number[] = CORE_SENSORS.map((s) => NODE_ID.input(SENSOR_INDEX[s.key]));
  for (const def of OPTIONAL_SENSORS) {
    if (genome.morphology.sensors[def.key]) ids.push(NODE_ID.input(SENSOR_INDEX[def.key]));
  }
  return ids;
}

function connectionExists(genome: Genome, from: number, to: number): boolean {
  return genome.connections.some((c) => c.from === from && c.to === to);
}

/**
 * The founding genome.
 *
 * It contains EXACTLY ONE computational neuron. That neuron receives weighted
 * connections from the enabled core sensors (six at birth) and projects to the
 * five motor outputs. There is no hidden reserve network, no scripted policy
 * and no pre-trained controller: all behaviour must pass through this cell.
 */
export function createInitialGenome(
  genomeId: number,
  rng: RNG,
  pool: InnovationPool,
  morphology: Morphology,
): Genome {
  const morph = cloneMorphology(morphology);
  const neuronId = NODE_ID.hiddenMin;
  const neuron: NeuronGene = {
    id: neuronId,
    activation: 'tanh',
    // A slight resting depolarisation gives the primitive body enough motor
    // tone to twitch and drift; it is not a reflex or a behaviour.
    bias: clampNumber(rng.gaussian(0.25, 0.12), 0.05, 0.6),
  };
  const connections: ConnectionGene[] = [];
  const temp: Genome = { id: genomeId, neurons: [neuron], connections, morphology: morph, mutationCount: 0 };
  const inputs = enabledInputNodeIds(temp);
  for (const from of inputs) {
    const sensorIndex = from - 100;
    connections.push({
      innovation: INITIAL_INNOVATION.inputToNeuron(sensorIndex),
      from,
      to: neuronId,
      weight: clampNumber(rng.gaussian(0, 0.62), -1.5, 1.5),
      enabled: true,
      learned: 0,
    });
    registerInitialInnovation(pool, from, neuronId, INITIAL_INNOVATION.inputToNeuron(sensorIndex));
  }
  for (let o = 0; o < OUTPUTS.length; o++) {
    // Stroke and burst output weights start non-negative on average so most
    // founders can actually propel themselves. Steering, trim and heave remain
    // fully random and must be shaped by selection and/or learning.
    let weight: number;
    if (o === 0) weight = clampNumber(rng.gaussian(0.9, 0.28), 0.25, 1.7);
    else if (o === 4) weight = clampNumber(rng.gaussian(0.38, 0.3), -0.2, 1.4);
    else weight = clampNumber(rng.gaussian(0, 0.78), -1.6, 1.6);
    connections.push({
      innovation: INITIAL_INNOVATION.neuronToOutput(o),
      from: neuronId,
      to: NODE_ID.output(o),
      weight,
      enabled: true,
      learned: 0,
    });
    registerInitialInnovation(pool, neuronId, NODE_ID.output(o), INITIAL_INNOVATION.neuronToOutput(o));
  }
  return temp;
}

function mutateWeight(genome: Genome, rng: RNG, mutationRate: number, power: number): number {
  let changed = 0;
  // Per-connection mutation probability scales with the configured mutation
  // rate. A 0.22 rate perturbs roughly 1 in 8 connections per birth.
  const connChance = mutationRate * 0.55;
  const biasChance = mutationRate * 0.35;
  for (const con of genome.connections) {
    if (rng.chance(connChance)) {
      if (rng.chance(0.07)) con.weight = clampNumber(rng.gaussian(0, 0.6), -WEIGHT_LIMIT, WEIGHT_LIMIT);
      else con.weight = clampNumber(con.weight + rng.gaussian(0, power), -WEIGHT_LIMIT, WEIGHT_LIMIT);
      changed++;
    }
  }
  for (const neuron of genome.neurons) {
    if (rng.chance(biasChance)) {
      neuron.bias = clampNumber(neuron.bias + rng.gaussian(0, power * 0.35), -3, 3);
      changed++;
    }
  }
  return changed;
}

interface MorphNote {
  text: string;
}

function mutateMorphology(genome: Genome, mutationRate: number, rng: RNG): MorphNote[] {
  const notes: MorphNote[] = [];
  const m = genome.morphology;
  for (const def of MORPH_TRAITS) {
    if (!rng.chance(mutationRate * 0.34)) continue;
    const old = m[def.key];
    let next = old + rng.gaussian(0, def.step);
    next = clampNumber(next, def.min, def.max);
    if (def.key === 'predation' && old < 0.25 && rng.chance(0.55)) {
      // Becoming a predator is a larger evolutionary step; keep it rare.
      continue;
    }
    if (Math.abs(next - old) > 1e-5) {
      m[def.key] = next;
      notes.push({ text: `${def.label} ${next > old ? '+' : '−'}${Math.abs(next - old).toFixed(def.decimals)}${def.unit ? ' ' + def.unit : ''}` });
    }
  }
  // Discrete body architecture changes.
  if (rng.chance(mutationRate * 0.08)) {
    const dir = rng.chance(0.5) ? 1 : -1;
    const next = clampNumber(m.appendageCount + dir, DISCRETE_MORPH_BOUNDS.appendageCount.min, DISCRETE_MORPH_BOUNDS.appendageCount.max);
    if (next !== m.appendageCount) {
      notes.push({ text: `Appendages ${m.appendageCount} → ${next}` });
      m.appendageCount = next;
    }
  }
  if (rng.chance(mutationRate * 0.06)) {
    const dir = rng.chance(0.5) ? 1 : -1;
    const next = clampNumber(m.segments + dir, DISCRETE_MORPH_BOUNDS.segments.min, DISCRETE_MORPH_BOUNDS.segments.max);
    if (next !== m.segments) {
      notes.push({ text: `Body segments ${m.segments} → ${next}` });
      m.segments = next;
    }
  }
  // Keep all continuous traits inside bounds even for loaded old genomes.
  for (const def of MORPH_TRAITS) m[def.key] = clampNumber(m[def.key], def.min, def.max);
  return notes;
}

function mutateStructure(
  genome: Genome,
  rng: RNG,
  pool: InnovationPool,
  power: number,
): string | null {
  const roll = rng.next();
  const stats = countGenomeStats(genome);
  // Order: add connection, add neuron, delete connection, re-enable, delete
  // neuron, activation, optional sensor toggle.
  // Gene duplication / new wiring is more common than loss, mirroring the
  // observation that most structural mutations are rare and often disruptive.
  if (roll < 0.3) return addConnection(genome, rng, pool, power);
  if (roll < 0.56) return addNeuron(genome, rng, pool);
  if (roll < 0.62) return deleteConnection(genome, rng);
  if (roll < 0.66) return reenableConnection(genome, rng);
  if (roll < 0.68) return deleteNeuron(genome, rng, stats.neurons);
  if (roll < 0.8) return mutateActivation(genome, rng);
  return toggleOptionalSensor(genome, rng, pool);
}

function addConnection(genome: Genome, rng: RNG, pool: InnovationPool, power: number): string | null {
  if (genome.connections.length >= MAX_CONNECTIONS) return null;
  const sources = [...enabledInputNodeIds(genome), ...genome.neurons.map((n) => n.id)];
  const targets = [...genome.neurons.map((n) => n.id), ...OUTPUTS.map((_, o) => NODE_ID.output(o))];
  for (let attempt = 0; attempt < 16; attempt++) {
    const from = rng.pick(sources);
    const to = rng.pick(targets);
    if (from === to) continue;
    if (connectionExists(genome, from, to)) continue;
    genome.connections.push({
      innovation: connectionInnovation(pool, from, to),
      from,
      to,
      weight: clampNumber(rng.gaussian(0, Math.max(0.4, power)), -WEIGHT_LIMIT, WEIGHT_LIMIT),
      enabled: true,
      learned: 0,
    });
    return `New connection ${shortNode(genome, from)} → ${shortNode(genome, to)}`;
  }
  return null;
}

function shortNode(genome: Genome, nodeId: number): string {
  if (nodeId >= 1000 && nodeId < 1000 + OUTPUTS.length) return OUTPUTS[nodeId - 1000]?.label ?? `O${nodeId}`;
  if (nodeId >= 100 && nodeId < 100 + CORE_SENSORS.length + OPTIONAL_SENSORS.length) {
    const idx = nodeId - 100;
    const def = [...CORE_SENSORS, ...OPTIONAL_SENSORS][idx];
    return def?.label ?? `I${nodeId}`;
  }
  const pos = genome.neurons.findIndex((n) => n.id === nodeId);
  return pos >= 0 ? `H${pos + 1}` : `N${nodeId}`;
}

function addNeuron(genome: Genome, rng: RNG, pool: InnovationPool): string | null {
  if (genome.neurons.length >= MAX_HIDDEN) return null;
  if (genome.connections.length + 2 > MAX_CONNECTIONS) return null;
  const enabled = genome.connections.filter((c) => c.enabled);
  if (enabled.length === 0) return null;
  const split = rng.pick(enabled);
  const newId = nextHiddenId(genome);
  const activation = rng.pick(ACTIVATIONS);
  split.enabled = false;
  genome.neurons.push({
    id: newId,
    activation,
    bias: clampNumber(rng.gaussian(0, 0.15), -0.8, 0.8),
  });
  genome.connections.push({
    innovation: connectionInnovation(pool, split.from, newId),
    from: split.from,
    to: newId,
    weight: 1,
    enabled: true,
    learned: 0,
  });
  genome.connections.push({
    innovation: connectionInnovation(pool, newId, split.to),
    from: newId,
    to: split.to,
    weight: clampNumber(split.weight === 0 ? 1 : split.weight, -WEIGHT_LIMIT, WEIGHT_LIMIT),
    enabled: true,
    learned: 0,
  });
  return `Added neuron H${genome.neurons.length} (${activation}, split ${shortNode(genome, split.from)} → ${shortNode(genome, split.to)})`;
}

function deleteConnection(genome: Genome, rng: RNG): string | null {
  const enabled = genome.connections.filter((c) => c.enabled);
  if (enabled.length === 0) return null;
  const victim = rng.pick(enabled);
  victim.enabled = false;
  return `Disabled connection ${shortNode(genome, victim.from)} → ${shortNode(genome, victim.to)}`;
}

function reenableConnection(genome: Genome, rng: RNG): string | null {
  const disabled = genome.connections.filter((c) => !c.enabled);
  if (disabled.length === 0) return null;
  const c = rng.pick(disabled);
  // Make sure any hidden endpoints still exist (deleting a neuron removes its
  // connections, but keep this guard for loaded or hand-edited genomes).
  if (c.from >= NODE_ID.hiddenMin && !genome.neurons.some((n) => n.id === c.from)) return null;
  if (c.to >= NODE_ID.hiddenMin && !genome.neurons.some((n) => n.id === c.to)) return null;
  c.enabled = true;
  return `Re-enabled connection ${shortNode(genome, c.from)} → ${shortNode(genome, c.to)}`;
}

function deleteNeuron(genome: Genome, rng: RNG, neuronCount: number): string | null {
  if (neuronCount <= 1) return null;
  const victim = rng.pick(genome.neurons);
  const idx = genome.neurons.findIndex((n) => n.id === victim.id);
  genome.neurons = genome.neurons.filter((n) => n.id !== victim.id);
  genome.connections = genome.connections.filter((c) => c.from !== victim.id && c.to !== victim.id);
  return `Removed neuron H${idx + 1}`;
}

function mutateActivation(genome: Genome, rng: RNG): string | null {
  const neuron = rng.pick(genome.neurons);
  const options = ACTIVATIONS.filter((a) => a !== neuron.activation);
  const next: ActivationName = rng.pick(options);
  const old = neuron.activation;
  neuron.activation = next;
  return `Activation ${shortNode(genome, neuron.id)}: ${old} → ${next}`;
}

function toggleOptionalSensor(genome: Genome, rng: RNG, pool: InnovationPool): string | null {
  const m = genome.morphology;
  const enabled = OPTIONAL_SENSORS.filter((s) => m.sensors[s.key]);
  const disabled = OPTIONAL_SENSORS.filter((s) => !m.sensors[s.key]);
  let def;
  let turningOn: boolean;
  if (disabled.length > 0 && enabled.length < MAX_OPTIONAL_SENSORS && (enabled.length === 0 || rng.chance(0.6))) {
    def = rng.pick(disabled);
    turningOn = true;
  } else if (enabled.length > 0) {
    def = rng.pick(enabled);
    turningOn = false;
  } else {
    return null;
  }
  m.sensors[def.key] = turningOn;
  if (!turningOn) return `Lost sensor: ${def.label}`;
  let linked = false;
  // A newly evolved sense usually arrives wired to an existing neuron. This
  // keeps sensory mutations immediately meaningful without granting behaviour.
  const from = NODE_ID.input(SENSOR_INDEX[def.key]);
  if (genome.connections.length < MAX_CONNECTIONS) {
    const targets = genome.neurons.map((n) => n.id);
    for (let attempt = 0; attempt < 6; attempt++) {
      const to = rng.pick(targets);
      if (connectionExists(genome, from, to)) continue;
      genome.connections.push({
        innovation: connectionInnovation(pool, from, to),
        from,
        to,
        weight: clampNumber(rng.gaussian(0, 0.5), -1.5, 1.5),
        enabled: true,
        learned: 0,
      });
      linked = true;
      break;
    }
  }
  return `Evolved sensor: ${def.label}${linked ? ' (wired)' : ''}`;
}

/**
 * Mutate a genome. Weight/bias drift happens throughout the network; discrete
 * structural events are gated by structuralMutationRate. No fitness bonus is
 * ever attached to adding neurons – larger brains simply cost more energy.
 */
export function mutateGenome(
  parent: Genome,
  rng: RNG,
  params: MutationParams,
  pool: InnovationPool,
): { genome: Genome; notes: string[] } {
  const genome = cloneGenome(parent);
  const notes: string[] = [];
  const rates = {
    mutationRate: clampNumber(params.mutationRate, 0, 1),
    structuralMutationRate: clampNumber(params.structuralMutationRate, 0, 1),
    weightMutationPower: clampNumber(params.weightMutationPower, 0.02, 1.5),
  };

  const morphNotes = mutateMorphology(genome, rates.mutationRate, rng);
  for (const n of morphNotes) notes.push(n.text);

  // Try a few structural events; the first successful one is recorded.
  const structuralAttempts = rng.chance(rates.structuralMutationRate) ? 1 : 0;
  for (let i = 0; i < structuralAttempts; i++) {
    const note = mutateStructure(genome, rng, pool, rates.weightMutationPower);
    if (note) notes.push(note);
  }

  const weightChanges = mutateWeight(genome, rng, rates.mutationRate, rates.weightMutationPower);
  if (weightChanges === 0 && notes.length === 0) {
    // Guarantee a non-silent mutation when all stochastic gates missed.
    const con = rng.pick(genome.connections);
    if (con) {
      con.weight = clampNumber(con.weight + rng.gaussian(0, rates.weightMutationPower * 2), -WEIGHT_LIMIT, WEIGHT_LIMIT);
      notes.push('Synaptic weight drift');
    }
  } else if (notes.length === 0) {
    notes.push('Synaptic weights adjusted');
  } else if (notes.length > 0) {
    // Keep the most informative structural/morphology notes first.
    const structural = notes.filter((n) => !n.startsWith('Synaptic'));
    if (structural.length > 0) notes.unshift(`Synaptic weights tuned (${weightChanges} sites)`);
  }

  genome.mutationCount += 1;
  return { genome, notes: notes.slice(0, 8) };
}

/**
 * NEAT-style crossover. Matching genes come from the fitter parent (ties
 * random); disjoint and excess genes come only from the fitter. Morphology is
 * blended trait-by-trait, and the caller applies the chosen lifetime-learning
 * inheritance model to the `learned` offsets.
 */
export function crossoverGenomes(
  parentA: Genome,
  parentB: Genome,
  aIsFitter: boolean,
  rng: RNG,
  childGenomeId: number,
): Genome {
  const fitter = aIsFitter ? parentA : parentB;
  const other = aIsFitter ? parentB : parentA;
  const otherByInnov = new Map<number, ConnectionGene>();
  for (const c of other.connections) otherByInnov.set(c.innovation, c);
  const connections: ConnectionGene[] = [];
  for (const fitterGene of fitter.connections) {
    const otherGene = otherByInnov.get(fitterGene.innovation);
    if (otherGene) {
      const source = rng.chance(0.72) ? fitterGene : otherGene;
      const enabled = fitterGene.enabled && otherGene.enabled ? true : rng.chance(0.25) ? false : fitterGene.enabled;
      connections.push({
        innovation: fitterGene.innovation,
        from: fitterGene.from,
        to: fitterGene.to,
        weight: source.weight,
        enabled,
        learned: 0,
      });
    } else {
      connections.push({
        innovation: fitterGene.innovation,
        from: fitterGene.from,
        to: fitterGene.to,
        weight: fitterGene.weight,
        enabled: fitterGene.enabled,
        learned: 0,
      });
    }
  }

  // Neuron genes: hidden ids present in the fitter; activation/bias mostly from
  // fitter, occasionally from a matching gene in the other parent.
  const otherNeurons = new Map(other.neurons.map((n) => [n.id, n]));
  const neurons: NeuronGene[] = fitter.neurons.map((ng) => {
    const og = otherNeurons.get(ng.id);
    if (og && rng.chance(0.25)) {
      return { id: ng.id, activation: rng.chance(0.5) ? ng.activation : og.activation, bias: og.bias };
    }
    return { ...ng };
  });
  const neuronIds = new Set(neurons.map((n) => n.id));
  const validConnections = connections.filter((c) => {
    const fromOk = c.from < NODE_ID.hiddenMin || neuronIds.has(c.from);
    const toOk = c.to < NODE_ID.hiddenMin || neuronIds.has(c.to);
    return fromOk && toOk;
  });

  const morph = blendMorphology(fitter.morphology, other.morphology, rng);
  const result: Genome = {
    id: childGenomeId,
    neurons,
    connections: validConnections,
    morphology: morph,
    mutationCount: Math.max(fitter.mutationCount, other.mutationCount),
  };
  // Final topology validation.
  if (result.neurons.length === 0) {
    const fallback = cloneGenome(fitter);
    fallback.id = childGenomeId;
    return fallback;
  }
  return result;
}

function blendMorphology(a: Morphology, b: Morphology, rng: RNG): Morphology {
  const child = cloneMorphology(a);
  for (const def of MORPH_TRAITS) {
    const blend = a[def.key] * 0.6 + b[def.key] * 0.4;
    child[def.key] = clampNumber(blend + rng.gaussian(0, def.step * 0.035), def.min, def.max);
  }
  child.segments = rng.chance(0.65) ? a.segments : b.segments;
  child.appendageCount = rng.chance(0.65) ? a.appendageCount : b.appendageCount;
  const keys = new Set([...Object.keys(a.sensors), ...Object.keys(b.sensors)]);
  const sensors: Record<string, boolean> = {};
  let count = 0;
  for (const key of keys) {
    const hasA = !!a.sensors[key];
    const hasB = !!b.sensors[key];
    let on = false;
    if (hasA && hasB) on = true;
    else if (hasA || hasB) on = rng.chance(0.6);
    if (on && count < MAX_OPTIONAL_SENSORS) {
      sensors[key] = true;
      count++;
    }
  }
  child.sensors = sensors;
  return child;
}

/**
 * Compatibility distance used by the speciation engine. It combines neural
 * topology/weights, activation functions, evolved senses and morphology.
 * This measures divergence, not intelligence.
 */
export function compatibilityDistance(a: Genome, b: Genome): number {
  const mapA = new Map(a.connections.map((c) => [c.innovation, c]));
  const mapB = new Map(b.connections.map((c) => [c.innovation, c]));
  let matching = 0;
  let weightDiff = 0;
  let disjoint = 0;
  for (const [innov, ca] of mapA) {
    const cb = mapB.get(innov);
    if (cb) {
      matching++;
      weightDiff += Math.abs(ca.weight - cb.weight);
    } else {
      disjoint++;
    }
  }
  for (const innov of mapB.keys()) {
    if (!mapA.has(innov)) disjoint++;
  }
  const n = Math.max(1, mapA.size, mapB.size);
  const connDist = (0.9 * weightDiff + 1.0 * disjoint) / Math.max(1, n < 20 ? Math.min(n, 20) : n);

  const neuronsA = new Map(a.neurons.map((n) => [n.id, n]));
  let actMismatch = 0;
  let neuronDiffCount = 0;
  for (const nb of b.neurons) {
    const na = neuronsA.get(nb.id);
    if (!na) neuronDiffCount++;
    else if (na.activation !== nb.activation || Math.abs(na.bias - nb.bias) > 0.2) neuronDiffCount += 0.5;
  }
  for (const na of a.neurons) if (!b.neurons.some((n) => n.id === na.id)) neuronDiffCount += 0.5;
  actMismatch = neuronDiffCount / Math.max(1, Math.max(a.neurons.length, b.neurons.length));

  const allOptional = OPTIONAL_SENSORS;
  let sensorDiff = 0;
  for (const s of allOptional) {
    if (!!a.morphology.sensors[s.key] !== !!b.morphology.sensors[s.key]) sensorDiff++;
  }

  const va = morphologyVector(a.morphology);
  const vb = morphologyVector(b.morphology);
  let sumSq = 0;
  for (let i = 0; i < va.length; i++) sumSq += (va[i] - vb[i]) ** 2;
  const morphRms = Math.sqrt(sumSq / va.length);

  return connDist + 0.5 * actMismatch + 0.28 * sensorDiff + 1.1 * morphRms;
}

/** RMS distance in morphology space, useful for within-species diversity. */
export function morphologyDistance(a: Genome, b: Genome): number {
  const va = morphologyVector(a.morphology);
  const vb = morphologyVector(b.morphology);
  let sumSq = 0;
  for (let i = 0; i < va.length; i++) sumSq += (va[i] - vb[i]) ** 2;
  return Math.sqrt(sumSq / va.length);
}

/**
 * Apply an inheritance model to a newborn's lifetime-learning offsets.
 * `inherited` is a map innovation -> fractionally inherited offset computed by
 * the caller (0 for pure Darwinian inheritance).
 */
export function applyLearnedOffsets(genome: Genome, inherited: Map<number, number>): void {
  for (const con of genome.connections) {
    con.learned = clampNumber(inherited.get(con.innovation) ?? 0, -LEARNED_LIMIT, LEARNED_LIMIT);
  }
}

export { MORPH_TRAIT_BY_KEY };
