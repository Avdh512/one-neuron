import {
  CORE_SENSORS,
  NODE_ID,
  OPTIONAL_SENSORS,
  OUTPUTS,
  SENSORS,
  SENSOR_INDEX,
  inputIndexFromNode,
  isHiddenNode,
  isInputNode,
  isOutputNode,
  mapOutput,
  nodeKey,
  nodeLabel,
  outputIndexFromNode,
} from '../simulation/sensors';
import type {
  ActivationName,
  ConnectionGene,
  Genome,
  NeuralRuntime,
  NetworkDetails,
  Organism,
} from '../simulation/types';

export const ACTIVATIONS: ActivationName[] = ['tanh', 'sigmoid', 'relu', 'sin', 'gauss'];

const RELU_CAP = 3;

export function activate(kind: ActivationName, x: number): number {
  const v = Math.max(-40, Math.min(40, x));
  switch (kind) {
    case 'tanh':
      return Math.tanh(v);
    case 'sigmoid':
      return 2 / (1 + Math.exp(-v)) - 1;
    case 'relu':
      return Math.max(0, Math.min(RELU_CAP, v));
    case 'sin':
      return Math.sin(v);
    case 'gauss':
      return Math.exp(-v * v * 0.5);
    default:
      return Math.tanh(v);
  }
}

export function createRuntime(genome: Genome): NeuralRuntime {
  const n = genome.neurons.length;
  const c = genome.connections.length;
  return {
    inputs: new Array<number>(SENSORS.length).fill(0),
    hidden: new Array<number>(n).fill(0),
    prevHidden: new Array<number>(n).fill(0),
    hiddenDrive: new Array<number>(n).fill(0),
    rawOutputs: new Array<number>(OUTPUTS.length).fill(0),
    outputs: new Array<number>(OUTPUTS.length).fill(0),
    traces: new Array<number>(c).fill(0),
    lastReward: 0,
    rewardTrace: 0,
    eligibilityClock: 0,
  };
}

/** Indices into SENSORS of the sensors enabled for an organism's morphology. */
export function enabledSensorIndices(genome: Genome): number[] {
  const indices: number[] = [];
  for (const def of CORE_SENSORS) indices.push(SENSOR_INDEX[def.key]);
  for (const def of OPTIONAL_SENSORS) {
    if (genome.morphology.sensors[def.key]) indices.push(SENSOR_INDEX[def.key]);
  }
  return indices;
}

export function enabledInputNodeIds(genome: Genome): number[] {
  return enabledSensorIndices(genome).map((i) => NODE_ID.input(i));
}

/** Hidden units are indexed by position in genome.neurons. */
function neuronIndexMap(genome: Genome): Map<number, number> {
  const map = new Map<number, number>();
  for (let i = 0; i < genome.neurons.length; i++) map.set(genome.neurons[i].id, i);
  return map;
}

/**
 * Evaluate the network for one fixed simulation step.
 *
 * Hidden -> hidden connections are recurrent with a one-step delay. This makes
 * every topology valid, deterministic and cheap to run (no unbounded loops),
 * while sensor -> hidden and hidden -> output connections are instantaneous.
 *
 * `learningEnabled` additionally updates reward-modulated Hebbian eligibility
 * traces. The reward itself is delivered later via `deliverReward`.
 */
