import {
  ACTUATOR_COUNT,
  ACTUATOR_NODE_BASE,
  NEURON_NODE_MIN,
  SENSOR_COUNT,
  activate,
  clamp,
} from './constants';
import { Genome, WEIGHT_LIMIT } from './genome';

export interface NeuralRuntimeState {
  inheritedWeights: number[];
  weights: number[];
  eligibility: number[];
  sensors: number[];
  prevNeurons: number[];
  activations: number[];
  outputs: number[];
  learningSteps: number;
  maxLearnDelta: number;
}

/**
 * Runtime neural network. The topology comes from the genome, but the
 * connection weights live in this network's own typed arrays: lifetime learning
 * changes these weights without touching the inherited genome.
 *
 * Hot-path note: node indices, source kinds and incoming edge lists are
 * precomputed once so a step is allocation-free and uses no Map lookups.
 */
export class NeuralNetwork {
  readonly genome: Genome;
  readonly neuronIds: number[];
  readonly activations: number[];
  readonly inheritedWeights: Float64Array;
  readonly weights: Float64Array;
  readonly eligibility: Float64Array;
  learningSteps = 0;
  maxLearnDelta = 0;

  private readonly products: Float64Array;
  private readonly sensors: Float64Array;
  private prevNeurons: Float64Array;
  private nextNeurons: Float64Array;
  private outputs: number[];
  private readonly connFromKind: Uint8Array; // 0 = sensor, 1 = neuron
  private readonly connFromIdx: Int32Array;
  private readonly connToKind: Uint8Array; // 0 = neuron, 1 = actuator
  private readonly connToIdx: Int32Array;
  private readonly neuronIncoming: number[][];
  private readonly actuatorIncoming: number[][];

  constructor(genome: Genome, initialWeights?: ArrayLike<number>) {
    this.genome = genome;
    const conns = genome.connections;
    const nc = conns.length;
    const nn = genome.neurons.length;
    this.weights = new Float64Array(nc);
    this.inheritedWeights = new Float64Array(nc);
    this.eligibility = new Float64Array(nc);
    this.products = new Float64Array(nc);
    this.connFromKind = new Uint8Array(nc);
    this.connFromIdx = new Int32Array(nc);
    this.connToKind = new Uint8Array(nc);
    this.connToIdx = new Int32Array(nc);
    for (let i = 0; i < nc; i++) {
      const w = initialWeights && i < initialWeights.length ? initialWeights[i] : conns[i].weight;
      this.inheritedWeights[i] = w;
      this.weights[i] = w;
    }

    this.neuronIds = genome.neurons.map((n) => n.id);
    this.activations = new Array<number>(nn).fill(0);
    this.neuronIncoming = genome.neurons.map(() => []);
    this.actuatorIncoming = Array.from({ length: ACTUATOR_COUNT }, () => []);
    const neuronIndex = new Map<number, number>();
    genome.neurons.forEach((n, i) => neuronIndex.set(n.id, i));

    for (let c = 0; c < nc; c++) {
      const conn = conns[c];
      if (conn.from >= 0 && conn.from < SENSOR_COUNT) {
        this.connFromKind[c] = 0;
        this.connFromIdx[c] = conn.from;
      } else {
        this.connFromKind[c] = 1;
        this.connFromIdx[c] = neuronIndex.get(conn.from) ?? -1;
      }
      if (conn.to >= NEURON_NODE_MIN) {
        const idx = neuronIndex.get(conn.to);
        if (idx !== undefined) {
          this.connToKind[c] = 0;
          this.connToIdx[c] = idx;
          this.neuronIncoming[idx].push(c);
          if (this.connFromIdx[c] === -1) this.connFromIdx[c] = 0;
          continue;
        }
      }
      this.connToKind[c] = 1;
      const a = conn.to - ACTUATOR_NODE_BASE;
      if (a >= 0 && a < ACTUATOR_COUNT) {
        this.connToIdx[c] = a;
        this.actuatorIncoming[a].push(c);
      } else {
        this.connToIdx[c] = 0;
      }
    }

    this.sensors = new Float64Array(SENSOR_COUNT);
    this.prevNeurons = new Float64Array(nn);
    this.nextNeurons = new Float64Array(nn);
    this.outputs = new Array<number>(ACTUATOR_COUNT).fill(0);
  }

  learnedDeltas(): number[] {
    const out: number[] = new Array(this.weights.length);
    for (let i = 0; i < this.weights.length; i++) out[i] = this.weights[i] - this.inheritedWeights[i];
    return out;
  }