export function evaluateNetwork(
  genome: Genome,
  runtime: NeuralRuntime,
  dt: number,
  learningEnabled = false,
): void {
  const n = runtime.hidden.length;
  const idx = neuronIndexMap(genome);
  // Keep prevHidden from the previous evaluation for recurrent edges. On the
  // very first call, start from zero (already initialised).

  // Drive accumulation needs incoming edges grouped by target. Genomes are
  // small, so two compact passes over connections are cheaper than allocation.
  for (let ni = 0; ni < n; ni++) {
    const bias = genome.neurons[ni].bias;
    runtime.hiddenDrive[ni] = Number.isFinite(bias) ? bias : 0;
  }
  for (let oi = 0; oi < OUTPUTS.length; oi++) runtime.rawOutputs[oi] = 0;

  // First: calculate hidden drives from input and *previous* hidden values.
  for (let c = 0; c < genome.connections.length; c++) {
    const con = genome.connections[c];
    if (!con.enabled) continue;
    const w = con.weight + con.learned;
    if (isHiddenNode(con.to)) {
      const ti = idx.get(con.to);
      if (ti === undefined) continue;
      let pre = 0;
      if (isInputNode(con.from)) {
        const ii = inputIndexFromNode(con.from);
        pre = ii >= 0 && ii < runtime.inputs.length ? runtime.inputs[ii] : 0;
        if (isOptionalSensorNode(con.from) && !genome.morphology.sensors[SENSORS[ii]?.key]) pre = 0;
      } else if (isHiddenNode(con.from)) {
        const fi = idx.get(con.from);
        if (fi !== undefined) pre = runtime.prevHidden[fi];
      }
      runtime.hiddenDrive[ti] += w * pre;
    }
  }

  // Hidden activations.
  for (let i = 0; i < n; i++) {
    runtime.hidden[i] = activate(genome.neurons[i].activation, runtime.hiddenDrive[i]);
  }

  // Second: output layer draws from sensors and *current* hidden activations.
  for (let c = 0; c < genome.connections.length; c++) {
    const con = genome.connections[c];
    if (!con.enabled) continue;
    if (!isOutputNode(con.to)) continue;
    const oi = outputIndexFromNode(con.to);
    if (oi < 0 || oi >= OUTPUTS.length) continue;
    const w = con.weight + con.learned;
    let pre = 0;
    if (isInputNode(con.from)) {
      const ii = inputIndexFromNode(con.from);
      pre = ii >= 0 && ii < runtime.inputs.length ? runtime.inputs[ii] : 0;
      if (isOptionalSensorNode(con.from) && !genome.morphology.sensors[SENSORS[ii]?.key]) pre = 0;
    } else if (isHiddenNode(con.from)) {
      const fi = idx.get(con.from);
      if (fi !== undefined) pre = runtime.hidden[fi];
    }
    runtime.rawOutputs[oi] += w * pre;
  }

  for (let oi = 0; oi < OUTPUTS.length; oi++) {
    runtime.outputs[oi] = mapOutput(oi, runtime.rawOutputs[oi]);
  }

  // Eligibility traces for lifetime learning (reward-modulated Hebbian rule).
  if (learningEnabled) {
    const decay = Math.exp(-dt / 1.5);
    for (let c = 0; c < genome.connections.length; c++) {
      const con = genome.connections[c];
      let pre = 0;
      let post = 0;
      if (con.enabled) {
        const targetHidden = isHiddenNode(con.to);
        if (isInputNode(con.from)) {
          const ii = inputIndexFromNode(con.from);
          pre = ii >= 0 && ii < runtime.inputs.length ? runtime.inputs[ii] : 0;
          if (isOptionalSensorNode(con.from) && !genome.morphology.sensors[SENSORS[ii]?.key]) pre = 0;
        } else if (isHiddenNode(con.from)) {
          const fi = idx.get(con.from);
          if (fi !== undefined) pre = runtime.hidden[fi];
        }
        if (targetHidden) {
          const ti = idx.get(con.to);
          if (ti !== undefined) post = runtime.hidden[ti];
        } else if (isOutputNode(con.to)) {
          const oi = outputIndexFromNode(con.to);
          if (oi >= 0 && oi < OUTPUTS.length) post = runtime.outputs[oi];
        }
      }
      runtime.traces[c] = runtime.traces[c] * decay + pre * post * (dt / 0.5) * 0.25;
    }
  } else if (runtime.traces.length > 0) {
    // Traces leak away while learning is disabled, keeping them bounded.
    const decay = Math.exp(-dt / 1.5);
    for (let c = 0; c < runtime.traces.length; c++) runtime.traces[c] *= decay;
  }

  for (let i = 0; i < n; i++) runtime.prevHidden[i] = runtime.hidden[i];
}

function isOptionalSensorNode(nodeId: number): boolean {
  const idx = inputIndexFromNode(nodeId);
  return idx >= CORE_SENSORS.length;
}

/**
 * Add an external reward/punishment event to the eligibility trace pool.
 * (Food, reproduction, damage, collisions are converted by the engine.)
 */
export function deliverReward(runtime: NeuralRuntime, amount: number): void {
  runtime.rewardTrace += amount;
  runtime.lastReward += amount;
}

/**
 * Reward-modulated Hebbian weight adjustment. Called once per simulation step.
 * Only enabled connections change. The learned offset is bounded so lifetime
 * learning cannot silently rebuild an arbitrary network.
 */
export function applyLearning(
  genome: Genome,
  runtime: NeuralRuntime,
  dt: number,
  learningRate: number,
): void {
  runtime.rewardTrace *= Math.exp(-dt / 1.8);
  if (runtime.rewardTrace > 3) runtime.rewardTrace = 3;
  if (runtime.rewardTrace < -3) runtime.rewardTrace = -3;
  if (Math.abs(runtime.rewardTrace) < 0.002 || learningRate <= 0) {
    runtime.lastReward *= Math.exp(-dt / 4);
    return;
  }
  const gain = learningRate * runtime.rewardTrace * dt;
  for (let c = 0; c < genome.connections.length; c++) {
    const con = genome.connections[c];
    if (!con.enabled) continue;
    const trace = runtime.traces[c];
    if (trace === 0) continue;
    let next = con.learned + gain * trace;
    if (next > 2.5) next = 2.5;
    if (next < -2.5) next = -2.5;
    con.learned = next;
  }
  runtime.lastReward *= Math.exp(-dt / 4);
}

/** Decay any unbounded runtime caches; called on serialization for hygiene. */
export function sanitizeRuntime(runtime: NeuralRuntime): void {
  const clean = (arr: number[]) => {
    for (let i = 0; i < arr.length; i++) if (!Number.isFinite(arr[i])) arr[i] = 0;
  };
  clean(runtime.inputs);
  clean(runtime.hidden);
  clean(runtime.prevHidden);
  clean(runtime.hiddenDrive);
  clean(runtime.rawOutputs);
  clean(runtime.outputs);
  clean(runtime.traces);
  if (!Number.isFinite(runtime.lastReward)) runtime.lastReward = 0;
  if (!Number.isFinite(runtime.rewardTrace)) runtime.rewardTrace = 0;
}

export function countGenomeStats(genome: Genome): {
  neurons: number;
  connections: number;
  enabledConnections: number;
  sensors: number;
  optionalSensors: number;
  totalConnections: number;
} {
  let enabled = 0;
  for (const c of genome.connections) if (c.enabled) enabled++;
  let sensors = CORE_SENSORS.length;
  let optional = 0;
  for (const def of OPTIONAL_SENSORS) {
    if (genome.morphology.sensors[def.key]) {
      sensors++;
      optional++;
    }
  }
  return {
    neurons: genome.neurons.length,
    connections: enabled,
    enabledConnections: enabled,
    sensors,
    optionalSensors: optional,
    totalConnections: genome.connections.length,
  };
}

/** Build a live, inspectable graph description for the neural visualizer. */
export function buildNetworkDetails(organism: Organism, isAncestor = false): NetworkDetails {
  const genome = organism.genome;
  const runtime = organism.brain;
  const idx = neuronIndexMap(genome);
  const nodes: NetworkDetails['nodes'] = [];

  for (let i = 0; i < SENSORS.length; i++) {
    const def = SENSORS[i];
    const enabled = !def.optional || !!genome.morphology.sensors[def.key];
    // Disabled optional sensors are still drawn (greyed) so the cost/benefit of
    // sensory evolution is visible at a glance.
    nodes.push({
      id: NODE_ID.input(i),
      kind: 'input',
      key: def.key,
      label: def.label,
      value: enabled ? runtime.inputs[i] ?? 0 : 0,
      enabled,
      sensorEnabled: enabled,
      optionalSensor: def.optional,
    });
  }
  for (let j = 0; j < genome.neurons.length; j++) {
    const g = genome.neurons[j];
    nodes.push({
      id: g.id,
      kind: 'hidden',
      key: `h:${g.id}`,
      label: `H${j + 1}`,
      value: runtime.hidden[j] ?? 0,
      bias: g.bias,
      activation: g.activation,
      enabled: true,
    });
  }
  for (let o = 0; o < OUTPUTS.length; o++) {
    nodes.push({
      id: NODE_ID.output(o),
      kind: 'output',
      key: OUTPUTS[o].key,
      label: OUTPUTS[o].label,
      value: runtime.outputs[o] ?? 0,
      enabled: true,
    });
  }

  const edges: NetworkDetails['edges'] = genome.connections.map((con, ci) => {
    const recurrent = isHiddenNode(con.from) && isHiddenNode(con.to);
    let pre = 0;
    let post = 0;
    if (isInputNode(con.from)) {
      const ii = inputIndexFromNode(con.from);
      pre = runtime.inputs[ii] ?? 0;
      if (isOptionalSensorNode(con.from) && !genome.morphology.sensors[SENSORS[ii]?.key]) pre = 0;
    } else if (isHiddenNode(con.from)) {
      const fi = idx.get(con.from);
      if (fi !== undefined) pre = runtime.hidden[fi] ?? 0;
    }
    if (isHiddenNode(con.to)) {
      const ti = idx.get(con.to);
      if (ti !== undefined) post = runtime.hidden[ti] ?? 0;
    } else if (isOutputNode(con.to)) {
      const oi = outputIndexFromNode(con.to);
      post = runtime.outputs[oi] ?? 0;
    }
    const effectiveWeight = con.weight + con.learned;
    return {
      innovation: con.innovation,
      from: con.from,
      to: con.to,
      weight: con.weight,
      learned: con.learned,
      effectiveWeight,
      enabled: con.enabled,
      signal: con.enabled ? effectiveWeight * pre * post : 0,
      recurrent,
    };
  });

  const stats = countGenomeStats(genome);
  let totalLearned = 0;
  for (const con of genome.connections) totalLearned += Math.abs(con.learned);

  return {
    organismId: organism.id,
    genomeId: organism.genomeId,
    generation: organism.generation,
    speciesId: organism.speciesId,
    speciesName: '',
    speciesColor: '#7fe3d0',
    isAncestor,
    neuronCount: stats.neurons,
    connectionCount: stats.totalConnections,
    enabledConnectionCount: stats.enabledConnections,
    sensorCount: stats.sensors,
    optionalSensorCount: stats.optionalSensors,
    nodes,
    edges,
    outputs: OUTPUTS.map((def, i) => ({
      key: def.key,
      label: def.label,
      raw: runtime.rawOutputs[i] ?? 0,
      value: runtime.outputs[i] ?? 0,
    })),
    inputs: runtime.inputs.slice(0, SENSORS.length),
    hidden: runtime.hidden.slice(),
    rawOutputs: runtime.rawOutputs.slice(),
    lastReward: runtime.lastReward,
    totalLearned,
    mutationHistory: organism.mutationHistory.slice(),
    mutationCount: genome.mutationCount,
  };
}

export { nodeKey, nodeLabel };