  /** Run one synchronous step. Sensors are raw values; outputs are tanh ∈ [-1, 1]. */
  step(sensors: number[]): number[] {
    for (let i = 0; i < SENSOR_COUNT; i++) {
      const v = sensors[i];
      this.sensors[i] = Number.isFinite(v) ? clamp(v, -4, 4) : 0;
    }
    const genome = this.genome;
    const nn = this.nextNeurons.length;
    const weights = this.weights;
    const fromKind = this.connFromKind;
    const fromIdx = this.connFromIdx;
    const sensorsArr = this.sensors;
    const prev = this.prevNeurons;
    const next = this.nextNeurons;

    for (let i = 0; i < nn; i++) {
      const gene = genome.neurons[i];
      let sum = gene.bias;
      const incoming = this.neuronIncoming[i];
      for (let k = 0; k < incoming.length; k++) {
        const c = incoming[k];
        const pre = fromKind[c] === 0 ? sensorsArr[fromIdx[c]] : prev[fromIdx[c]];
        sum += weights[c] * pre;
      }
      next[i] = activate(gene.activation, sum);
    }

    const out = this.outputs;
    for (let a = 0; a < ACTUATOR_COUNT; a++) {
      let sum = genome.outputBias[a] ?? 0;
      const incoming = this.actuatorIncoming[a];
      for (let k = 0; k < incoming.length; k++) {
        const c = incoming[k];
        const pre = fromKind[c] === 0 ? sensorsArr[fromIdx[c]] : next[fromIdx[c]];
        sum += weights[c] * pre;
      }
      out[a] = Math.tanh(clamp(sum, -12, 12));
    }

    // Eligibility traces for reward-modulated lifetime plasticity.
    const nc = this.weights.length;
    const toKind = this.connToKind;
    const toIdx = this.connToIdx;
    const products = this.products;
    for (let c = 0; c < nc; c++) {
      const pre = fromKind[c] === 0 ? sensorsArr[fromIdx[c]] : prev[fromIdx[c]];
      const post = toKind[c] === 0 ? next[toIdx[c]] : out[toIdx[c]];
      products[c] = pre * post;
    }

    for (let i = 0; i < nn; i++) this.activations[i] = next[i];
    this.prevNeurons = next;
    this.nextNeurons = prev;
    return out;
  }

  /**
   * Reward-modulated Hebbian plasticity. Reward is a per-tick signal in [-1, 1];
   * eligibility traces decay each tick so credit fades with time. Only this
   * phenotype's weights change.
   */
  learn(reward: number, learningRate: number): void {
    if (learningRate <= 0) return;
    const r = clamp(reward, -1, 1);
    this.learningSteps++;
    let maxDelta = 0;
    for (let c = 0; c < this.weights.length; c++) {
      this.eligibility[c] = this.eligibility[c] * 0.94 + this.products[c];
      let w = this.weights[c] + learningRate * r * this.eligibility[c];
      w = clamp(w, -WEIGHT_LIMIT, WEIGHT_LIMIT);
      this.weights[c] = w;
      const d = Math.abs(w - this.inheritedWeights[c]);
      if (d > maxDelta) maxDelta = d;
    }
    this.maxLearnDelta = maxDelta;
  }

  get sensorValues(): ArrayLike<number> {
    return this.sensors;
  }

  get outputValues(): readonly number[] {
    return this.outputs;
  }

  exportState(): NeuralRuntimeState {
    return {
      inheritedWeights: Array.from(this.inheritedWeights),
      weights: Array.from(this.weights),
      eligibility: Array.from(this.eligibility),
      sensors: Array.from(this.sensors),
      prevNeurons: Array.from(this.prevNeurons),
      activations: this.activations.slice(),
      outputs: this.outputs.slice(),
      learningSteps: this.learningSteps,
      maxLearnDelta: this.maxLearnDelta,
    };
  }

  static fromState(genome: Genome, state: NeuralRuntimeState): NeuralNetwork {
    const net = new NeuralNetwork(genome, state.inheritedWeights);
    for (let i = 0; i < net.weights.length; i++) {
      net.weights[i] = state.weights[i] ?? net.weights[i];
      net.eligibility[i] = state.eligibility[i] ?? 0;
    }
    for (let i = 0; i < SENSOR_COUNT && i < state.sensors.length; i++) net.sensors[i] = state.sensors[i];
    for (let i = 0; i < net.prevNeurons.length && i < state.prevNeurons.length; i++) net.prevNeurons[i] = state.prevNeurons[i];
    for (let i = 0; i < net.activations.length && i < state.activations.length; i++) net.activations[i] = state.activations[i];
    for (let i = 0; i < net.outputs.length && i < state.outputs.length; i++) net.outputs[i] = state.outputs[i];
    net.learningSteps = state.learningSteps;
    net.maxLearnDelta = state.maxLearnDelta;
    return net;
  }
}
